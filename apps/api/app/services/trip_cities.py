"""The cities a trip stays in, and which city the traveller is in on each day.

Two sources feed it:
- Bookings ("booking" rows, rebuilt whenever bookings change).
- The traveller's plan ("manual" rows: the new-trip wizard, the city editor, the
  AI planner), each lasting a number of nights.

`day_plan` lays both over the trip's days: booked cities take the nights their
bookings cover, planned cities fill the rest in order. Every day then has a city,
the city it came from on a travel day, and the next city ahead.

Each booking points at one town: where a flight, train, bus or ferry arrives,
where a hotel is, where a rental car is dropped off. Walking the trip's bookings
in date order gives its route, e.g. Bangalore -> Goa -> Mumbai. Consecutive
bookings in the same town merge into one stop.

Rows built this way have source "booking" and are rebuilt whenever bookings
change. Cities the traveller adds by hand ("manual") are kept as they are.
No AI: string parsing plus the bundled IATA airport list.
"""

import re
import uuid
from datetime import date, timedelta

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
from app.services.city_names import canonical, city_in_address, city_in_name, city_key
from app.services.timezones import _airports

_IATA = re.compile(r"^[A-Z]{3}$")
# Words that name a station or terminal rather than the town it serves.
_STATION = re.compile(
    r"\b(international\s+airport|airport|railway\s+station|train\s+station|bus\s+stand|bus\s+station|"
    r"station|terminal|terminus|junction|jn|central|cantt?|port|harbou?r|pier)\b\.?",
    re.IGNORECASE,
)


def norm(name: str | None) -> str:
    """Comparable form of a city name: lower case, accents and punctuation dropped, local and old
    names resolved ("München" and "Munich", "Bangalore" and "Bengaluru" compare equal)."""
    return city_key(name)


def _airport_city(code: str) -> tuple[str, str | None] | None:
    airport = _airports().get(code.upper())
    if not airport or not airport.get("city"):
        return None
    return canonical(airport["city"]), (airport.get("country") or None)


def _place(value: object) -> tuple[str, str | None] | None:
    """A stop name ("BLR", "Chennai Central", "Madgaon Jn, Goa") as a city."""
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    if _IATA.match(text):
        return _airport_city(text)
    first = text.split(",")[0]
    cleaned = re.sub(r"\s+", " ", _STATION.sub("", first)).strip(" -")
    return canonical(cleaned or first.strip())[:120], None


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
        # The town from the address; failing that, a town named in the property's name.
        # Never the property name itself: "MEININGER Hotel München Olympiapark" is Munich.
        address = details.get("address") if isinstance(details.get("address"), str) else None
        town = city_in_address(address) or city_in_address(booking.location_label)
        for name in (details.get("property_name"), booking.location_label, details.get("title")):
            if town:
                break
            town = city_in_name(name if isinstance(name, str) else None)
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
    # Planned cities stay even when a booking covers them: they are the plan that a booking
    # is checked against (see `find_conflicts`). `lay_out` lets the booking set their nights.
    ordered = order_cities(built + manual)
    for index, city in enumerate(ordered):
        city.position = index
    session.flush()
    return ordered


def order_cities(cities: list[TripCity]) -> list[TripCity]:
    """Dated cities by arrival; undated planned ones keep their place after them."""
    far = date.max
    dated = sorted((c for c in cities if c.arrive_on), key=lambda c: (c.arrive_on or far, c.position))
    undated = sorted((c for c in cities if not c.arrive_on), key=lambda c: c.position)
    return dated + undated


def city_label(booking: Booking) -> str | None:
    found = booking_city(booking)
    return found[0] if found else None


MAX_PLAN_DAYS = 400


def clean_name(name: str) -> str:
    return re.sub(r"\s+", " ", name or "").strip()[:120]


def replace_plan(session: Session, space: TravelSpace, cities: list[dict]) -> list[TripCity]:
    """Replace the traveller's planned cities with `cities` (name, country_code, nights), in order.

    Booked cities are untouched. A repeated name keeps its first place.
    """
    for city in session.scalars(select(TripCity).where(TripCity.travel_space_id == space.id, TripCity.source != "booking")):
        session.delete(city)
    session.flush()
    seen: set[str] = set()
    for index, city in enumerate(cities):
        name = clean_name(city.get("name") or "")
        if not name or norm(name) in seen:
            continue
        seen.add(norm(name))
        nights = city.get("nights")
        country = city.get("country_code")
        session.add(
            TripCity(
                travel_space_id=space.id,
                name=name,
                country_code=country.upper() if isinstance(country, str) and len(country) == 2 else None,
                nights=int(nights) if isinstance(nights, int) and nights > 0 else None,
                arrive_on=city.get("arrive_on"),
                leave_on=city.get("leave_on"),
                position=index,
                source="manual",
            )
        )
    session.flush()
    return sync_trip_cities(session, space)


def lay_out(start: date, end: date, cities: list[TripCity]) -> dict[date, TripCity]:
    """The city of each night from `start` to the night before `end`.

    1. Booked cities take the nights from arrival to leaving (to the trip's end when
       nothing follows). A planned city that is also booked gets its nights from the
       booking, not from the plan.
    2. A planned city with fixed dates and no length keeps those nights if free.
    3. The other planned cities fill the free nights in order: their `nights`, or an
       even share of what is left when no length was given.
    4. A night still without a city stays in the previous night's city.
    """
    total = min(max((end - start).days, 0), MAX_PLAN_DAYS)
    nights = [start + timedelta(days=i) for i in range(total)]
    city_of: dict[date, TripCity] = {}
    booked = [c for c in cities if c.source == "booking" and c.arrive_on]
    for index, city in enumerate(booked):
        later = [b.arrive_on for b in booked[index + 1:] if b.arrive_on and b.arrive_on > city.arrive_on]
        until = city.leave_on or (min(later) if later else end)
        for night in nights:
            if city.arrive_on <= night < until and night not in city_of:
                city_of[night] = city
    booked_names = {norm(c.name) for c in booked}
    planned = [c for c in cities if c.source != "booking" and norm(c.name) not in booked_names]
    fixed = [c for c in planned if c.nights is None and c.arrive_on and c.leave_on]
    for city in fixed:
        for night in nights:
            if city.arrive_on <= night < city.leave_on and night not in city_of:
                city_of[night] = city
    flowing = [c for c in planned if c not in fixed]
    free = [n for n in nights if n not in city_of]
    if flowing and free:
        asked = sum(c.nights or 0 for c in flowing)
        open_ended = [c for c in flowing if not c.nights]
        spare = max(len(free) - asked, 0)
        share, extra = divmod(spare, len(open_ended)) if open_ended else (0, 0)
        cursor = 0
        for city in flowing:
            if city.nights:
                count = city.nights
            else:
                count = share + (1 if extra > 0 else 0)
                extra -= 1
            for night in free[cursor:cursor + count]:
                city_of[night] = city
            cursor += count
    previous: TripCity | None = None
    for night in nights:
        if night in city_of:
            previous = city_of[night]
        elif previous is not None:
            city_of[night] = previous
    return city_of


def _span(session: Session, space: TravelSpace, cities: list[TripCity]) -> tuple[date, date] | None:
    if space.start_date and space.end_date and space.end_date >= space.start_date:
        return space.start_date, space.end_date
    booked = [c for c in cities if c.source == "booking" and c.arrive_on]
    if not booked:
        return None
    first = min(c.arrive_on for c in booked)
    last = max((c.leave_on or c.arrive_on) for c in booked)
    return first, max(last, first)


def day_plan(session: Session, space: TravelSpace) -> dict:
    """Every day of the trip with its city, plus the cities laid out as dated stops."""
    cities = sync_trip_cities(session, space)
    span = _span(session, space, cities)
    if span is None:
        # No dates yet: the cities still show, in order, with whatever nights were planned.
        return {
            "days": [],
            "stops": [
                {"name": c.name, "country_code": c.country_code, "source": c.source, "city_id": c.id,
                 "arrive_on": None, "leave_on": None, "nights": c.nights}
                for c in _unique(cities)
            ],
            "conflicts": [],
            **_checks(session, space),
        }
    start, end = span
    city_of = lay_out(start, end, cities)
    checks = _checks(session, space)
    # Where two bookings disagree, the plan is not the question yet: settle the bookings first.
    conflicts = [
        c for c in find_conflicts(start, end, cities)
        if not any(c["start"] < k["end"] and c["end"] > k["start"] for k in checks["clashes"])
    ]

    stops: list[dict] = []
    for night in sorted(city_of):
        city = city_of[night]
        if stops and stops[-1]["_city"] is city and stops[-1]["leave_on"] == night:
            stops[-1]["leave_on"] = night + timedelta(days=1)
            stops[-1]["nights"] += 1
            continue
        stops.append({
            "_city": city, "name": city.name, "country_code": city.country_code, "source": city.source,
            "city_id": city.id, "arrive_on": night, "leave_on": night + timedelta(days=1), "nights": 1,
        })

    days: list[dict] = []
    count = min((end - start).days, MAX_PLAN_DAYS)
    for offset in range(count + 1):
        day = start + timedelta(days=offset)
        tonight = city_of.get(day)
        last_night = city_of.get(day - timedelta(days=1))
        here = tonight or last_night
        entry = {
            "date": day,
            "city": here.name if here else None,
            "country_code": here.country_code if here else None,
            "source": here.source if here else None,
            "from_city": last_night.name if tonight and last_night and norm(last_night.name) != norm(tonight.name) else None,
            "departure": day == end and tonight is None and last_night is not None,
            "next_city": None,
            "next_on": None,
        }
        for stop in stops:
            if stop["arrive_on"] > day and here is not None and norm(stop["name"]) != norm(here.name):
                entry["next_city"], entry["next_on"] = stop["name"], stop["arrive_on"]
                break
        days.append(entry)
    for stop in stops:
        stop.pop("_city")
    return {"days": days, "stops": stops, "conflicts": conflicts, **checks}


def _checks(session: Session, space: TravelSpace) -> dict:
    from app.services.group_coverage import check_bookings

    found = check_bookings(session, space)
    return {"clashes": found["clashes"], "people_gaps": found["gaps"]}


def _unique(cities: list[TripCity]) -> list[TripCity]:
    """One entry per city name, the booked one first."""
    seen: set[str] = set()
    out: list[TripCity] = []
    for city in sorted(cities, key=lambda c: 0 if c.source == "booking" else 1):
        if norm(city.name) not in seen:
            seen.add(norm(city.name))
            out.append(city)
    return [c for c in cities if c in out]


def _nights(start: date, end: date) -> list[date]:
    return [start + timedelta(days=i) for i in range(min(max((end - start).days, 0), MAX_PLAN_DAYS))]


def _plan_nights(start: date, end: date, cities: list[TripCity]) -> dict[date, TripCity]:
    """The traveller's plan on its own, as if nothing were booked."""
    return lay_out(start, end, [c for c in cities if c.source != "booking"])


def _stay_nights(start: date, end: date, cities: list[TripCity]) -> dict[date, TripCity]:
    """Nights a booked stay covers (hotels and other places with a check-out day)."""
    out: dict[date, TripCity] = {}
    for city in cities:
        if city.source != "booking" or not city.arrive_on or not city.leave_on:
            continue
        for night in _nights(start, end):
            if city.arrive_on <= night < city.leave_on:
                out.setdefault(night, city)
    return out


def _full_plan(cities: list[TripCity]) -> bool:
    planned = [c for c in cities if c.source != "booking"]
    return bool(planned) and all(c.nights or (c.arrive_on and c.leave_on) for c in planned)


def find_conflicts(start: date, end: date, cities: list[TripCity]) -> list[dict]:
    """Nights where a booked stay is in a different city from the one the plan has for them.

    Only checked when every planned city has its nights (or dates) set: a plan of
    "even shares" is too loose to disagree with a booking. Consecutive nights with
    the same planned and booked city are one conflict.
    """
    if not _full_plan(cities):
        return []
    plan = _plan_nights(start, end, cities)
    out: list[dict] = []
    for night, booked in sorted(_stay_nights(start, end, cities).items()):
        planned = plan.get(night)
        if planned is None or norm(planned.name) == norm(booked.name):
            continue
        last = out[-1] if out else None
        if last and last["_key"] == (planned.id, booked.id) and last["end"] == night:
            last["end"] = night + timedelta(days=1)
            last["nights"] += 1
            continue
        out.append({
            "_key": (planned.id, booked.id), "planned_city": planned.name, "booked_city": booked.name,
            "start": night, "end": night + timedelta(days=1), "nights": 1, "booking_ids": list(booked.booking_ids or []),
        })
    for conflict in out:
        conflict.pop("_key")
    return out


class NoConflict(ValueError):
    pass


def follow_booking(session: Session, space: TravelSpace, start: date, end: date) -> None:
    """Rewrite the plan so the nights from `start` to `end` are in the booked city.

    The plan becomes the old plan with the booked stays laid over those nights, as a list
    of cities with nights in order. A city visited twice gets two planned entries.
    """
    cities = sync_trip_cities(session, space)
    span = _span(session, space, cities)
    if span is None:
        raise NoConflict("This trip has no dates.")
    conflicts = [c for c in find_conflicts(*span, cities) if c["start"] < end and c["end"] > start]
    if not conflicts:
        raise NoConflict("There is no conflict on those nights.")
    plan = _plan_nights(*span, cities)
    stays = _stay_nights(*span, cities)
    runs: list[list] = []
    for night in sorted(plan):
        city = stays[night] if start <= night < end and night in stays else plan[night]
        if runs and norm(runs[-1][0].name) == norm(city.name):
            runs[-1][1] += 1
        else:
            runs.append([city, 1])
    countries = {norm(c.name): c.country_code for c in cities if c.country_code}
    for city in cities:
        if city.source != "booking":
            session.delete(city)
    session.flush()
    for index, (city, count) in enumerate(runs):
        session.add(TripCity(
            travel_space_id=space.id, name=city.name, country_code=countries.get(norm(city.name)),
            nights=count, position=index, source="manual",
        ))
    session.flush()
    sync_trip_cities(session, space)


def night_cities(session: Session, space: TravelSpace) -> dict[date, str]:
    """The city name of each night, for the travel prompts in stay coverage."""
    cities = sync_trip_cities(session, space)
    span = _span(session, space, cities)
    if span is None:
        return {}
    return {night: city.name for night, city in lay_out(*span, cities).items()}
