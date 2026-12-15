from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.api.ownership import owned
from app.api.permissions import RANK, Role, require_space, role_in_space
from app.core.errors import AppError
from app.models.entities import Booking, ItineraryItem, ItineraryKind, ItineraryStatus, Slot, SlotStatus, TravelSpace, TripMember
from app.schemas import ItineraryAddIn, ItineraryAttachIn, ItineraryOut, ItineraryPatch, ItineraryViewOut, PlanIn
from app.services import tiles
from app.services.audit import record_audit

router = APIRouter()


@router.get("/itinerary", response_model=ItineraryViewOut)
def read_itinerary(
    user: CurrentUser,
    session: DbSession,
    travel_space_id: UUID | None = None,
    view: str = Query(default="chronological", pattern="^(chronological|calendar|map)$"),
) -> ItineraryViewOut:
    if travel_space_id is not None:
        owned(session, TravelSpace, travel_space_id, user.id)
    if travel_space_id is not None:
        statement = select(ItineraryItem).where(ItineraryItem.travel_space_id == travel_space_id)
    else:
        statement = select(ItineraryItem).where(ItineraryItem.user_id == user.id)
    items = list(
        session.scalars(statement.order_by(ItineraryItem.starts_on, ItineraryItem.starts_at)).all()
    )
    if travel_space_id is not None:
        window = session.execute(
            select(TripMember.arrives_on, TripMember.leaves_on).where(
                TripMember.travel_space_id == travel_space_id, TripMember.user_id == user.id
            )
        ).first()
        if window and (window[0] or window[1]):
            # Someone who joins late or leaves early only sees the days they are there (and anything they added).
            arrives, leaves = window
            items = [
                i for i in items
                if i.user_id == user.id or i.starts_on is None
                or ((arrives is None or i.starts_on >= arrives) and (leaves is None or i.starts_on <= leaves))
            ]
    serialized = [ItineraryOut.model_validate(item, from_attributes=True) for item in items]
    if view == "calendar":
        grouped: dict[str, list[ItineraryOut]] = {}
        for item in serialized:
            key = item.starts_on.isoformat() if item.starts_on else "unscheduled"
            grouped.setdefault(key, []).append(item)
        return ItineraryViewOut(view="calendar", days=grouped)
    if view == "map":
        located = [item for item in serialized if item.latitude is not None and item.longitude is not None]
        unlocated = [item for item in serialized if item.latitude is None or item.longitude is None]
        return ItineraryViewOut(view="map", located=located, unlocated=unlocated)
    return ItineraryViewOut(view="chronological", items=serialized)


@router.post("/itinerary/plans", response_model=ItineraryOut, status_code=201)
def create_plan(payload: PlanIn, user: CurrentUser, session: DbSession) -> ItineraryItem:
    """Save a planned activity the traveller named. This does not create a booking."""
    space = owned(session, TravelSpace, payload.travel_space_id, user.id)
    if space.start_date and payload.starts_on < space.start_date:
        raise AppError(422, "That date is before this trip.")
    if space.end_date and payload.starts_on > space.end_date:
        raise AppError(422, "That date is after this trip.")
    item = ItineraryItem(
        user_id=user.id,
        travel_space_id=space.id,
        kind=ItineraryKind.activity,
        status=ItineraryStatus.planned,
        title=payload.title.strip(),
        starts_on=payload.starts_on,
        ends_on=payload.starts_on,
        location_label=payload.location_label,
    )
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@router.post("/travel-spaces/{space_id}/itinerary/items", response_model=ItineraryOut, status_code=201)
def add_item(space_id: UUID, body: ItineraryAddIn, user: CurrentUser, session: DbSession) -> ItineraryItem:
    """Put anything on the itinerary: a Discover tile, a place found by search, a typed plan. No decision is made."""
    space = require_space(session, space_id, user.id, Role.contributor)
    for value in (body.day, body.end_day):
        if value and space.start_date and value < space.start_date:
            raise AppError(422, "That date is before this trip.")
        if value and space.end_date and value > space.end_date:
            raise AppError(422, "That date is after this trip.")
    item = tiles.add_to_itinerary(
        session, space, user, title=body.title, tab=body.tab, listing=body.listing, day=body.day, end_day=body.end_day,
        time=body.time, city=body.city, location_label=body.location_label, latitude=body.latitude, longitude=body.longitude,
    )
    record_audit(session, user.id, "itinerary", item.id, "created", travel_space_id=space.id,
                 summary=f"Added {item.title} to the itinerary")
    session.commit()
    session.refresh(item)
    return item


@router.patch("/itinerary/plans/{item_id}", response_model=ItineraryOut)
def patch_plan(item_id: UUID, body: ItineraryPatch, user: CurrentUser, session: DbSession) -> ItineraryItem:
    """Toggle an item between planned and confirmed, or move its time or day. Anyone who can edit the trip may."""
    item = session.get(ItineraryItem, item_id)
    space = session.get(TravelSpace, item.travel_space_id) if item and item.travel_space_id else None
    if item is None:
        raise AppError(404, "Not found.")
    if space is None:
        if item.user_id != user.id:
            raise AppError(404, "Not found.")
    else:
        require_space(session, space.id, user.id, Role.contributor)
    if body.confirmed is not None and item.status != ItineraryStatus.completed:
        item.status = ItineraryStatus.confirmed if body.confirmed else ItineraryStatus.planned
    if body.day is not None:
        if space and ((space.start_date and body.day < space.start_date) or (space.end_date and body.day > space.end_date)):
            raise AppError(422, "That day is outside this trip.")
        item.starts_on = body.day
        if item.ends_on is None or item.ends_on < body.day:
            item.ends_on = body.day
    if body.time is not None:
        day = item.starts_on or (item.starts_at.date() if item.starts_at else None)
        if day is None:
            raise AppError(422, "Give this item a day first.")
        hour, minute = (int(x) for x in body.time.split(":"))
        item.starts_at = datetime(day.year, day.month, day.day, hour, minute, tzinfo=UTC)
        item.timezone = "UTC"
    session.commit()
    session.refresh(item)
    return item


@router.post("/itinerary/plans/{item_id}/booking", response_model=ItineraryOut)
def attach_booking(item_id: UUID, body: ItineraryAttachIn, user: CurrentUser, session: DbSession) -> ItineraryItem:
    """Tie a booking the traveller already made to this pick. The pick turns booked and confirmed."""
    item = session.get(ItineraryItem, item_id)
    if item is None or item.travel_space_id is None:
        raise AppError(404, "Not found.")
    require_space(session, item.travel_space_id, user.id, Role.contributor)
    if item.booking_id or item.stay_id or item.journey_id:
        raise AppError(409, "This already has a booking.")
    booking = owned(session, Booking, body.booking_id, user.id)
    # The booking's own itinerary line is replaced by this pick, which keeps the tile and gains the booking.
    twin = session.scalars(select(ItineraryItem).where(ItineraryItem.booking_id == booking.id)).first()
    if twin is not None:
        item.starts_at = item.starts_at or twin.starts_at
        item.timezone = item.timezone or twin.timezone
        session.delete(twin)
        session.flush()
    item.booking_id = booking.id
    item.status = ItineraryStatus.confirmed
    record_audit(session, user.id, "itinerary", item.id, "booking_attached", travel_space_id=item.travel_space_id,
                 summary=f"Attached a booking to {item.title}")
    session.commit()
    session.refresh(item)
    return item


@router.delete("/itinerary/plans/{item_id}", status_code=204)
def delete_plan(item_id: UUID, user: CurrentUser, session: DbSession) -> None:
    """Remove a plan the traveller added. Items that come from bookings, stays or journeys are removed there."""
    item = session.get(ItineraryItem, item_id)
    if item is None:
        raise AppError(404, "Not found.")
    if item.user_id != user.id:
        # Anyone who can edit the trip can take things off its itinerary.
        space = session.get(TravelSpace, item.travel_space_id) if item.travel_space_id else None
        role = role_in_space(session, space, user.id) if space is not None else None
        if role is None or RANK[role] < RANK[Role.contributor]:
            raise AppError(404, "Not found.")
    if item.booking_id or item.stay_id or item.journey_id:
        raise AppError(409, "This comes from a booking or stay. Change it there instead.")
    if item.slot_id is not None:
        slot = session.get(Slot, item.slot_id)
        if slot is not None and slot.status == SlotStatus.booked:
            raise AppError(409, "This is booked, so it's locked on the plan.")
        if slot is not None and slot.status == SlotStatus.decided:
            # Taking an accepted tile off the plan reopens it for the group.
            slot.status = SlotStatus.open
            slot.decided_option_id = None
            slot.decided_at = None
    session.delete(item)
    session.commit()
