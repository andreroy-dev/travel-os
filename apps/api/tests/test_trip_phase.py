"""Before, during and after a trip: decided by its dates in its own cities' time zones."""

import os
import tempfile
import uuid
from datetime import UTC, date, datetime, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.models.entities import Booking, BookingCategory, BookingStatus, Destination, TravelSpace, TripCity  # noqa: E402
from app.services.trip_phase import phase_of  # noqa: E402

API = "/api/v1"
START, END = date(2026, 12, 29), date(2027, 1, 31)


def _space(start=START, end=END, destination=None):
    space = TravelSpace(id=uuid.uuid4(), user_id=uuid.uuid4(), title="Trip", start_date=start, end_date=end)
    if destination:
        space.destination = Destination(name=destination)
    return space


def _city(name, arrive=None, leave=None, position=0, nights=None):
    return TripCity(
        id=uuid.uuid4(), name=name, arrive_on=arrive, leave_on=leave, position=position, source="manual", nights=nights
    )


def _flight(leaves, zone="Asia/Kolkata", status=BookingStatus.confirmed, category=BookingCategory.flight):
    return Booking(id=uuid.uuid4(), category=category, status=status, starts_at=leaves, timezone=zone)


def _at(*parts):
    return datetime(*parts, tzinfo=UTC)


CITIES = [_city("Munich", START, date(2027, 1, 5)), _city("New York", date(2027, 1, 5), END, 1)]


@pytest.mark.parametrize(
    ("now", "name", "day"),
    [
        (_at(2026, 12, 28, 22, 59), "before", None),  # 23:59 in Munich
        (_at(2026, 12, 28, 23, 0), "during", 1),  # midnight in Munich, though still the 28th in UTC
        (_at(2026, 12, 31, 12), "during", 3),
        (_at(2027, 2, 1, 4, 59), "during", 34),  # 23:59 in New York
        (_at(2027, 2, 1, 5, 0), "after", None),  # midnight in New York
    ],
)
def test_the_phase_changes_at_midnight_in_the_first_and_last_city(now, name, day):
    phase = phase_of(_space(), CITIES, now=now)
    assert (phase.name, phase.day, phase.days) == (name, day, 34)
    assert (phase.start_timezone, phase.end_timezone) == ("Europe/Berlin", "America/New_York")


def test_a_flight_the_evening_before_makes_departure_day_day_one():
    flight = _flight(_at(2026, 12, 28, 14, 5))  # 19:35 on the 28th in India
    phase = phase_of(_space(), CITIES, [flight], now=_at(2026, 12, 28, 12))
    assert (phase.name, phase.starts_on, phase.day, phase.days) == ("during", date(2026, 12, 28), 1, 35)


@pytest.mark.parametrize(
    "booking",
    [
        _flight(_at(2026, 12, 28, 14, 5), status=BookingStatus.cancelled),
        _flight(_at(2026, 12, 27, 14, 5)),
        _flight(_at(2026, 12, 28, 14, 5), category=BookingCategory.accommodation),
    ],
)
def test_other_bookings_do_not_move_the_start(booking):
    assert phase_of(_space(), CITIES, [booking], now=_at(2026, 12, 28, 12)).starts_on == START


def test_no_dates_is_always_planning_and_no_end_stays_on_the_trip():
    assert phase_of(_space(None, None), [], now=_at(2030, 1, 1)).name == "before"
    open_ended = phase_of(_space(end=None), CITIES, now=_at(2030, 1, 1))
    assert (open_ended.name, open_ended.days) == ("during", None)


def test_planned_cities_without_dates_still_give_the_zones():
    plan = [_city("Munich", nights=20), _city("New York", position=1, nights=13)]
    phase = phase_of(_space(), plan, now=_at(2027, 2, 1, 4, 59))
    assert (phase.name, phase.start_timezone, phase.end_timezone) == ("during", "Europe/Berlin", "America/New_York")


def test_today_carries_the_zone_of_the_city_the_trip_is_in():
    plan = [_city("Munich", nights=20), _city("New York", position=1, nights=13)]
    zones = {
        day: phase_of(_space(), plan, now=_at(*day, 12)).today_timezone
        for day in [(2026, 12, 1), (2026, 12, 31), (2027, 1, 25), (2027, 3, 1)]
    }
    assert list(zones.values()) == ["Europe/Berlin", "Europe/Berlin", "America/New_York", "America/New_York"]


def test_the_zone_falls_back_to_destination_then_owner_then_utc():
    assert phase_of(_space(destination="Tokyo"), []).start_timezone == "Asia/Tokyo"
    assert phase_of(_space(), [], home_zone="Asia/Kolkata").start_timezone == "Asia/Kolkata"
    assert phase_of(_space(), [], home_zone="nonsense").start_timezone == "UTC"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "T"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_every_trip_response_carries_the_phase_and_new_dates_change_it_at_once():
    today = datetime.now(UTC).date()
    with TestClient(create_app()) as client:
        headers = _login(client, "phases@example.com")
        made = client.post(
            f"{API}/travel-spaces",
            headers=headers,
            json={
                "title": "Phases",
                "destination_name": "Munich",
                "start_date": str(today - timedelta(days=3)),
                "end_date": str(today + timedelta(days=3)),
            },
        ).json()
        assert made["trip_phase"]["name"] == "during"
        assert made["trip_phase"]["day"] == 4
        url = f"{API}/travel-spaces/{made['id']}"
        moved = client.patch(
            url,
            headers=headers,
            json={"start_date": str(today + timedelta(days=10)), "end_date": str(today + timedelta(days=12))},
        ).json()
        assert moved["trip_phase"]["name"] == "before"
        # A phone in another zone gets the same answer: the trip decides, not the viewer.
        for zone in ("Pacific/Kiritimati", "Pacific/Pago_Pago"):
            got = client.get(url, headers=headers | {"X-Timezone": zone}).json()
            assert got["trip_phase"] == moved["trip_phase"]
        listed = client.get(f"{API}/travel-spaces", headers=headers).json()
        assert listed[0]["trip_phase"] == moved["trip_phase"]
