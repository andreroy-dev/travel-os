from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession, Today
from app.api.ownership import owned
from app.core.errors import AppError
from app.models.entities import Booking, EmailRecord, TravelSpace
from app.schemas import (
    BookingDetailOut,
    BookingIn,
    BookingOut,
    BookingPatch,
    BookingSourceOut,
    SeatIn,
    AddToItineraryIn,
    FiledBookingOut,
    PendingBookingOut,
    TripSuggestionAcceptIn,
    TripSuggestionOut,
    reject_large_details,
)
from app.services.audit import record_audit
from app.services.booking_details import field_catalog, rekind_details
from app.services.itinerary_sync import sync_booking_itinerary
from app.services.slots import member_ids
from app.services.trip_cities import sync_trip_cities
from app.services.pending import (
    clear_pending_notifications,
    dismiss,
    file_all,
    coverage,
    file_booking,
    accept_trip,
    pending_bookings,
    review_questions,
    suggest_space,
    suggest_trips,
)
from app.services.validation import ensure_currency, ensure_datetime_order, ensure_timezone

router = APIRouter()


@router.get("/bookings/fields")
def booking_fields() -> list[dict]:
    return field_catalog()


@router.get("/bookings/pending", response_model=list[PendingBookingOut])
def list_pending(user: CurrentUser, session: DbSession, today: Today) -> list[PendingBookingOut]:
    """Bookings not on any trip yet, with questions where the dates look off."""
    out = []
    for booking in pending_bookings(session, user.id):
        item = PendingBookingOut.model_validate(booking, from_attributes=True)
        item.questions = review_questions(booking, today)
        space = suggest_space(session, user.id, booking)
        if space is not None:
            item.suggested_space_id = space.id
            item.suggested_space_title = space.title
        for key, value in coverage(session, booking, space).items():
            setattr(item, key, value)
        out.append(item)
    return out


@router.get("/trips/suggestions", response_model=list[TripSuggestionOut])
def trip_suggestions(user: CurrentUser, session: DbSession) -> list[dict]:
    """Trips the app would create from bookings that are not filed yet."""
    return suggest_trips(session, user.id)


@router.post("/trips/suggestions/accept", response_model=list[FiledBookingOut], status_code=201)
def accept_trip_suggestion(
    payload: TripSuggestionAcceptIn, user: CurrentUser, session: DbSession
) -> list[FiledBookingOut]:
    """"Yes, create it": make the trip with the traveller's name and file its bookings."""
    try:
        space, bookings = accept_trip(session, user.id, payload.booking_ids, payload.title)
    except LookupError as exc:
        raise AppError(409, str(exc)) from exc
    for booking in bookings:
        record_audit(
            session, user.id, "booking", booking.id, "filed",
            travel_space_id=space.id, summary=f"Added {booking.provider} to {space.title}",
        )
    clear_pending_notifications(session, user.id)
    session.commit()
    return [
        FiledBookingOut(
            booking_id=b.id, travel_space_id=space.id,
            travel_space_title=space.title, created_space=True,
        )
        for b in bookings
    ]


@router.post("/bookings/pending/add-all", response_model=list[FiledBookingOut])
def add_all_pending(user: CurrentUser, session: DbSession) -> list[FiledBookingOut]:
    filed = file_all(session, user.id)
    for booking, space, _created in filed:
        record_audit(
            session, user.id, "booking", booking.id, "filed",
            travel_space_id=space.id, summary=f"Added {booking.provider} to {space.title}",
        )
    clear_pending_notifications(session, user.id)
    session.commit()
    return [
        FiledBookingOut(
            booking_id=booking.id,
            travel_space_id=space.id,
            travel_space_title=space.title,
            created_space=created,
        )
        for booking, space, created in filed
    ]


@router.post("/bookings/{booking_id}/add-to-itinerary", response_model=FiledBookingOut)
def add_to_itinerary(
    booking_id: UUID, payload: AddToItineraryIn, user: CurrentUser, session: DbSession
) -> FiledBookingOut:
    """One tap: file the booking on the trip it fits, or the trip the traveller picked."""
    booking = owned(session, Booking, booking_id, user.id)
    chosen = (
        owned(session, TravelSpace, payload.travel_space_id, user.id)
        if payload.travel_space_id is not None
        else None
    )
    space, created = file_booking(session, user.id, booking, chosen)
    session.flush()
    if payload.for_everyone:
        booking.traveller_ids = [str(u) for u in sorted(member_ids(session, space), key=str)]
    elif payload.traveller_ids is not None:
        booking.traveller_ids, _ = _people(session, booking, payload.traveller_ids, None)
    record_audit(
        session, user.id, "booking", booking.id, "filed",
        travel_space_id=space.id, summary=f"Added {booking.provider} to {space.title}",
    )
    clear_pending_notifications(session, user.id)
    session.commit()
    return FiledBookingOut(
        booking_id=booking.id,
        travel_space_id=space.id,
        travel_space_title=space.title,
        created_space=created,
        **coverage(session, booking, space),
    )


@router.post("/bookings/{booking_id}/dismiss-pending", status_code=204)
def dismiss_pending(booking_id: UUID, user: CurrentUser, session: DbSession) -> None:
    """"I've sorted this": stop reminding about a booking that does not belong on a trip."""
    booking = owned(session, Booking, booking_id, user.id)
    dismiss(booking)
    session.flush()
    record_audit(session, user.id, "booking", booking.id, "dismissed", summary=f"Dismissed {booking.provider}")
    clear_pending_notifications(session, user.id)
    session.commit()


def _plain(value):
    # Audit changes are stored as JSON, so dates, decimals and enums become strings.
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return getattr(value, "value", None) or str(value)


def _apply(booking: Booking, payload: BookingIn) -> None:
    reject_large_details(payload.details)
    ensure_datetime_order(payload.starts_at, payload.ends_at)
    booking.travel_space_id = payload.travel_space_id
    booking.category = payload.category
    booking.provider = payload.provider.strip()
    booking.confirmation_reference = (
        payload.confirmation_reference.strip().upper() if payload.confirmation_reference else None
    )
    booking.status = payload.status
    booking.starts_at = payload.starts_at
    booking.ends_at = payload.ends_at
    booking.timezone = ensure_timezone(payload.timezone)
    booking.end_timezone = ensure_timezone(payload.end_timezone) or booking.timezone
    booking.location_label = payload.location_label
    booking.latitude = payload.latitude
    booking.longitude = payload.longitude
    booking.price_amount = payload.price_amount
    booking.price_currency = ensure_currency(payload.price_currency)
    booking.cancellation_policy = payload.cancellation_policy
    booking.notes = payload.notes
    booking.details = payload.details


def _people(
    session, booking: Booking, traveller_ids: list[UUID] | None, seats: list | None
) -> tuple[list[str] | None, list[dict] | None]:
    """Check who a booking is for and its seats against the trip's members.

    Only people on the trip can be travellers. A booking with no trip is just for
    the person who added it. A seat may name a member or, for someone without an
    account, just a name.
    """
    if booking.travel_space_id is not None:
        space = session.get(TravelSpace, booking.travel_space_id)
        allowed = member_ids(session, space) if space else {booking.user_id}
    else:
        allowed = {booking.user_id}
    chosen = list(dict.fromkeys(traveller_ids or []))
    if any(person not in allowed for person in chosen):
        raise AppError(422, "Only people on this trip can be on a booking.")
    travellers = set(chosen) or {booking.user_id}
    cleaned: list[dict] = []
    for seat in seats or []:
        if seat.user_id is not None and seat.user_id not in travellers:
            raise AppError(422, "A seat can only go to someone this booking is for.")
        cleaned.append({
            "user_id": str(seat.user_id) if seat.user_id else None,
            "name": (seat.name or "").strip() or None,
            "seat": seat.seat.strip().upper(),
        })
    return ([str(person) for person in chosen] or None), (cleaned or None)


@router.get("/bookings", response_model=list[BookingOut])
def list_bookings(
    user: CurrentUser,
    session: DbSession,
    travel_space_id: UUID | None = None,
) -> list[Booking]:
    if travel_space_id is not None:
        owned(session, TravelSpace, travel_space_id, user.id)
        statement = select(Booking).where(Booking.travel_space_id == travel_space_id)
    else:
        statement = select(Booking).where(Booking.user_id == user.id)
    statement = statement.order_by(Booking.starts_at)
    return list(session.scalars(statement).all())


@router.post("/bookings", response_model=BookingOut, status_code=201)
def create_booking(payload: BookingIn, user: CurrentUser, session: DbSession) -> Booking:
    if payload.travel_space_id is not None:
        owned(session, TravelSpace, payload.travel_space_id, user.id)
    booking = Booking(user_id=user.id, category=payload.category, provider=payload.provider)
    _apply(booking, payload)
    booking.traveller_ids, booking.seats = _people(session, booking, payload.traveller_ids, payload.seats)
    session.add(booking)
    session.flush()
    sync_booking_itinerary(session, booking)
    record_audit(
        session, user.id, "booking", booking.id, "created",
        travel_space_id=booking.travel_space_id, summary=f"Added {booking.provider}",
    )
    session.commit()
    session.refresh(booking)
    return booking


def _source_url(external_id: str) -> str | None:
    # Gmail message ids are stored as "gmail:<id>"; this opens the original message.
    if external_id.startswith("gmail:"):
        return f"https://mail.google.com/mail/u/0/#all/{external_id.removeprefix('gmail:')}"
    return None


@router.get("/bookings/{booking_id}", response_model=BookingDetailOut)
def read_booking(booking_id: UUID, user: CurrentUser, session: DbSession) -> BookingDetailOut:
    booking = owned(session, Booking, booking_id, user.id)
    emails = session.scalars(
        select(EmailRecord)
        .where(EmailRecord.user_id == user.id, EmailRecord.booking_id == booking.id)
        .order_by(EmailRecord.received_at)
    ).all()
    out = BookingDetailOut.model_validate(booking, from_attributes=True)
    out.sources = [
        BookingSourceOut(
            kind=email.external_id.split(":", 1)[0] if ":" in email.external_id else "email",
            subject=email.subject,
            received_at=email.received_at,
            url=_source_url(email.external_id),
        )
        for email in emails
    ]
    return out


@router.patch("/bookings/{booking_id}", response_model=BookingOut)
def update_booking(
    booking_id: UUID, payload: BookingPatch, user: CurrentUser, session: DbSession
) -> Booking:
    booking = owned(session, Booking, booking_id, user.id)
    sent = payload.model_fields_set
    if "travel_space_id" in sent and payload.travel_space_id is not None:
        owned(session, TravelSpace, payload.travel_space_id, user.id)
    for required in ("category", "provider", "status"):
        if required in sent and getattr(payload, required) is None:
            raise AppError(422, f"{required.replace('_', ' ').capitalize()} cannot be empty.")
    if "details" in sent:
        reject_large_details(payload.details)
    changes: dict = {}
    for name in sent - {"traveller_ids", "seats"}:
        value = getattr(payload, name)
        if name == "provider":
            value = value.strip()
        elif name == "confirmation_reference":
            value = value.strip().upper() if value else None
        elif name in ("timezone", "end_timezone"):
            value = ensure_timezone(value)
        elif name == "price_currency":
            value = ensure_currency(value)
        before = getattr(booking, name)
        if before != value:
            changes[name] = {"from": _plain(before), "to": _plain(value)}
        setattr(booking, name, value)
    if "category" in changes:
        # Switching type (say flight to bus) keeps the facts both types share
        # and drops the ones that no longer apply, such as a flight number.
        old = changes["category"]["from"]
        booking.details = rekind_details(old, _plain(booking.category), booking.details or {})
        changes["details"] = "changed"
    if sent & {"traveller_ids", "seats", "travel_space_id"}:
        # Moving a booking to another trip keeps only the people who are on that trip.
        keep = payload.traveller_ids if "traveller_ids" in sent else [UUID(v) for v in booking.traveller_ids or []]
        if "travel_space_id" in sent and "traveller_ids" not in sent and booking.travel_space_id is not None:
            space = session.get(TravelSpace, booking.travel_space_id)
            allowed = member_ids(session, space) if space else set()
            keep = [person for person in keep if person in allowed]
        current = [SeatIn(**seat) for seat in booking.seats or []]
        wanted = payload.seats if "seats" in sent else current
        if "seats" not in sent:
            # Seats of people taken off the booking go with them.
            still = set(keep) or {booking.user_id}
            wanted = [seat for seat in wanted if seat.user_id is None or seat.user_id in still]
        travellers, seats = _people(session, booking, keep, wanted)
        if travellers != booking.traveller_ids:
            changes["travellers"] = "changed"
            booking.traveller_ids = travellers
        if seats != booking.seats:
            changes["seats"] = {"from": [s["seat"] for s in booking.seats or []], "to": [s["seat"] for s in seats or []]}
            booking.seats = seats
    ensure_datetime_order(booking.starts_at, booking.ends_at)
    sync_booking_itinerary(session, booking)
    if changes:
        record_audit(
            session, user.id, "booking", booking.id, "updated",
            travel_space_id=booking.travel_space_id,
            summary=f"Changed {', '.join(sorted(changes))} on {booking.provider}",
            changes={k: v for k, v in changes.items() if k != "details"} | (
                {"details": "changed"} if "details" in changes else {}
            ),
        )
    session.commit()
    session.refresh(booking)
    return booking


@router.delete("/bookings/{booking_id}", status_code=204)
def delete_booking(booking_id: UUID, user: CurrentUser, session: DbSession) -> None:
    booking = owned(session, Booking, booking_id, user.id)
    record_audit(
        session, user.id, "booking", booking.id, "deleted",
        travel_space_id=booking.travel_space_id, summary=f"Deleted {booking.provider}",
    )
    space = session.get(TravelSpace, booking.travel_space_id) if booking.travel_space_id else None
    session.delete(booking)
    if space is not None:
        session.flush()
        sync_trip_cities(session, space)
    session.commit()
