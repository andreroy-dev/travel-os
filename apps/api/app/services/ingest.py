import hashlib
import re
import uuid
from datetime import UTC, date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import (
    Booking,
    BookingCategory,
    BookingReview,
    BookingSourceKind,
    BookingStatus,
    EmailClassification,
    EmailRecord,
    Notification,
    TravelSpace,
    TravelSpaceStatus,
)
from app.services.push import queue_push
from app.services.association import match_travel_space
from app.services.timezones import local_date, localize
from app.services.extraction import ExtractedBooking, classify_email, extract_booking, is_invoice, is_promotion
from app.services.return_loop import offer_for_new_booking
from app.services.itinerary_sync import sync_booking_itinerary
from app.services.pending import PENDING_KIND


_URL_RE = re.compile(r"https://[^\s<>\"')]+")


def _first_url(body: str) -> str | None:
    match = _URL_RE.search(body or "")
    return match.group(0).rstrip(".,;")[:500] if match else None


def compute_dedup_key(
    provider: str | None,
    confirmation_reference: str | None,
    surname: str | None,
    start: date | None,
) -> str | None:
    """Stable hash of provider + confirmation + surname + start date.

    Needs a confirmation number; without one there is nothing reliable to match on.
    """
    if not confirmation_reference:
        return None
    parts = [
        (provider or "").strip().lower(),
        confirmation_reference.strip().upper(),
        (surname or "").strip().lower(),
        start.isoformat() if start else "",
    ]
    return hashlib.sha256("|".join(parts).encode()).hexdigest()


class InboundMessage:
    def __init__(
        self,
        external_id: str,
        subject: str,
        body: str,
        source: BookingSourceKind,
        received_at: datetime | None = None,
        integration_id: uuid.UUID | None = None,
        travel_space_id: uuid.UUID | None = None,
        date_window: tuple[date, date] | None = None,
        sender_domain: str | None = None,
        booking_url: str | None = None,
    ) -> None:
        self.external_id = external_id
        self.subject = subject[:500]
        self.body = body
        self.source = source
        self.received_at = received_at
        self.integration_id = integration_id
        self.travel_space_id = travel_space_id
        self.date_window = date_window
        self.sender_domain = sender_domain.lower()[:255] if sender_domain else None
        self.booking_url = booking_url or _first_url(body)


class IngestResult:
    def __init__(
        self,
        status: str,
        classification: EmailClassification,
        booking_id: uuid.UUID | None = None,
        detail: str = "",
    ) -> None:
        self.status = status
        self.classification = classification
        self.booking_id = booking_id
        self.detail = detail


def record_for_review(session: Session, user_id: uuid.UUID, message: InboundMessage, detail: str) -> IngestResult:
    """Store a source reference when the file cannot be read, without keeping the bytes."""
    existing = session.scalar(
        select(EmailRecord).where(
            EmailRecord.user_id == user_id,
            EmailRecord.external_id == message.external_id,
        )
    )
    if existing is not None:
        return IngestResult(
            status="duplicate",
            classification=existing.classification,
            booking_id=existing.booking_id,
            detail="This file was already imported.",
        )
    _record(session, user_id, message, EmailClassification.needs_review, None)
    _notify(session, user_id, "import_needs_review", "A file needs a look", detail)
    return IngestResult(status="needs_review", classification=EmailClassification.needs_review, detail=detail)


def ingest_message(session: Session, user_id: uuid.UUID, message: InboundMessage) -> IngestResult:
    reread: EmailClassification | None = None
    existing = session.scalar(
        select(EmailRecord).where(
            EmailRecord.user_id == user_id,
            EmailRecord.external_id == message.external_id,
        )
    )
    if existing is not None:
        if message.date_window is not None and existing.booking_id is None:
            session.delete(existing)
            session.flush()
        elif message.date_window is not None:
            return _refresh_seen(session, user_id, message, existing)
        elif existing.booking_id is None and existing.classification in (
            EmailClassification.ignored,
            EmailClassification.needs_review,
        ):
            # Mail we skipped earlier gets another look: the rules improve over time,
            # so a booking the old rules missed is picked up on the next sync.
            reread = existing.classification
            session.delete(existing)
            session.flush()
        else:
            return _already_seen(session, message, existing)

    classification = classify_email(message.subject, message.body)
    if classification == EmailClassification.ignored:
        _record(session, user_id, message, classification, None)
        return IngestResult(status="ignored", classification=classification, detail="Not a booking.")

    extracted = extract_booking(message.subject, message.body, classification)
    if message.date_window is not None and (
        is_promotion(message.subject, message.body) or not extracted.confirmation_reference
    ):
        _record(session, user_id, message, EmailClassification.ignored, None)
        return IngestResult(
            status="skipped",
            classification=EmailClassification.ignored,
            detail="This email is not a booking confirmation.",
        )
    if message.date_window is not None:
        if not _focus_on_window(extracted, message.date_window):
            return IngestResult(
                status="outside_dates" if extracted.mentioned_dates or extracted.starts_at else "skipped",
                classification=classification,
                detail="The booking dates are outside this Travel Space."
                if extracted.mentioned_dates or extracted.starts_at
                else "This email has no travel dates, so it was not filed.",
            )
    if not extracted.is_actionable:
        record_classification = EmailClassification.needs_review
        _record(session, user_id, message, record_classification, None)
        if message.date_window is None and reread != EmailClassification.needs_review:
            _notify(
                session,
                user_id,
                "import_needs_review",
                "A message needs a look",
                "A possible booking email did not include a confirmation number or date.",
            )
        return IngestResult(
            status="needs_review",
            classification=record_classification,
            detail="Missing confirmation number and dates.",
        )

    if classification in (EmailClassification.cancellation, EmailClassification.modification):
        return _propose_change(session, user_id, message, extracted, classification)

    booking = _apply_extracted(session, user_id, message, extracted, classification)
    _record(session, user_id, message, classification, booking.id if booking else None)
    if booking is None:
        return IngestResult(
            status="unmatched",
            classification=classification,
            detail="No saved booking matched this update.",
        )
    verb = {
        EmailClassification.confirmation: "Imported a booking",
        EmailClassification.modification: "Updated a booking",
        EmailClassification.cancellation: "Marked a booking cancelled",
    }[classification]
    if message.date_window is None:
        label = f"{booking.provider}: {booking.confirmation_reference or booking.category.value}"
        if booking.travel_space_id is None and classification != EmailClassification.cancellation:
            _notify(
                session,
                user_id,
                PENDING_KIND,
                "A booking isn't on your itinerary yet",
                f"{label}. Open it and add it to a trip.",
            )
        else:
            _notify(session, user_id, "booking_import", verb, label)
    return IngestResult(
        status="imported",
        classification=classification,
        booking_id=booking.id,
        detail=verb,
    )


def _refresh_seen(
    session: Session, user_id: uuid.UUID, message: InboundMessage, existing: EmailRecord
) -> IngestResult:
    """Read a confirmation again so a better extraction can fill the booking."""
    classification = classify_email(message.subject, message.body)
    extracted = extract_booking(message.subject, message.body, classification)
    window = message.date_window
    if (
        window is None
        or is_promotion(message.subject, message.body)
        or not extracted.confirmation_reference
    ):
        return IngestResult(
            status="duplicate",
            classification=existing.classification,
            booking_id=existing.booking_id,
            detail="This message was already imported.",
        )
    if not _focus_on_window(extracted, window):
        return IngestResult(
            status="outside_dates",
            classification=classification,
            detail="The booking dates are outside this Travel Space.",
        )
    if classification != EmailClassification.confirmation:
        # Cancellations and changes wait for a person; reading them again changes nothing.
        return IngestResult(
            status="duplicate",
            classification=existing.classification,
            booking_id=existing.booking_id,
            detail="This message was already read.",
        )
    booking = _apply_extracted(session, user_id, message, extracted, classification)
    if booking is None:
        return IngestResult(
            status="duplicate",
            classification=existing.classification,
            booking_id=existing.booking_id,
            detail="This message was already imported.",
        )
    existing.classification = classification
    existing.booking_id = booking.id
    existing.subject = message.subject
    return IngestResult(
        status="imported",
        classification=classification,
        booking_id=booking.id,
        detail="Updated the booking from this email.",
    )


def _already_seen(session: Session, message: InboundMessage, existing: EmailRecord) -> IngestResult:
    if message.date_window is None or existing.booking_id is None:
        return IngestResult(
            status="duplicate",
            classification=existing.classification,
            booking_id=existing.booking_id,
            detail="This message was already imported.",
        )
    booking = session.get(Booking, existing.booking_id)
    if booking is None or not _in_window(booking.starts_at, booking.ends_at, message.date_window):
        return IngestResult(
            status="outside_dates",
            classification=existing.classification,
            detail="The booking dates are outside this Travel Space.",
        )
    if message.travel_space_id is not None and booking.travel_space_id is None:
        booking.travel_space_id = message.travel_space_id
        sync_booking_itinerary(session, booking)
    if booking.travel_space_id == message.travel_space_id:
        return IngestResult(
            status="imported",
            classification=existing.classification,
            booking_id=booking.id,
            detail="Filed this booking into the Travel Space.",
        )
    return IngestResult(
        status="skipped",
        classification=existing.classification,
        booking_id=booking.id,
        detail="This booking already belongs to another Travel Space.",
    )


def _focus_on_window(extracted: ExtractedBooking, window: tuple[date, date]) -> bool:
    """Keep a booking when any of its dates fall inside the Travel Space."""
    start, end = window
    if start > end:
        start, end = end, start
    seen: set[date] = set()
    inside: list[datetime] = []
    candidates = list(extracted.mentioned_dates)
    if extracted.starts_at:
        candidates.append(extracted.starts_at)
    if extracted.ends_at:
        candidates.append(extracted.ends_at)
    for item in candidates:
        day = item.date()
        if day in seen or day < start or day > end:
            continue
        seen.add(day)
        inside.append(item)
    if not inside:
        return _in_window(extracted.starts_at, extracted.ends_at, window)
    labeled_start = extracted.starts_at if extracted.starts_at and extracted.starts_at.date() in seen else None
    labeled_end = extracted.ends_at if extracted.ends_at and extracted.ends_at.date() in seen else None
    extracted.starts_at = labeled_start or min(inside)
    extracted.ends_at = labeled_end or max(inside)
    if extracted.ends_at < extracted.starts_at:
        extracted.ends_at = max(inside)
    return True


def _in_window(starts_at: datetime | None, ends_at: datetime | None, window: tuple[date, date]) -> bool:
    start, end = window
    if start > end:
        start, end = end, start
    booking_start = starts_at.date() if starts_at else None
    booking_end = ends_at.date() if ends_at else None
    if booking_start is None and booking_end is None:
        return False
    booking_start = booking_start or booking_end
    booking_end = booking_end or booking_start
    return booking_start <= end and booking_end >= start


def _apply_extracted(
    session: Session,
    user_id: uuid.UUID,
    message: InboundMessage,
    extracted: ExtractedBooking,
    classification: EmailClassification,
) -> Booking | None:
    start_day = extracted.starts_at.date() if extracted.starts_at else None
    key = compute_dedup_key(
        extracted.provider,
        extracted.confirmation_reference,
        (extracted.details or {}).get("surname"),
        start_day,
    )
    existing = _find_existing(session, user_id, extracted, key)
    if classification == EmailClassification.cancellation:
        if existing is None:
            return None
        existing.status = BookingStatus.cancelled
        sync_booking_itinerary(session, existing)
        return existing

    if existing is None and classification == EmailClassification.modification:
        return None

    spaces = list(
        session.scalars(
            select(TravelSpace).where(
                TravelSpace.user_id == user_id,
                TravelSpace.status != TravelSpaceStatus.archived,
            )
        )
    )
    start = extracted.starts_at.date() if extracted.starts_at else None
    end = extracted.ends_at.date() if extracted.ends_at else start
    space_id = match_travel_space(spaces, start, end)

    is_new = existing is None
    if existing is None:
        existing = Booking(
            user_id=user_id,
            category=extracted.category,
            provider=extracted.provider or "Unknown provider",
            confirmation_reference=extracted.confirmation_reference,
            status=extracted.status,
            source=message.source,
            source_channel=message.source.value,
            sender_domain=message.sender_domain,
            booking_url=message.booking_url,
        )
        session.add(existing)
        session.flush()
        near = _near_match(session, user_id, existing, start_day)
        if near is not None:
            existing.details = {**(existing.details or {}), "possible_duplicate_of": str(near.id)}

    # An invoice or receipt for a booking we already hold only fills gaps: its
    # dates are the payment date and its wording rarely says what was booked.
    supplement = not is_new and is_invoice(message.subject or "")
    existing.dedup_key = existing.dedup_key or key if supplement else key or existing.dedup_key
    existing.booking_url = existing.booking_url or message.booking_url
    existing.sender_domain = existing.sender_domain or message.sender_domain
    if not supplement and not (
        extracted.category == BookingCategory.other and existing.category != BookingCategory.other
    ):
        existing.category = extracted.category
    if not supplement or existing.provider in (None, "", "Unknown provider"):
        existing.provider = extracted.provider or existing.provider
    if extracted.confirmation_reference and (not supplement or not existing.confirmation_reference):
        existing.confirmation_reference = extracted.confirmation_reference
    if classification == EmailClassification.confirmation:
        existing.status = BookingStatus.confirmed
    elif classification == EmailClassification.modification:
        existing.status = BookingStatus.modified
    # The extractor returns the email's wall-clock times; store them as UTC instants.
    if not supplement or existing.starts_at is None:
        if extracted.start_timezone:
            existing.timezone = extracted.start_timezone
            existing.end_timezone = extracted.end_timezone or extracted.start_timezone
        if extracted.starts_at:
            existing.starts_at = localize(extracted.starts_at, extracted.start_timezone)
        if extracted.ends_at:
            existing.ends_at = localize(extracted.ends_at, extracted.end_timezone or extracted.start_timezone)
    if extracted.location_label and (not supplement or not existing.location_label):
        existing.location_label = extracted.location_label
    if message.source == BookingSourceKind.gmail:
        existing.notes = None
    elif not existing.notes and message.subject:
        existing.notes = message.subject[:500]
    if extracted.details and supplement:
        existing.details = {**extracted.details, **(existing.details or {})}
    elif extracted.details:
        existing.details = {
            **extracted.details,
            **({"possible_duplicate_of": existing.details["possible_duplicate_of"]}
               if existing.details and "possible_duplicate_of" in existing.details else {}),
        }
    if extracted.seats and not existing.seats:
        # Seats from the email fill the booking's seat list; ones you set yourself stay.
        existing.seats = [{"user_id": None, "name": None, "seat": seat} for seat in extracted.seats]
    if extracted.price_amount is not None:
        existing.price_amount = extracted.price_amount
        existing.price_currency = extracted.price_currency
    if extracted.cancellation_policy and (not supplement or not existing.cancellation_policy):
        existing.cancellation_policy = extracted.cancellation_policy
    chosen_space = message.travel_space_id or space_id
    if chosen_space is not None and (
        message.travel_space_id is not None or existing.travel_space_id is None
    ):
        existing.travel_space_id = chosen_space
    sync_booking_itinerary(session, existing)
    if is_new and classification == EmailClassification.confirmation:
        offer_for_new_booking(session, user_id, existing)
    return existing


REVIEW_KIND = "booking_review"


def _propose_change(
    session: Session,
    user_id: uuid.UUID,
    message: InboundMessage,
    extracted: ExtractedBooking,
    classification: EmailClassification,
) -> IngestResult:
    """Save a cancellation or change for the traveller to confirm; never apply it here."""
    kind = "cancellation" if classification == EmailClassification.cancellation else "modification"
    booking, match = _match_booking(session, user_id, extracted)
    if booking is not None and kind == "cancellation" and booking.status == BookingStatus.cancelled:
        _record(session, user_id, message, classification, booking.id)
        return IngestResult(
            status="duplicate",
            classification=classification,
            booking_id=booking.id,
            detail="This booking is already cancelled.",
        )
    already = session.scalar(
        select(BookingReview).where(
            BookingReview.user_id == user_id,
            BookingReview.email_external_id == message.external_id,
        )
    )
    if already is not None:
        return IngestResult(
            status="duplicate",
            classification=classification,
            booking_id=already.booking_id,
            detail="This email is already waiting for you.",
        )
    session.add(
        BookingReview(
            user_id=user_id,
            booking_id=booking.id if booking else None,
            travel_space_id=booking.travel_space_id if booking else None,
            email_external_id=message.external_id[:255],
            email_subject=(message.subject or "")[:500],
            provider=(extracted.provider or (booking.provider if booking else "") or "")[:160],
            kind=kind,
            match=match,
            proposed=_proposed_fields(extracted) if kind == "modification" else None,
        )
    )
    _record(session, user_id, message, classification, booking.id if booking else None)
    name = booking.provider if booking else (extracted.provider or "A booking")
    if kind == "cancellation":
        title = f"{name} was cancelled"
        body = (
            "Remove it from your itinerary?"
            if booking is not None
            else "We could not tell which booking this is. Open it to choose."
        )
    else:
        title = f"{name} changed"
        body = (
            "Update your itinerary with the new details?"
            if booking is not None
            else "We could not tell which booking this is. Open it to choose."
        )
    _notify(session, user_id, REVIEW_KIND, title, body)
    return IngestResult(
        status="needs_review",
        classification=classification,
        booking_id=booking.id if booking else None,
        detail=f"{title}. Waiting for you to confirm.",
    )


def _match_booking(
    session: Session, user_id: uuid.UUID, extracted: ExtractedBooking
) -> tuple[Booking | None, str]:
    """Strong: same confirmation number. Weak: one booking with the same provider and dates."""
    start_day = extracted.starts_at.date() if extracted.starts_at else None
    key = compute_dedup_key(
        extracted.provider,
        extracted.confirmation_reference,
        (extracted.details or {}).get("surname"),
        start_day,
    )
    found = _find_existing(session, user_id, extracted, key)
    if found is not None:
        return found, "strong"
    provider = (extracted.provider or "").strip().lower()
    days = {d.date() for d in extracted.mentioned_dates}
    if extracted.starts_at:
        days.add(extracted.starts_at.date())
    if extracted.ends_at:
        days.add(extracted.ends_at.date())
    if not provider or not days:
        return None, "none"
    surname = ((extracted.details or {}).get("surname") or "").strip().lower()
    place = (extracted.location_label or "").strip().lower()
    hits = []
    for booking in session.scalars(select(Booking).where(Booking.user_id == user_id)):
        if (booking.provider or "").strip().lower() != provider or booking.starts_at is None:
            continue
        first = booking.start_day
        last = booking.end_day or first
        if not any(first <= day <= last for day in days):
            continue
        their_surname = str((booking.details or {}).get("surname") or "").strip().lower()
        their_place = (booking.location_label or "").strip().lower()
        if (surname and surname == their_surname) or (
            place and their_place and (place in their_place or their_place in place)
        ):
            hits.append(booking)
    if len(hits) == 1:
        return hits[0], "weak"
    return None, "none"


def _proposed_fields(extracted: ExtractedBooking) -> dict:
    """The new details a change email gives, stored as the instants the booking would hold."""
    start_zone = extracted.start_timezone
    end_zone = extracted.end_timezone or start_zone
    out: dict = {}
    if extracted.starts_at:
        out["starts_at"] = localize(extracted.starts_at, start_zone).isoformat()
    if extracted.ends_at:
        out["ends_at"] = localize(extracted.ends_at, end_zone).isoformat()
    if start_zone:
        out["timezone"] = start_zone
        out["end_timezone"] = end_zone
    if extracted.location_label:
        out["location_label"] = extracted.location_label
    if extracted.price_amount is not None:
        out["price_amount"] = str(extracted.price_amount)
        out["price_currency"] = extracted.price_currency
    if extracted.confirmation_reference:
        out["confirmation_reference"] = extracted.confirmation_reference
    return out


def _find_existing(
    session: Session, user_id: uuid.UUID, extracted: ExtractedBooking, key: str | None = None
) -> Booking | None:
    if key:
        found = session.scalar(select(Booking).where(Booking.user_id == user_id, Booking.dedup_key == key))
        if found is not None:
            return found
    if not extracted.confirmation_reference:
        return None
    ref = extracted.confirmation_reference
    # Older imports kept a leading "-" (MakeMyTrip "booking id -NU…"); match both.
    return session.scalar(
        select(Booking).where(
            Booking.user_id == user_id,
            Booking.confirmation_reference.in_([ref, f"-{ref}"]),
        )
    )


def _near_match(
    session: Session, user_id: uuid.UUID, booking: Booking, start_day: date | None
) -> Booking | None:
    """Same provider and start day under a different confirmation: flag, never merge."""
    if start_day is None or not booking.provider or booking.provider == "Unknown provider":
        return None
    for other in session.scalars(
        select(Booking).where(
            Booking.user_id == user_id,
            Booking.id != booking.id,
            Booking.provider == booking.provider,
        )
    ):
        if other.starts_at and local_date(other.starts_at, other.timezone) == start_day:
            return other
    return None


def _record(
    session: Session,
    user_id: uuid.UUID,
    message: InboundMessage,
    classification: EmailClassification,
    booking_id: uuid.UUID | None,
) -> None:
    session.add(
        EmailRecord(
            user_id=user_id,
            integration_id=message.integration_id,
            external_id=message.external_id,
            subject=message.subject,
            classification=classification,
            booking_id=booking_id,
            received_at=message.received_at,
            processed_at=datetime.now(UTC),
        )
    )


def _notify(session: Session, user_id: uuid.UUID, kind: str, title: str, body: str) -> None:
    session.add(Notification(user_id=user_id, kind=kind, title=title, body=body))
    queue_push(session, user_id, title, body, kind)
