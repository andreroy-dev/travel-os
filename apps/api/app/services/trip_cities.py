"""The cities a trip visits, worked out from its bookings.

Each booking points at one town: where a flight, train, bus or ferry arrives,
where a hotel is, where a rental car is dropped off. Walking the trip's bookings
in date order gives its route, e.g. Bangalore -> Goa -> Mumbai. Consecutive
bookings in the same town merge into one stop.

Rows built this way have source "booking" and are rebuilt whenever bookings
change. Cities the traveller adds by hand ("manual") are kept as they are.
No AI: string parsing plus the bundled IATA airport list.
"""

import re
import unicodedata
import uuid
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import (
    Booking,
    BookingCategory,
    BookingStatus,
    TravelSpace,
    TripCity,
    UserPreference,
)
from app.services.timezones import _airports

_IATA = re.compile(r"^[A-Z]{3}$")
# Words that name a station or terminal rather than the town it serves.
_STATION = re.compile(
    r"\b(international\s+airport|airport|railway\s+station|train\s+station|bus\s+stand|bus\s+station|"
    r"station|terminal|terminus|junction|jn|central|cantt?|port|harbou?r|pier)\b\.?",
    re.IGNORECASE,
)


def norm(name: str | None) -> str:
    """Comparable form of a city name: lower case, accents and punctuation dropped."""
    text = unicodedata.normalize("NFKD", name or "")
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def _airport_city(code: str) -> tuple[str, str | None] | None:
    airport = _airports().get(code.upper())
    if not airport or not airport.get("city"):
        return None
    return airport["city"], (airport.get("country") or None)


def _town(label: str | None) -> str | None:
    """The town in an address: "12 Rue X, 75001 Paris, France" -> "Paris"."""
    parts = [p.strip() for p in (label or "").split(",") if p.strip()]
    if not parts:
        return None
    pick = parts[-2] if len(parts) >= 3 else parts[-1] if len(parts) == 2 else parts[0]
    pick = re.sub(r"^[\d\s-]+|[\d\s-]+$", "", pick).strip()
    return (pick or parts[0])[:120] or None


def _place(value: object) -> tuple[str, str | None] | None:
    """A stop name ("BLR", "Chennai Central", "Madgaon Jn, Goa") as a city."""
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    if _IATA.match(text):
        return _airport_city(text)
    first = text.split(",")[0]
    cleaned = re.sub(r"\s+", " ", _STATION.sub("", first)).strip(" -")
    return (cleaned or first.strip())[:120], None


def booking_city(booking: Booking) -> tuple[str, str | None] | None:
    """The town a booking takes the traveller to, with its country code when known."""
    details = booking.details or {}
    category = booking.category
    if category == BookingCategory.flight:
        segments = details.get("segments") or []
        last = segments[-1] if segments and isinstance(segments[-1], dict) else {}
        for value in (last.get("destination_code"), last.get("destination"), details.get("destination_code"), details.get("destination")):
            found = _place(value)
            if found:
                return found
        return None
    if category in (BookingCategory.train, BookingCategory.bus, BookingCategory.ferry):
        return _place(details.get("destination"))
    if category in (BookingCategory.car_rental, BookingCategory.transfer):
        return _place(details.get("dropoff_location"))
    if category == BookingCategory.cruise:
        return _place(details.get("disembarkation"))
    if category == BookingCategory.accommodation:
        town = _town(details.get("address") if isinstance(details.get("address"), str) else None)
        town = town or _town(booking.location_label)
        return (town, None) if town else None
    return None


def _home(session: Session, user_id: uuid.UUID) -> str:
    pref = session.scalar(select(UserPreference).where(UserPreference.user_id == user_id))
    return norm(pref.home_city) if pref and pref.home_city else ""


def route_from_bookings(bookings: list[Booking], home: str = "") -> list[dict]:
    """Stops in visiting order: name, country_code, arrive_on, leave_on, booking_ids."""
    dated = [b for b in bookings if b.status != BookingStatus.cancelled and b.starts_at is not None]
    dated.sort(key=lambda b: (b.start_day, 0 if b.category == BookingCategory.accommodation else -1))
    stops: list[dict] = []
    for booking in dated:
        found = booking_city(booking)
        if not found:
            continue
        name, country = found
        key = norm(name)
        if not key:
            continue
        arrive = booking.end_day if booking.category != BookingCategory.accommodation and booking.end_day else booking.start_day
        leave = booking.end_day if booking.category == BookingCategory.accommodation else None
        if stops and norm(stops[-1]["name"]) == key:
            stop = stops[-1]
            stop["booking_ids"].append(str(booking.id))
            stop["country_code"] = stop["country_code"] or country
            if leave and (stop["leave_on"] is None or leave > stop["leave_on"]):
                stop["leave_on"] = leave
            continue
        if stops and stops[-1]["leave_on"] is None:
            stops[-1]["leave_on"] = booking.start_day
        stops.append({"name": name, "country_code": country, "arrive_on": arrive, "leave_on": leave, "booking_ids": [str(booking.id)]})
    # Coming home is the end of the trip, not a stop on it.
    if home and stops and norm(stops[-1]["name"]) == home:
        stops.pop()
    return stops


def sync_trip_cities(session: Session, space: TravelSpace) -> list[TripCity]:
    """Rebuild the booking-derived stops of a trip and return all its cities in order."""
    bookings = list(session.scalars(select(Booking).where(Booking.travel_space_id == space.id)))
    stops = route_from_bookings(bookings, _home(session, space.user_id))
    existing = list(session.scalars(select(TripCity).where(TripCity.travel_space_id == space.id)))
    manual = [c for c in existing if c.source != "booking"]
    for city in existing:
        if city.source == "booking":
            session.delete(city)
    covered = {norm(s["name"]) for s in stops}
    built = [
        TripCity(
            travel_space_id=space.id,
            name=s["name"],
            country_code=(s["country_code"] or None),
            arrive_on=s["arrive_on"],
            leave_on=s["leave_on"],
            source="booking",
            booking_ids=s["booking_ids"],
        )
        for s in stops
    ]
    for city in built:
        session.add(city)
    # A city the traveller planned that a booking now covers is shown once, as booked.
    for city in manual:
        if norm(city.name) in covered:
            session.delete(city)
    kept = [c for c in manual if norm(c.name) not in covered]
    ordered = _order(built + kept)
    for index, city in enumerate(ordered):
        city.position = index
    session.flush()
    return ordered


def _order(cities: list[TripCity]) -> list[TripCity]:
    """Dated cities by arrival; undated planned ones keep their place after them."""
    far = date.max
    dated = sorted((c for c in cities if c.arrive_on), key=lambda c: (c.arrive_on or far, c.position))
    undated = sorted((c for c in cities if not c.arrive_on), key=lambda c: c.position)
    return dated + undated


def city_label(booking: Booking) -> str | None:
    found = booking_city(booking)
    return found[0] if found else None
