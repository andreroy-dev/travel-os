"""Which phase a trip is in: before, during or after.

Everyone on a shared trip sees the same phase, so it depends on the trip alone: its dates, read on
the calendar of its first city (for the start) and its last city (for the end). The phone's clock
and the viewer's own zone never decide it. The zones and dates go to the app too, so a screen opened
offline can work the phase out again from the same rule.
"""

from collections import defaultdict
from collections.abc import Iterable
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Booking, BookingCategory, BookingStatus, TravelSpace, TripCity, UserPreference
from app.schemas import TripPhaseOut
from app.services.timezones import is_valid_zone, local_date, zone_for_place
from app.services.trip_cities import lay_out, order_cities

TRAVEL = {
    BookingCategory.flight,
    BookingCategory.train,
    BookingCategory.bus,
    BookingCategory.ferry,
    BookingCategory.cruise,
}


def phase_of(
    space: TravelSpace,
    cities: list[TripCity],
    bookings: Iterable[Booking] = (),
    *,
    home_zone: str | None = None,
    now: datetime | None = None,
) -> TripPhaseOut:
    now = now or datetime.now(UTC)
    live = [b for b in bookings if b.status != BookingStatus.cancelled]
    start, end = space.start_date, space.end_date
    by_day = lay_out(start, end, order_cities(cities)) if start and end else {}
    ordered = [by_day[day] for day in sorted(by_day)] or order_cities(cities)
    fallback = _fallback_zone(space, live, home_zone)
    city_zones = [zone for city in ordered if (zone := _zone_of(city))]
    first = city_zones[0] if city_zones else fallback
    last = city_zones[-1] if city_zones else fallback

    if start is None:
        return TripPhaseOut(
            name="before", starts_on=None, ends_on=end, start_timezone=first, end_timezone=last,
            today=local_date(now, first), today_timezone=first,
        )
    if _leaves_the_evening_before(start, live):
        start -= timedelta(days=1)
    days = (end - start).days + 1 if end else None
    today, here = local_date(now, first), first
    if today < start:
        name = "before"
    elif end and local_date(now, last) > end:
        name, here = "after", last
    else:
        name, here = "during", _zone_of(by_day.get(today)) or first
    today = local_date(now, here)
    day = max(1, min((today - start).days + 1, days or 10_000)) if name == "during" else None
    return TripPhaseOut(
        name=name, starts_on=start, ends_on=end, start_timezone=first, end_timezone=last,
        today=today, today_timezone=here, day=day, days=days,
    )


def trip_phases(
    session: Session, spaces: Iterable[TravelSpace], now: datetime | None = None
) -> dict[UUID, TripPhaseOut]:
    """The phase of each trip, in three queries however many trips there are."""
    spaces = list(spaces)
    if not spaces:
        return {}
    ids = [space.id for space in spaces]
    cities: dict[UUID, list[TripCity]] = defaultdict(list)
    for city in session.scalars(select(TripCity).where(TripCity.travel_space_id.in_(ids))):
        cities[city.travel_space_id].append(city)
    bookings: dict[UUID, list[Booking]] = defaultdict(list)
    wanted = TRAVEL | {BookingCategory.accommodation}
    for booking in session.scalars(
        select(Booking).where(Booking.travel_space_id.in_(ids), Booking.category.in_(wanted))
    ):
        bookings[booking.travel_space_id].append(booking)
    owners = {space.user_id for space in spaces}
    homes = dict(
        session.execute(
            select(UserPreference.user_id, UserPreference.timezone).where(UserPreference.user_id.in_(owners))
        ).all()
    )
    return {
        space.id: phase_of(
            space, cities[space.id], bookings[space.id], home_zone=homes.get(space.user_id), now=now
        )
        for space in spaces
    }


def _leaves_the_evening_before(start: date, bookings: list[Booking]) -> bool:
    eve = start - timedelta(days=1)
    return any(b.category in TRAVEL and b.start_day == eve for b in bookings)


def _zone_of(city: TripCity | None) -> str | None:
    return zone_for_place(city.name) if city else None


def _fallback_zone(space: TravelSpace, bookings: list[Booking], home_zone: str | None) -> str:
    """A zone for a trip with no known city: its destination, its first stay, its owner's zone, then UTC."""
    if space.destination is not None and (zone := zone_for_place(space.destination.name)):
        return zone
    stays = [b for b in bookings if b.category == BookingCategory.accommodation and is_valid_zone(b.timezone)]
    if stays:
        far = datetime.max
        return min(stays, key=lambda b: b.starts_at.replace(tzinfo=None) if b.starts_at else far).timezone
    return home_zone if is_valid_zone(home_zone) else "UTC"
