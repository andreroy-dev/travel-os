import os
import tempfile
import uuid
from datetime import UTC, date, datetime, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import Booking, BookingCategory, BookingSourceKind, User  # noqa: E402
from app.services.trip_cities import booking_city, norm, route_from_bookings  # noqa: E402

API = "/api/v1"


def _at(d: date, hour: int = 10) -> datetime:
    return datetime(d.year, d.month, d.day, hour, tzinfo=UTC)


def _b(category, start, end=None, details=None, label=None, user_id=None, space_id=None):
    return Booking(
        id=uuid.uuid4(),
        user_id=user_id,
        travel_space_id=space_id,
        category=category,
        provider="P",
        source=BookingSourceKind.gmail,
        starts_at=_at(start),
        ends_at=_at(end) if end else None,
        details=details or {},
        location_label=label,
    )


def test_norm_folds_accents_and_case():
    assert norm("São Paulo") == norm("sao paulo") == "sao paulo"


def test_booking_city_reads_codes_and_strips_station_words():
    d = date(2027, 2, 1)
    flight = _b(BookingCategory.flight, d, details={"segments": [{"destination_code": "GOI"}]})
    assert booking_city(flight) is not None
    train = _b(BookingCategory.train, d, details={"destination": "Chennai Central"})
    assert booking_city(train)[0] == "Chennai"
    bus = _b(BookingCategory.bus, d, details={"destination": "Madgaon Bus Stand, Goa"})
    assert booking_city(bus)[0] == "Goa"  # Madgaon is in Goa
    hotel = _b(BookingCategory.accommodation, d, label="12 Rue X, 75001 Paris, France")
    assert booking_city(hotel)[0] == "Paris"


def test_route_merges_same_city_and_drops_home():
    d = date(2027, 3, 1)
    bookings = [
        _b(BookingCategory.train, d, d, details={"destination": "Goa"}),
        _b(BookingCategory.accommodation, d, d + timedelta(days=3), label="Beach Rd, Goa, India"),
        _b(BookingCategory.bus, d + timedelta(days=3), d + timedelta(days=3), details={"destination": "Mumbai Central"}),
        _b(BookingCategory.accommodation, d + timedelta(days=3), d + timedelta(days=5), label="Marine Dr, Mumbai, India"),
        _b(BookingCategory.train, d + timedelta(days=5), d + timedelta(days=6), details={"destination": "Bangalore"}),
    ]
    stops = route_from_bookings(bookings, home=norm("Bangalore"))
    assert [s["name"] for s in stops] == ["Goa", "Mumbai"]
    assert stops[0]["arrive_on"] == d and stops[0]["leave_on"] == d + timedelta(days=3)
    assert len(stops[0]["booking_ids"]) == 2
    assert stops[1]["leave_on"] == d + timedelta(days=5)


def test_city_endpoints_and_booking_derived_route():
    with TestClient(create_app()) as c:
        r = c.post(f"{API}/auth/dev-login", json={"email": "cities@t.test", "display_name": "C"})
        h = {"Authorization": f"Bearer {r.json()['access_token']}"}
        start = date.today() + timedelta(days=40)
        space = c.post(
            f"{API}/travel-spaces",
            json={
                "title": "India loop",
                "start_date": start.isoformat(),
                "end_date": (start + timedelta(days=8)).isoformat(),
                "cities": [{"name": "Goa", "country_code": "IN"}, {"name": "goa"}, {"name": "Hampi"}],
            },
            headers=h,
        ).json()
        sid = space["id"]
        cities = c.get(f"{API}/travel-spaces/{sid}/cities", headers=h).json()
        assert [x["name"] for x in cities] == ["Goa", "Hampi"]
        assert all(x["source"] == "manual" for x in cities)

        assert c.post(f"{API}/travel-spaces/{sid}/cities", json={"name": "HAMPI"}, headers=h).status_code == 409
        added = c.post(f"{API}/travel-spaces/{sid}/cities", json={"name": "Mysore"}, headers=h)
        assert added.status_code in (200, 201), added.text
        mysore = next(x for x in added.json() if x["name"] == "Mysore")
        patched = c.patch(f"{API}/travel-spaces/{sid}/cities/{mysore['id']}", json={"name": "Mysuru"}, headers=h)
        assert patched.status_code == 200, patched.text
        assert c.delete(f"{API}/travel-spaces/{sid}/cities/{mysore['id']}", headers=h).status_code in (200, 204)

        # A hotel booking in Goa sets Goa's dates; the planned Goa row stays as the plan.
        with Session(get_engine()) as s:
            user = s.scalar(select(User).where(User.email == "cities@t.test"))
            s.add(_b(BookingCategory.accommodation, start, start + timedelta(days=3), label="Beach Rd, Goa, India", user_id=user.id, space_id=uuid.UUID(sid)))
            s.commit()
        cities = c.get(f"{API}/travel-spaces/{sid}/cities", headers=h).json()
        assert [(x["name"], x["source"]) for x in cities] == [("Goa", "booking"), ("Goa", "manual"), ("Hampi", "manual")]
        goa = cities[0]
        assert goa["arrive_on"] == start.isoformat() and len(goa["booking_ids"]) == 1
        assert c.patch(f"{API}/travel-spaces/{sid}/cities/{goa['id']}", json={"name": "X"}, headers=h).status_code == 409
        assert c.delete(f"{API}/travel-spaces/{sid}/cities/{goa['id']}", headers=h).status_code == 409
        assert c.delete(f"{API}/travel-spaces/{sid}/cities/{uuid.uuid4()}", headers=h).status_code == 404


def test_city_comes_from_the_address_or_the_property_name_never_the_name_itself():
    from app.services.city_names import city_in_address, city_in_name

    assert city_in_address("Mauritiuswall 64-66, Köln, Deutschland, 50676") == "Cologne"
    assert city_in_address("12 Rue X, 75001 Paris, France") == "Paris"
    assert city_in_address("MeetMe23") is None
    assert city_in_name("MEININGER Hotel München Olympiapark") == "Munich"
    assert city_in_name("Zostel Goa") == "Goa"
    assert city_in_name("The Grand Hotel") is None
    assert norm("München") == norm("Munich") and norm("Bangalore") == norm("Bengaluru")

    hostel = _b(BookingCategory.accommodation, date(2027, 1, 1), date(2027, 1, 3), details={"property_name": "MEININGER Hotel München Olympiapark"}, label="MEININGER Hotel München Olympiapark")
    assert booking_city(hostel)[0] == "Munich"
    unknown = _b(BookingCategory.accommodation, date(2027, 1, 1), date(2027, 1, 3), details={"property_name": "MeetMe23"})
    assert booking_city(unknown) is None


def test_a_stay_in_another_city_moves_the_itinerary_there_for_its_nights():
    with TestClient(create_app()) as c:
        r = c.post(f"{API}/auth/dev-login", json={"email": "macau@t.test", "display_name": "M"})
        h = {"Authorization": f"Bearer {r.json()['access_token']}"}
        start = date.today() + timedelta(days=60)
        space = c.post(
            f"{API}/travel-spaces",
            json={
                "title": "Hong Kong",
                "start_date": start.isoformat(),
                "end_date": (start + timedelta(days=6)).isoformat(),
                "cities": [{"name": "Hong Kong", "country_code": "HK", "nights": 6}],
            },
            headers=h,
        ).json()
        sid = space["id"]
        with Session(get_engine()) as s:
            user = s.scalar(select(User).where(User.email == "macau@t.test"))
            s.add(_b(BookingCategory.accommodation, start + timedelta(days=2), start + timedelta(days=4), label="Macau", user_id=user.id, space_id=uuid.UUID(sid)))
            s.commit()
        plan = c.get(f"{API}/travel-spaces/{sid}/days", headers=h)
        assert plan.status_code == 200, plan.text
        names = [d["city"] for d in plan.json()["days"]]
        assert names[2] == "Macau" and names[3] == "Macau", names
        assert names[0] == "Hong Kong" and names[5] == "Hong Kong", names
