"""Decisions made from Discover tiles, and the itinerary items they put on a day.

A member suggests a tile (a stay, flight, activity, place to eat, gym or coworking space)
for a day of the trip. It waits on the Decisions tab as an open slot with that day. When
the group says yes, the tile goes on the itinerary as a planned item linked to the slot;
once it is booked the item is confirmed and locked.
"""

import json
from datetime import UTC, date, datetime

from sqlalchemy import select

from app.models.entities import ItineraryItem, ItineraryKind, ItineraryStatus, Slot, SlotKind, TravelSpace

# Discover tab (or listing kind) -> the kind of decision.
TAB_KINDS = {
    "stay": SlotKind.stay,
    "flight": SlotKind.transport,
    "ground": SlotKind.transport,
    "activity": SlotKind.activity,
    "place": SlotKind.activity,
    "event": SlotKind.activity,
    "food": SlotKind.restaurant,
    "restaurant": SlotKind.restaurant,
    "gym": SlotKind.activity,
    "coworking": SlotKind.activity,
}

MAX_LISTING_BYTES = 24_000
_LISTING_KEYS = {
    "provider", "external_id", "name", "category", "description", "latitude", "longitude", "price_amount",
    "price_currency", "price_basis", "rating", "review_count", "rating_source", "images", "attribution",
    "refundable", "address", "booking_url", "availability", "last_updated", "start_at", "end_at",
    "duration_minutes", "stops", "price_level", "provider_id", "price_label", "details", "kind", "target", "tab",
}


def slot_kind(tab: str | None, listing: dict | None, fallback: SlotKind = SlotKind.stay) -> SlotKind:
    for key in (tab, (listing or {}).get("kind"), (listing or {}).get("category")):
        if key and key in TAB_KINDS:
            return TAB_KINDS[key]
    return fallback


def clean_listing(listing: dict | None, tab: str | None = None) -> dict | None:
    """The tile as Discover showed it, kept so anyone can open the same detail later. Size-capped."""
    if not listing or not isinstance(listing, dict):
        return None
    out = {k: v for k, v in listing.items() if k in _LISTING_KEYS}
    if isinstance(out.get("images"), list):
        out["images"] = [i for i in out["images"] if isinstance(i, str)][:6]
    if tab:
        out["tab"] = tab
    if len(json.dumps(out, default=str)) > MAX_LISTING_BYTES:
        out.pop("details", None)
        out.pop("description", None)
    if len(json.dumps(out, default=str)) > MAX_LISTING_BYTES:
        return {k: out.get(k) for k in ("provider", "external_id", "name", "category", "kind", "tab", "booking_url")}
    return out


def _item_kind(slot: Slot, listing: dict | None) -> ItineraryKind:
    category = (listing or {}).get("kind") or (listing or {}).get("category")
    if slot.kind == SlotKind.stay:
        return ItineraryKind.accommodation
    if slot.kind == SlotKind.transport:
        return ItineraryKind.flight if category == "flight" else ItineraryKind.transport
    if slot.kind == SlotKind.restaurant:
        return ItineraryKind.restaurant
    return ItineraryKind.activity


def _end_day(slot: Slot, listing: dict | None, query: dict | None) -> date | None:
    """A stay runs to its check-out day when the search said so; everything else is one day."""
    if slot.kind == SlotKind.stay and query and query.get("end_date"):
        try:
            end = date.fromisoformat(str(query["end_date"])[:10])
        except ValueError:
            return slot.day
        if slot.day and end > slot.day:
            return end
    return slot.day


def item_for(session, slot: Slot) -> ItineraryItem | None:
    return session.scalars(select(ItineraryItem).where(ItineraryItem.slot_id == slot.id)).first()


def place_on_itinerary(session, space: TravelSpace, slot: Slot, title: str, query: dict | None = None) -> ItineraryItem:
    """Put an accepted tile on its day. Owned by the trip owner, like every item on the trip."""
    item = item_for(session, slot)
    listing = slot.listing or {}
    if item is None:
        item = ItineraryItem(
            user_id=space.user_id, travel_space_id=space.id, slot_id=slot.id,
            kind=_item_kind(slot, listing), status=ItineraryStatus.planned, title=title[:240],
        )
        session.add(item)
    item.starts_on = slot.day
    item.ends_on = slot.end_day or _end_day(slot, listing, query)
    if slot.day and slot.time:
        # A planned time is the clock on the wall of that day; shown as typed.
        hour, minute = (int(x) for x in slot.time.split(":"))
        item.starts_at = datetime(slot.day.year, slot.day.month, slot.day.day, hour, minute, tzinfo=UTC)
        item.timezone = "UTC"
    else:
        item.starts_at = None
        item.timezone = None
    item.location_label = (listing.get("address") or None) and str(listing["address"])[:240]
    lat, lng = listing.get("latitude"), listing.get("longitude")
    item.latitude = float(lat) if isinstance(lat, (int, float)) else None
    item.longitude = float(lng) if isinstance(lng, (int, float)) else None
    city = listing.get("target")
    item.city = str(city)[:120] if city else None
    session.flush()
    return item


def remove_from_itinerary(session, slot: Slot) -> None:
    for item in session.scalars(select(ItineraryItem).where(ItineraryItem.slot_id == slot.id)).all():
        session.delete(item)


def mark_booked(session, slot: Slot, booking_id) -> None:
    """The tile on the itinerary is booked and locked. If the booking already has its own item
    on the trip, keep that one and drop the tile's, so the day doesn't show it twice."""
    item = item_for(session, slot)
    if item is None:
        return
    has_own = session.scalar(select(ItineraryItem.id).where(ItineraryItem.booking_id == booking_id))
    if has_own:
        session.delete(item)
    else:
        item.status = ItineraryStatus.confirmed


# Only these need booking. A restaurant is just a plan: it never shows "Not booked" or goes in the Book section.
BOOKABLE_SLOT_KINDS = {SlotKind.stay, SlotKind.transport, SlotKind.activity}


def needs_booking(kind: SlotKind | ItineraryKind | str) -> bool:
    value = getattr(kind, "value", kind)
    return value in {"stay", "transport", "activity", "accommodation", "flight"}


def add_to_itinerary(
    session, space: TravelSpace, user, *, title: str, tab: str | None = None, listing: dict | None = None,
    day: date | None = None, end_day: date | None = None, time: str | None = None, city: str | None = None,
    location_label: str | None = None, latitude: float | None = None, longitude: float | None = None,
) -> ItineraryItem:
    """Put a pick on the itinerary as a plain planned item. No decision is made; a member can send it to one later."""
    cleaned = clean_listing(listing, tab)
    kind = slot_kind(tab, cleaned, SlotKind.activity)
    probe = Slot(kind=kind, title=title)
    item_kind = _item_kind(probe, cleaned)
    item = ItineraryItem(
        user_id=space.user_id, travel_space_id=space.id, kind=item_kind, status=ItineraryStatus.planned,
        title=title.strip()[:240], starts_on=day, ends_on=end_day or day, listing=cleaned, added_by_id=user.id,
    )
    if day and time:
        hour, minute = (int(x) for x in time.split(":"))
        item.starts_at = datetime(day.year, day.month, day.day, hour, minute, tzinfo=UTC)
        item.timezone = "UTC"
    start_at = (cleaned or {}).get("start_at")
    if item.starts_at is None and isinstance(start_at, str):
        try:  # a flight or ticketed event carries its own time
            item.starts_at = datetime.fromisoformat(start_at.replace("Z", "+00:00"))
            item.timezone = item.timezone or "UTC"
        except ValueError:
            pass
    address = location_label or (cleaned or {}).get("address")
    item.location_label = str(address)[:240] if address else None
    lat = latitude if latitude is not None else (cleaned or {}).get("latitude")
    lng = longitude if longitude is not None else (cleaned or {}).get("longitude")
    item.latitude = float(lat) if isinstance(lat, (int, float)) else None
    item.longitude = float(lng) if isinstance(lng, (int, float)) else None
    place = city or (cleaned or {}).get("target")
    item.city = str(place)[:120] if place else None
    session.add(item)
    session.flush()
    return item
