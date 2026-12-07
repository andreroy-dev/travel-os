"""Bookings checked against each other and against the people on the trip.

Two checks, both from the bookings alone (no AI):

- Clashes: the same person has stays in two different towns on the same night,
  such as a Munich hotel and a Berlin hotel both for 30 December. Holds for solo
  and group trips.
- People gaps (group trips only): a stay or a ride covers some members and not
  others. Stays are checked night by night. Flights, trains, buses and ferries are
  checked by where they arrive and on which day: if Asha's flight lands in Lisbon
  on 3 May and Ben has nothing arriving there that day, Ben is missing.

Who a booking is for is `Booking.travellers`: the members picked on it, or the
person who added it. Only people on the trip count. Activities, tours, car hire
and the rest may be for any subset, so they are never flagged.
"""

import hashlib
import uuid
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Booking, BookingCategory, BookingStatus, TravelSpace, TripMember, User
from app.services.slots import member_ids
from app.services.trip_cities import booking_city, norm

RIDES = (BookingCategory.flight, BookingCategory.train, BookingCategory.bus, BookingCategory.ferry)
MAX_NIGHTS = 400


Windows = dict[uuid.UUID, tuple[date | None, date | None]]


def _on_trip(window: tuple[date | None, date | None] | None, day: date) -> bool:
    """Whether someone is on the trip on a day. No window means the whole trip."""
    if window is None:
        return True
    arrives, leaves = window
    return (arrives is None or day >= arrives) and (leaves is None or day <= leaves)


def _expected(members: set[uuid.UUID], windows: Windows | None, day: date) -> set[uuid.UUID]:
    """The members who should have a stay or ride on this day, leaving out people who are not there yet or have gone."""
    if not windows:
        return members
    return {m for m in members if _on_trip(windows.get(m), day)}


def _live(bookings: list[Booking]) -> list[Booking]:
    return [b for b in bookings if b.status != BookingStatus.cancelled and b.starts_at is not None]


def _stay_nights(booking: Booking) -> list[date]:
    first, last = booking.start_day, booking.end_day
    if first is None or last is None or last <= first:
        return []
    return [first + timedelta(days=i) for i in range(min((last - first).days, MAX_NIGHTS))]


def _ref(booking: Booking, city: str | None = None) -> dict:
    return {"id": str(booking.id), "provider": booking.provider, "city": city}


def _key(*parts: object) -> str:
    return hashlib.sha1("|".join(str(p) for p in parts).encode()).hexdigest()[:24]


def _runs(nights: list[date]) -> list[tuple[date, date]]:
    """Consecutive nights as (first night, morning after the last)."""
    out: list[list[date]] = []
    for night in sorted(set(nights)):
        if out and out[-1][1] == night:
            out[-1][1] = night + timedelta(days=1)
        else:
            out.append([night, night + timedelta(days=1)])
    return [(a, b) for a, b in out]


def booking_clashes(bookings: list[Booking], names: dict[uuid.UUID, str]) -> list[dict]:
    """Nights where one person has stays in different towns.

    Each clash: cities (in booking order), travellers (names), start, end, nights,
    booking_ids and bookings ({id, provider, city}). Consecutive nights between the
    same bookings are one clash.
    """
    held: dict[tuple[uuid.UUID, date], list[tuple[Booking, str]]] = defaultdict(list)
    for booking in _live(bookings):
        if booking.category != BookingCategory.accommodation:
            continue
        found = booking_city(booking)
        if not found:
            continue
        for night in _stay_nights(booking):
            for person in booking.travellers:
                held[(person, night)].append((booking, found[0]))
    by_set: dict[tuple[str, ...], dict] = {}
    for (person, night), stays in held.items():
        towns = {norm(city) for _, city in stays}
        if len(towns) < 2:
            continue
        stays = sorted(stays, key=lambda pair: (pair[0].starts_at, pair[0].created_at or pair[0].starts_at, str(pair[0].id)))
        ids = tuple(sorted(str(b.id) for b, _ in stays))
        entry = by_set.setdefault(ids, {"nights": [], "people": set(), "stays": stays})
        entry["nights"].append(night)
        entry["people"].add(person)
    out: list[dict] = []
    for ids, entry in by_set.items():
        cities: list[str] = []
        for _, city in entry["stays"]:
            if norm(city) not in {norm(c) for c in cities}:
                cities.append(city)
        refs = [_ref(b, city) for b, city in entry["stays"]]
        for start, end in _runs(entry["nights"]):
            out.append({
                "cities": cities,
                "travellers": sorted(names.get(p, "Someone") for p in entry["people"]),
                "start": start,
                "end": end,
                "nights": (end - start).days,
                "booking_ids": list(ids),
                "bookings": refs,
            })
    return sorted(out, key=lambda c: (c["start"], c["cities"]))


def people_gaps(
    bookings: list[Booking], members: set[uuid.UUID], names: dict[uuid.UUID, str], windows: Windows | None = None
) -> list[dict]:
    """Stays and rides that cover some of the group and not the rest.

    Each gap: kind ("stay" or "travel"), category, city, start, end (the morning
    after the last night for a stay, the same day for a ride), nights, missing and
    covered ({user_id, name}), bookings ({id, provider, city}) and a key to dismiss it by.
    Nobody is missing on a solo trip. Someone who joins later or leaves earlier (`windows`: user id to
    first and last day) is only expected on the days they are there.
    """
    if len(members) < 2:
        return []
    live = _live(bookings)
    gaps: list[dict] = []

    # Stays, night by night.
    nightly: dict[date, list[tuple[Booking, str | None]]] = defaultdict(list)
    for booking in live:
        if booking.category != BookingCategory.accommodation:
            continue
        found = booking_city(booking)
        for night in _stay_nights(booking):
            nightly[night].append((booking, found[0] if found else None))
    grouped: dict[tuple, list[date]] = defaultdict(list)
    for night, stays in nightly.items():
        covered = set().union(*(b.travellers for b, _ in stays)) & members
        missing = _expected(members, windows, night) - covered
        if not covered or not missing:
            continue
        # Back-to-back nights that leave out the same people are one gap, even
        # when the bookings change partway (Munich, then Munich and Berlin).
        grouped[(frozenset(missing), frozenset(covered))].append(night)
    for (missing, covered), nights in grouped.items():
        for start, end in _runs(nights):
            run = [start + timedelta(days=i) for i in range((end - start).days)]
            stays = sorted(
                {b.id: (b, city) for night in run for b, city in nightly[night]}.values(),
                key=lambda pair: pair[0].starts_at,
            )
            gaps.append(_gap("stay", BookingCategory.accommodation, stays, start, end, missing, covered, names))

    # Rides, by where and when they arrive.
    arrivals: dict[tuple[str, date], list[tuple[Booking, str]]] = defaultdict(list)
    for booking in live:
        if booking.category not in RIDES:
            continue
        found = booking_city(booking)
        day = booking.end_day or booking.start_day
        if not found or day is None:
            continue
        arrivals[(norm(found[0]), day)].append((booking, found[0]))
    for (_, day), rides in arrivals.items():
        covered = set().union(*(b.travellers for b, _ in rides)) & members
        missing = _expected(members, windows, day) - covered
        if not covered or not missing:
            continue
        rides.sort(key=lambda pair: pair[0].starts_at)
        gaps.append(_gap("travel", rides[0][0].category, rides, day, day, missing, covered, names))
    return sorted(gaps, key=lambda g: (g["start"], g["kind"]))


def _gap(kind, category, pairs, start, end, missing, covered, names) -> dict:
    people = lambda ids: [  # noqa: E731
        {"user_id": str(p), "name": names.get(p, "Someone")}
        for p in sorted(ids, key=lambda p: names.get(p, ""))
    ]
    ids = sorted(str(b.id) for b, _ in pairs)
    return {
        "kind": kind,
        "category": getattr(category, "value", category),
        "city": next((city for _, city in pairs if city), None),
        "start": start,
        "end": end,
        "nights": (end - start).days,
        "missing": people(missing),
        "covered": people(covered),
        "bookings": [_ref(b, city) for b, city in pairs],
        "key": _key(kind, start, ",".join(sorted(map(str, missing))), ",".join(ids)),
    }


def member_names(session: Session, people: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    users = session.scalars(select(User).where(User.id.in_(people))).all() if people else []
    return {u.id: (u.display_name or u.username or "Someone") for u in users}


def member_windows(session: Session, space: TravelSpace) -> Windows:
    """Each member's first and last day on the trip, for those who set one."""
    rows = session.execute(
        select(TripMember.user_id, TripMember.arrives_on, TripMember.leaves_on).where(
            TripMember.travel_space_id == space.id
        )
    ).all()
    return {uid: (a, l) for uid, a, l in rows if a is not None or l is not None}


def check_bookings(session: Session, space: TravelSpace) -> dict:
    """Clashes and people gaps for a trip, with every member's name."""
    bookings = list(session.scalars(select(Booking).where(Booking.travel_space_id == space.id)))
    members = member_ids(session, space)
    people = members | {p for b in bookings for p in b.travellers}
    names = member_names(session, people)
    windows = member_windows(session, space)
    return {"clashes": booking_clashes(bookings, names), "gaps": people_gaps(bookings, members, names, windows)}
