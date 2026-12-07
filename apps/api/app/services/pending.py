"""Bookings that arrived but are not on any trip's itinerary yet.

A confirmation email can land in the app without a matching trip (new dates,
no trip yet). Those bookings stay "pending" until the traveller files them:
one tap adds a booking to the best-fitting trip, or starts a trip around it.
"""

import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.permissions import Role
from app.models.entities import (
    Booking,
    BookingStatus,
    Notification,
    TravelSpace,
    TravelSpaceKind,
    TravelSpaceStatus,
    TripMember,
)
from app.services.association import match_travel_space
from app.services.itinerary_sync import sync_booking_itinerary
from app.services.space_status import roll_status, status_from_dates

PENDING_KIND = "booking_pending"
_DISMISSED = "itinerary_dismissed"
_GROUP_GAP = timedelta(days=14)
# A single booking longer than this is more likely a misread date than a real stay,
# so it does not stretch a trip. Longer stays can still be added by hand.
MAX_BOOKING_NIGHTS = 45
# Bookings chained together a fortnight apart can drift into one endless "trip".
# Auto-grouping stops once a trip would run longer than this.
MAX_AUTO_TRIP_DAYS = 60


def _span(booking: Booking) -> tuple[date, date]:
    """The days a booking really covers, ignoring an end date that looks wrong."""
    start = booking.start_day
    end = booking.end_day or start
    if end < start or (end - start).days > MAX_BOOKING_NIGHTS:
        end = start
    return start, end


def party_size(booking: Booking) -> int | None:
    """How many people the booking says it is for, or None when it doesn't say."""
    if booking.traveller_ids:  # the owner's own choice wins over what an email said
        return len(booking.traveller_ids)
    details = booking.details or {}
    for key in ("party_size", "passengers", "guests", "participants"):
        value = details.get(key)
        if isinstance(value, bool) or value in (None, "", []):
            continue
        if isinstance(value, int):
            return max(1, value)
        if isinstance(value, list):
            return len(value)
        text = str(value).strip()
        if text.isdigit():
            return max(1, int(text))
        names = [n for n in text.replace(" and ", ",").replace("&", ",").split(",") if n.strip()]
        if names:
            return len(names)
    return len(booking.seats) if booking.seats else None


def coverage(session: Session, booking: Booking, space: TravelSpace | None) -> dict:
    """Party size against the trip's headcount: does another booking need to be made?"""
    from app.services.slots import member_ids

    size = party_size(booking)
    trip = len(member_ids(session, space)) if space is not None else None
    return {
        "party_size": size,
        "trip_size": trip,
        "needs_more_bookings": bool(size is not None and trip is not None and size < trip),
    }


def review_questions(booking: Booking, today: date) -> list[str]:
    """Plain questions about a synced booking whose details look off."""
    questions: list[str] = []
    if booking.starts_at is None:
        questions.append("We couldn't read a date. When is this?")
        return questions
    start, end = booking.start_day, booking.end_day or booking.start_day
    if end < start:
        questions.append("The end date is before the start date. Which dates are right?")
    elif (end - start).days > MAX_BOOKING_NIGHTS:
        nights = (end - start).days
        questions.append(f"This runs {nights} nights. Is that right, or is the end date wrong?")
    if start < today:
        questions.append(
            f"This started on {start:%-d %b}, in the past. Is it a trip you already took?"
        )
    return questions


def pending_bookings(session: Session, user_id: uuid.UUID) -> list[Booking]:
    """Confirmed bookings with no trip, soonest first. Past ones and dismissed ones drop out."""
    cutoff = datetime.now(UTC) - timedelta(days=1)
    found = session.scalars(
        select(Booking).where(
            Booking.user_id == user_id,
            Booking.travel_space_id.is_(None),
            Booking.status != BookingStatus.cancelled,
        )
    ).all()
    result = []
    for booking in found:
        if (booking.details or {}).get(_DISMISSED):
            continue
        last = booking.ends_at or booking.starts_at
        if last is not None:
            if last.tzinfo is None:
                last = last.replace(tzinfo=UTC)
            if last < cutoff:
                continue
        result.append(booking)
    far = datetime.max.replace(tzinfo=UTC)

    def sort_key(booking: Booking) -> datetime:
        start = booking.starts_at
        if start is None:
            return far
        return start if start.tzinfo else start.replace(tzinfo=UTC)

    return sorted(result, key=sort_key)


def suggest_space(session: Session, user_id: uuid.UUID, booking: Booking) -> TravelSpace | None:
    spaces = list(
        session.scalars(
            select(TravelSpace).where(
                TravelSpace.user_id == user_id,
                TravelSpace.status != TravelSpaceStatus.archived,
            )
        )
    )
    start = booking.start_day
    end = booking.end_day or start
    space_id = match_travel_space(spaces, start, end)
    return next((space for space in spaces if space.id == space_id), None)


def create_space_for(session: Session, user_id: uuid.UUID, booking: Booking) -> TravelSpace:
    label = (booking.location_label or "").strip() or booking.provider
    space = TravelSpace(
        user_id=user_id,
        title=f"Trip: {label}"[:200],
        kind=TravelSpaceKind.holiday,
        status=TravelSpaceStatus.planning,
    )
    if booking.starts_at is not None:
        space.start_date, space.end_date = _span(booking)
        space.status = status_from_dates(space.start_date, space.end_date, datetime.now(UTC).date())
    session.add(space)
    session.flush()
    session.add(TripMember(travel_space_id=space.id, user_id=user_id, role=Role.owner))
    return space


def file_booking(
    session: Session,
    user_id: uuid.UUID,
    booking: Booking,
    space: TravelSpace | None = None,
) -> tuple[TravelSpace, bool]:
    """Put a booking on a trip. Returns the trip and whether it was just created."""
    created = False
    if space is None:
        space = suggest_space(session, user_id, booking)
    if space is None:
        space = create_space_for(session, user_id, booking)
        created = True
    booking.travel_space_id = space.id
    _grow_space(space, booking)
    sync_booking_itinerary(session, booking)
    return space, created


def file_all(session: Session, user_id: uuid.UUID) -> list[tuple[Booking, TravelSpace, bool]]:
    """File every dated pending booking; undated ones stay pending for a manual choice.

    Bookings that fit no existing trip and sit close together share one new trip,
    so a flight out, a hotel and a flight back do not become three trips.
    """
    filed: list[tuple[Booking, TravelSpace, bool]] = []
    fresh: TravelSpace | None = None
    for booking in pending_bookings(session, user_id):
        if booking.starts_at is None:
            continue
        match = suggest_space(session, user_id, booking)
        if match is not None:
            space, created = file_booking(session, user_id, booking, match)
        elif fresh is not None and _near(fresh, booking):
            space, created = file_booking(session, user_id, booking, fresh)
        else:
            space, created = file_booking(session, user_id, booking)
            fresh = space
        filed.append((booking, space, created))
    return filed


def dismiss(booking: Booking) -> None:
    booking.details = {**(booking.details or {}), _DISMISSED: True}


def clear_pending_notifications(session: Session, user_id: uuid.UUID) -> None:
    """Mark the reminder as read once nothing is left to file."""
    if pending_bookings(session, user_id):
        return
    now = datetime.now(UTC)
    for note in session.scalars(
        select(Notification).where(
            Notification.user_id == user_id,
            Notification.kind == PENDING_KIND,
            Notification.read_at.is_(None),
        )
    ):
        note.read_at = now


def _near(space: TravelSpace, booking: Booking) -> bool:
    if space.end_date is None or space.start_date is None or booking.starts_at is None:
        return False
    start, end = _span(booking)
    if (max(end, space.end_date) - space.start_date).days > MAX_AUTO_TRIP_DAYS:
        return False
    return start <= space.end_date + _GROUP_GAP


def _grow_space(space: TravelSpace, booking: Booking) -> None:
    """A trip made for one booking stretches to cover the next one filed into it."""
    if booking.starts_at is None:
        return
    start, end = _span(booking)
    if space.start_date is None:
        space.start_date = start
    if space.end_date is None:
        space.end_date = end
    if space.status in (TravelSpaceStatus.planning, TravelSpaceStatus.upcoming, TravelSpaceStatus.active):
        space.start_date = min(space.start_date, start)
        space.end_date = max(space.end_date, end)
    # A trip takes its status from its dates: Planning until day one, then Active.
    roll_status(space, datetime.now(UTC).date())


# --- Trip suggestions: unfiled bookings that look like one trip -------------------


def _place(booking: Booking) -> str | None:
    """Best guess at where a booking goes: a flight's arrival airport, else its location."""
    segments = (booking.details or {}).get("segments") or []
    if segments:
        last = segments[-1]
        code = last.get("destination_code") or last.get("destination")
        if code:
            return str(code)
    label = (booking.location_label or "").strip()
    return label or None


def suggest_trips(session: Session, user_id: uuid.UUID) -> list[dict]:
    """Group unfiled, dated bookings that fit no existing trip into proposed trips."""
    clusters: list[list[Booking]] = []
    for booking in pending_bookings(session, user_id):
        if booking.starts_at is None or suggest_space(session, user_id, booking) is not None:
            continue
        start, own_end = _span(booking)
        for cluster in clusters:
            first = min(_span(b)[0] for b in cluster)
            end = max(_span(b)[1] for b in cluster)
            if start <= end + _GROUP_GAP and (max(end, own_end) - first).days <= MAX_AUTO_TRIP_DAYS:
                cluster.append(booking)
                break
        else:
            clusters.append([booking])
    out = []
    for cluster in clusters:
        places = [p for p in (_place(b) for b in cluster) if p]
        # A round trip ends where it began, so the farthest stop is the middle of the list.
        if len(places) == 1:
            destination = places[0]
        else:
            destination = places[len(places) // 2 - 1] if places else None
        first = min(_span(b)[0] for b in cluster)
        last = max(_span(b)[1] for b in cluster)
        n = len(cluster)
        where = destination or "your trip"
        out.append(
            {
                "booking_ids": [b.id for b in cluster],
                "destination": destination,
                "start_date": first,
                "end_date": last,
                "booking_count": n,
                "headline": f"{n} booking{'s' if n != 1 else ''} for {where}",
                "suggested_title": f"Trip to {destination}" if destination else "New trip",
            }
        )
    return out


def accept_trip(
    session: Session, user_id: uuid.UUID, booking_ids: list[uuid.UUID], title: str
) -> tuple[TravelSpace, list[Booking]]:
    """Create a trip with the traveller's name and file the chosen pending bookings on it."""
    wanted = set(booking_ids)
    chosen = [b for b in pending_bookings(session, user_id) if b.id in wanted]
    if not chosen or len(chosen) != len(wanted):
        raise LookupError("Some of those bookings are no longer waiting to be filed.")
    space = TravelSpace(
        user_id=user_id,
        title=title.strip()[:200],
        kind=TravelSpaceKind.holiday,
        status=TravelSpaceStatus.planning,
    )
    session.add(space)
    session.flush()
    session.add(TripMember(travel_space_id=space.id, user_id=user_id, role=Role.owner))
    for booking in chosen:
        file_booking(session, user_id, booking, space)
    return space, chosen
