"""Bookings that arrived but are not on any trip's itinerary yet.

A confirmation email can land in the app without a matching trip (new dates,
no trip yet). Those bookings stay "pending" until the traveller files them:
one tap adds a booking to the best-fitting trip, or starts a trip around it.
"""

import uuid
from datetime import UTC, datetime, timedelta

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

PENDING_KIND = "booking_pending"
_DISMISSED = "itinerary_dismissed"
_GROUP_GAP = timedelta(days=14)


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
    start = booking.starts_at.date() if booking.starts_at else None
    end = booking.ends_at.date() if booking.ends_at else start
    space_id = match_travel_space(spaces, start, end)
    return next((space for space in spaces if space.id == space_id), None)


def create_space_for(session: Session, user_id: uuid.UUID, booking: Booking) -> TravelSpace:
    label = (booking.location_label or "").strip() or booking.provider
    space = TravelSpace(
        user_id=user_id,
        title=f"Trip: {label}"[:200],
        kind=TravelSpaceKind.holiday,
        status=TravelSpaceStatus.upcoming,
        start_date=booking.starts_at.date() if booking.starts_at else None,
        end_date=(booking.ends_at or booking.starts_at).date()
        if (booking.ends_at or booking.starts_at)
        else None,
    )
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
    if space.end_date is None or booking.starts_at is None:
        return False
    return booking.starts_at.date() <= space.end_date + _GROUP_GAP


def _grow_space(space: TravelSpace, booking: Booking) -> None:
    """A trip made for one booking stretches to cover the next one filed into it."""
    if booking.starts_at is None:
        return
    start = booking.starts_at.date()
    end = (booking.ends_at or booking.starts_at).date()
    if space.start_date is None:
        space.start_date = start
    if space.end_date is None:
        space.end_date = end
    if space.status == TravelSpaceStatus.upcoming and start < space.start_date:
        space.start_date = start
    if space.status == TravelSpaceStatus.upcoming and end > space.end_date:
        space.end_date = end
