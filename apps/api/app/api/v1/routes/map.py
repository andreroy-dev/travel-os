"""Map points taken only from coordinates already saved on a record."""

import time
from datetime import UTC, date, datetime
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import Role, require_space
from app.core.errors import AppError
from app.models.entities import (
    Booking,
    BookingCategory,
    BookingStatus,
    ItineraryItem,
    ItineraryKind,
    SavedPlace,
    TravelSpace,
)
from app.models.memories import MemoryPhoto
from app.services import apple_maps

router = APIRouter()

ROUTING_NOTE = "Routes and travel times are not connected. The map only shows coordinates already saved."


# What goes on the trip map from the itinerary: stays, activities, food. Not flights or reminders.
_MAPPED = (ItineraryKind.accommodation, ItineraryKind.stay, ItineraryKind.activity, ItineraryKind.restaurant, ItineraryKind.transport)


class LocationIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


@router.patch("/itinerary-items/{item_id}/location", status_code=204)
def save_item_location(item_id: UUID, payload: LocationIn, user: CurrentUser, session: DbSession) -> None:
    """Save coordinates the phone looked up for an itinerary item that has no booking behind it."""
    item = session.get(ItineraryItem, item_id)
    if item is None or item.travel_space_id is None:
        raise AppError(404, "Not found.")
    require_space(session, item.travel_space_id, user.id, Role.editor)
    item.latitude, item.longitude = payload.latitude, payload.longitude
    session.commit()


def _when(item: ItineraryItem) -> datetime:
    if item.starts_at is not None:
        return item.starts_at if item.starts_at.tzinfo else item.starts_at.replace(tzinfo=UTC)
    day = item.starts_on or date.max
    return datetime(day.year, day.month, day.day, tzinfo=UTC)


# Most places geocoded on the server per map request, so a big trip can't run up calls; the rest wait for the next open.
GEOCODE_PER_REQUEST = 8
# Stop looking places up after this long, so a slow maps service can't hold the screen.
GEOCODE_SECONDS = 10.0
# Lookups that found nothing are skipped for a while, so they don't use up every later request's budget.
MISS_TTL = 3600.0
_misses: dict[tuple[UUID, str], float] = {}


def _missed(key: tuple[UUID, str], now: float) -> bool:
    return now - _misses.get(key, float("-inf")) < MISS_TTL


def _remember_miss(key: tuple[UUID, str], now: float) -> None:
    if len(_misses) >= 5000:
        _misses.clear()
    _misses[key] = now


def _listing_spot(item: ItineraryItem) -> tuple[float | None, float | None, str | None]:
    """Coordinates and address a Discover tile carried onto the itinerary, if any."""
    listing = item.listing if isinstance(item.listing, dict) else {}
    lat, lng = listing.get("latitude"), listing.get("longitude")
    ok = isinstance(lat, int | float) and isinstance(lng, int | float)
    address = listing.get("address")
    return (float(lat) if ok else None, float(lng) if ok else None, address if isinstance(address, str) and address.strip() else None)


def _day_number(space: TravelSpace, item: ItineraryItem) -> int | None:
    when = item.starts_on or (item.starts_at.date() if item.starts_at else None)
    if when is None or space.start_date is None:
        return None
    number = (when - space.start_date).days + 1
    return number if number >= 1 else None


def _itinerary_points(session, space: TravelSpace) -> tuple[list[dict], list[dict]]:
    """The trip's itinerary as map pins in visiting order (flights left out), plus items still without a pin.

    Places with only an address or a name are geocoded here (Apple Maps, free, when configured) and the
    coordinates saved on the record, so they are looked up once. Whatever can't be placed comes back in
    `unlocated`, with `lookup: false` when there is nothing at all to search for."""
    items = session.scalars(
        select(ItineraryItem).where(
            ItineraryItem.travel_space_id == space.id,
            ItineraryItem.kind.in_(_MAPPED),
        )
    ).all()
    bookings = {
        b.id: b
        for b in session.scalars(select(Booking).where(Booking.id.in_([i.booking_id for i in items if i.booking_id])))
    }
    near = None
    city_hint = space.destination.name if space.destination is not None else None
    budget = GEOCODE_PER_REQUEST
    started = time.monotonic()
    points: list[dict] = []
    unlocated: list[dict] = []
    dirty = False
    for item in sorted(items, key=_when):
        booking = bookings.get(item.booking_id) if item.booking_id else None
        if booking is not None and (booking.category == BookingCategory.flight or booking.status == BookingStatus.cancelled):
            continue
        record = booking if booking is not None else item
        lat, lng = record.latitude, record.longitude
        if lat is None or lng is None:
            lat, lng = item.latitude, item.longitude
        listing_lat, listing_lng, listing_address = _listing_spot(item)
        if (lat is None or lng is None) and listing_lat is not None:
            lat, lng = listing_lat, listing_lng
            record.latitude, record.longitude = lat, lng
            dirty = True
        title = _booking_name(booking) if booking is not None else item.title
        query = (_booking_query(booking) if booking is not None else None) or ", ".join(
            part for part in (item.title, listing_address or item.location_label, item.city) if part
        )
        now = time.monotonic()
        miss = (space.id, query)
        if (lat is None or lng is None) and query and budget > 0 and now - started < GEOCODE_SECONDS and not _missed(miss, now):
            budget -= 1
            found = apple_maps.geocode(query if city_hint is None or city_hint.lower() in query.lower() else f"{query}, {city_hint}", near)
            if found is not None:
                lat, lng = found
                record.latitude, record.longitude = lat, lng
                dirty = True
            else:
                _remember_miss(miss, now)
        kind = "booking" if booking is not None else "item"
        if lat is None or lng is None:
            unlocated.append({
                "id": str(record.id), "kind": kind, "title": title, "query": query or "",
                "lookup": bool(query), "day": _day_number(space, item),
            })
            continue
        near = (lat, lng)
        points.append({
            "id": str(record.id),
            "kind": kind,
            "title": title,
            "subtitle": item.kind.value,
            "category": item.kind.value,
            "latitude": lat,
            "longitude": lng,
            "status": item.status.value,
            "starts_on": (item.starts_on or (item.starts_at.date() if item.starts_at else None)),
            "address": query or None,
            "day": _day_number(space, item),
            "order": len(points) + 1,
        })
    if dirty:
        session.commit()
    return points, unlocated


@router.get("/map/points")
def map_points(
    user: CurrentUser, session: DbSession, travel_space_id: UUID | None = None, mode: str | None = None
) -> dict:
    """`mode=itinerary` (with a trip) returns only what is on that trip's itinerary: no saved places or photos."""
    trip_points: list[dict] = []
    trip_unlocated: list[dict] = []
    if travel_space_id is not None:
        # members see the whole trip's itinerary on the map, not only their own bookings
        space = require_space(session, travel_space_id, user.id, Role.viewer)
        trip_points, trip_unlocated = _itinerary_points(session, space)
        if mode == "itinerary":
            return {"points": trip_points, "unlocated": trip_unlocated, "routing_note": ROUTING_NOTE}
    bookings = [] if travel_space_id is not None else session.scalars(select(Booking).where(Booking.user_id == user.id)).all()
    places = session.scalars(
        select(SavedPlace).where(SavedPlace.user_id == user.id).options(selectinload(SavedPlace.location))
    ).all()
    photos = session.scalars(select(MemoryPhoto).where(MemoryPhoto.user_id == user.id)).all()
    points = list(trip_points)
    unlocated = list(trip_unlocated)
    for booking in bookings:
        if travel_space_id is not None and booking.travel_space_id != travel_space_id:
            continue
        if booking.status == BookingStatus.cancelled or booking.category == BookingCategory.flight:
            continue
        if booking.latitude is None or booking.longitude is None:
            query = _booking_query(booking)
            if query:
                unlocated.append({"id": str(booking.id), "kind": "booking", "title": _booking_name(booking), "query": query})
            continue
        points.append(
            {
                "id": str(booking.id),
                "kind": "booking",
                "title": _booking_name(booking),
                "subtitle": booking.category.value,
                "latitude": booking.latitude,
                "longitude": booking.longitude,
                "status": booking.status.value,
            }
        )
    for place in places:
        if travel_space_id is not None and place.travel_space_id not in (None, travel_space_id):
            continue
        if place.location.latitude is None or place.location.longitude is None:
            query = ", ".join(part for part in (place.location.name, place.location.address) if part)
            unlocated.append({"id": str(place.id), "kind": "place", "title": place.location.name, "query": query})
            continue
        points.append(
            {
                "id": str(place.id),
                "kind": "place",
                "title": place.location.name,
                "subtitle": place.location.category,
                "latitude": place.location.latitude,
                "longitude": place.location.longitude,
                "status": place.status.value,
            }
        )
    for photo in photos:
        if travel_space_id is not None and photo.travel_space_id != travel_space_id:
            continue
        if photo.latitude is None or photo.longitude is None:
            continue
        points.append(
            {
                "id": str(photo.id),
                "kind": "photo",
                "title": photo.place_label or photo.caption or photo.filename,
                "subtitle": photo.taken_on.isoformat() if photo.taken_on else "Photo",
                "latitude": photo.latitude,
                "longitude": photo.longitude,
                "status": "saved",
            }
        )
    return {"points": points, "unlocated": unlocated, "routing_note": ROUTING_NOTE}


def _booking_query(booking: Booking) -> str | None:
    """Text the phone can look up for a booking with no coordinates. Flights are skipped."""
    if booking.category == BookingCategory.flight:
        return None
    details = booking.details or {}
    for key in ("address", "meeting_point", "pickup_location", "venue"):
        value = details.get(key)
        if isinstance(value, str) and len(value.strip()) > 4:
            name = details.get("property_name") or details.get("venue")
            return f"{name}, {value.strip()}" if isinstance(name, str) and name not in value else value.strip()
    name = details.get("property_name") or booking.location_label
    return name.strip() if isinstance(name, str) and name.strip() else None


def _booking_name(booking: Booking) -> str:
    """The hotel or venue name when the confirmation had one, not the booking site."""
    details = booking.details or {}
    for key in ("property_name", "experience_name", "venue", "title"):
        value = details.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return booking.location_label or booking.provider
