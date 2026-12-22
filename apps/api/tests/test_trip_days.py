"""Every trip day knows its city: from the plan (wizard, editor, AI planner) and from bookings."""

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
from app.models.entities import Booking, BookingCategory, BookingSourceKind, TripCity, User  # noqa: E402
from app.services.stay_coverage import compute_coverage  # noqa: E402
from app.services.trip_cities import lay_out  # noqa: E402

API = "/api/v1"
D = date(2027, 3, 1)


def _city(name, nights=None, source="manual", arrive=None, leave=None, position=0):
    return TripCity(id=uuid.uuid4(), name=name, nights=nights, source=source, arrive_on=arrive, leave_on=leave, position=position)


def _names(city_of, start, count):
    return [city_of[start + timedelta(days=i)].name if (start + timedelta(days=i)) in city_of else None for i in range(count)]


def test_planned_cities_fill_nights_in_order():
    city_of = lay_out(D, D + timedelta(days=5), [_city("Goa", 3), _city("Mumbai", 2)])
    assert _names(city_of, D, 5) == ["Goa", "Goa", "Goa", "Mumbai", "Mumbai"]


def test_cities_without_nights_share_the_rest_and_leftovers_stay_put():
    city_of = lay_out(D, D + timedelta(days=5), [_city("Delhi", 1), _city("Agra"), _city("Jaipur")])
    assert _names(city_of, D, 5) == ["Delhi", "Agra", "Agra", "Jaipur", "Jaipur"]
    short = lay_out(D, D + timedelta(days=4), [_city("Goa", 1), _city("Mumbai", 1)])
    assert _names(short, D, 4) == ["Goa", "Mumbai", "Mumbai", "Mumbai"]


def test_booked_cities_win_and_the_plan_fills_around_them():
    booked = _city("Hampi", source="booking", arrive=D + timedelta(days=2), leave=D + timedelta(days=4))
    city_of = lay_out(D, D + timedelta(days=6), [booked, _city("Goa", 2), _city("Mumbai", 2)])
    assert _names(city_of, D, 6) == ["Goa", "Goa", "Hampi", "Hampi", "Mumbai", "Mumbai"]


def test_planned_change_of_city_asks_for_travel():
    planned = {D: "Goa", D + timedelta(days=1): "Goa", D + timedelta(days=2): "Mumbai"}
    coverage = compute_coverage(D, D + timedelta(days=3), [], [], [], planned)
    assert [(m.date, m.from_city, m.to_city) for m in coverage.moves] == [(D + timedelta(days=2), "Goa", "Mumbai")]


def _login(c, email):
    r = c.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "T"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_days_endpoint_from_wizard_plan_and_editor():
    with TestClient(create_app()) as c:
        h = _login(c, "days@t.test")
        start = date.today() + timedelta(days=30)
        sid = c.post(
            f"{API}/travel-spaces",
            json={
                "title": "India",
                "country_code": "IN",
                "start_date": start.isoformat(),
                "end_date": (start + timedelta(days=5)).isoformat(),
                "cities": [{"name": "Goa", "country_code": "IN", "nights": 3}, {"name": "Mumbai", "country_code": "IN", "nights": 2}],
            },
            headers=h,
        ).json()["id"]
        plan = c.get(f"{API}/travel-spaces/{sid}/days", headers=h).json()
        days = plan["days"]
        assert len(days) == 6
        assert [d["city"] for d in days] == ["Goa", "Goa", "Goa", "Mumbai", "Mumbai", "Mumbai"]
        assert days[0]["next_city"] == "Mumbai" and days[0]["next_on"] == (start + timedelta(days=3)).isoformat()
        assert days[3]["from_city"] == "Goa"
        assert days[5]["departure"] is True
        assert [(s["name"], s["nights"]) for s in plan["stops"]] == [("Goa", 3), ("Mumbai", 2)]

        # The editor replaces the whole plan.
        bare = c.post(f"{API}/travel-spaces", json={"title": "Somewhere"}, headers=h).json()
        assert bare["has_cities"] is False
        r = c.put(f"{API}/travel-spaces/{sid}/cities", json={"cities": [{"name": "Pune", "nights": 1}, {"name": "Goa", "nights": 4}]}, headers=h)
        assert r.status_code == 200, r.text
        assert [s["has_cities"] for s in c.get(f"{API}/travel-spaces", headers=h).json() if s["id"] == sid] == [True]
        assert [(x["name"], x["nights"]) for x in r.json()] == [("Pune", 1), ("Goa", 4)]
        days = c.get(f"{API}/travel-spaces/{sid}/days", headers=h).json()["days"]
        assert [d["city"] for d in days][:3] == ["Pune", "Goa", "Goa"]

        # The coverage asks how they get from Pune to Goa.
        moves = c.get(f"{API}/travel-spaces/{sid}/coverage", headers=h).json()["moves"]
        assert [(m["from_city"], m["to_city"]) for m in moves] == [("Pune", "Goa")]


def test_imported_booking_sets_the_city_of_its_days():
    with TestClient(create_app()) as c:
        h = _login(c, "days-import@t.test")
        start = date.today() + timedelta(days=50)
        sid = c.post(
            f"{API}/travel-spaces",
            json={"title": "Trip", "start_date": start.isoformat(), "end_date": (start + timedelta(days=4)).isoformat()},
            headers=h,
        ).json()["id"]
        with Session(get_engine()) as s:
            user = s.scalar(select(User).where(User.email == "days-import@t.test"))
            for offset, label in ((0, "Beach Rd, Goa, India"), (2, "Marine Dr, Mumbai, India")):
                s.add(Booking(
                    id=uuid.uuid4(), user_id=user.id, travel_space_id=uuid.UUID(sid), category=BookingCategory.accommodation,
                    provider="P", source=BookingSourceKind.gmail, details={}, location_label=label,
                    starts_at=datetime(*(start + timedelta(days=offset)).timetuple()[:3], 14, tzinfo=UTC),
                    ends_at=datetime(*(start + timedelta(days=offset + 2)).timetuple()[:3], 11, tzinfo=UTC),
                ))
            s.commit()
        days = c.get(f"{API}/travel-spaces/{sid}/days", headers=h).json()["days"]
        assert [d["city"] for d in days] == ["Goa", "Goa", "Mumbai", "Mumbai", "Mumbai"]
        assert days[2]["from_city"] == "Goa" and days[2]["source"] == "booking"


def test_planner_draft_saves_the_city_plan():
    with TestClient(create_app()) as c:
        h = _login(c, "days-planner@t.test")
        start = date.today() + timedelta(days=60)
        sid = c.post(f"{API}/travel-spaces", json={"title": "Plan"}, headers=h).json()["id"]
        brief = {
            "destination": "Goa and Mumbai",
            "start_date": start.isoformat(),
            "end_date": (start + timedelta(days=4)).isoformat(),
            "stops": [{"city": "Goa", "nights": 2}, {"city": "Mumbai", "nights": 2}],
        }
        r = c.post(f"{API}/travel-spaces/{sid}/planner/draft", headers=h, json={"brief": brief})
        assert r.status_code == 201, r.text
        assert [s["city"] for s in r.json()["stops"]] == ["Goa", "Mumbai"]
        days = c.get(f"{API}/travel-spaces/{sid}/days", headers=h).json()["days"]
        assert [d["city"] for d in days] == ["Goa", "Goa", "Mumbai", "Mumbai", "Mumbai"]


def test_trip_without_dates_still_lists_its_cities():
    with TestClient(create_app()) as c:
        h = _login(c, "undated@t.test")
        r = c.post(
            f"{API}/travel-spaces",
            json={
                "title": "Spain and Portugal",
                "date_mode": "flexible",
                "cities": [{"name": "Madrid", "country_code": "ES"}, {"name": "Lisbon", "country_code": "PT", "nights": 3}],
            },
            headers=h,
        )
        assert r.status_code in (200, 201), r.text
        plan = c.get(f"{API}/travel-spaces/{r.json()['id']}/days", headers=h).json()
        assert plan["days"] == []
        assert [(s["name"], s["nights"], s["arrive_on"]) for s in plan["stops"]] == [("Madrid", None, None), ("Lisbon", 3, None)]


def test_a_hotel_in_another_city_than_planned_is_a_conflict_and_the_booking_can_win():
    with TestClient(create_app()) as c:
        h = _login(c, "conflict@t.test")
        start = date.today() + timedelta(days=70)
        sid = c.post(
            f"{API}/travel-spaces",
            json={
                "title": "Germany",
                "start_date": start.isoformat(),
                "end_date": (start + timedelta(days=10)).isoformat(),
                "cities": [{"name": "Berlin", "nights": 3}, {"name": "Munich", "nights": 4}, {"name": "Frankfurt", "nights": 3}],
            },
            headers=h,
        ).json()["id"]
        # The plan has Munich on nights 4-7, but the hotel for nights 6-7 is in Frankfurt.
        with Session(get_engine()) as s:
            user = s.scalar(select(User).where(User.email == "conflict@t.test"))
            s.add(Booking(
                id=uuid.uuid4(), user_id=user.id, travel_space_id=uuid.UUID(sid), category=BookingCategory.accommodation,
                provider="P", source=BookingSourceKind.gmail, details={"property_name": "Moxy Frankfurt East"},
                starts_at=datetime(*(start + timedelta(days=5)).timetuple()[:3], 15, tzinfo=UTC),
                ends_at=datetime(*(start + timedelta(days=7)).timetuple()[:3], 11, tzinfo=UTC),
            ))
            s.commit()
        plan = c.get(f"{API}/travel-spaces/{sid}/days", headers=h).json()
        assert [(x["planned_city"], x["booked_city"], x["nights"]) for x in plan["conflicts"]] == [("Munich", "Frankfurt", 2)]
        conflict = plan["conflicts"][0]
        assert conflict["start"] == (start + timedelta(days=5)).isoformat() and len(conflict["booking_ids"]) == 1

        r = c.post(f"{API}/travel-spaces/{sid}/cities/follow-booking", json={"start": conflict["start"], "end": conflict["end"]}, headers=h)
        assert r.status_code == 200, r.text
        after = r.json()
        assert after["conflicts"] == []
        assert [(x["name"], x["nights"]) for x in after["stops"]] == [("Berlin", 3), ("Munich", 2), ("Frankfurt", 5)]
        planned = [(x["name"], x["nights"]) for x in c.get(f"{API}/travel-spaces/{sid}/cities", headers=h).json() if x["source"] == "manual"]
        assert planned == [("Berlin", 3), ("Munich", 2), ("Frankfurt", 5)]
        again = c.post(f"{API}/travel-spaces/{sid}/cities/follow-booking", json={"start": conflict["start"], "end": conflict["end"]}, headers=h)
        assert again.status_code == 409


def test_an_even_share_plan_never_conflicts():
    with TestClient(create_app()) as c:
        h = _login(c, "loose@t.test")
        start = date.today() + timedelta(days=80)
        sid = c.post(
            f"{API}/travel-spaces",
            json={"title": "Loose", "start_date": start.isoformat(), "end_date": (start + timedelta(days=6)).isoformat(),
                  "cities": [{"name": "Goa"}, {"name": "Mumbai"}]},
            headers=h,
        ).json()["id"]
        with Session(get_engine()) as s:
            user = s.scalar(select(User).where(User.email == "loose@t.test"))
            s.add(Booking(
                id=uuid.uuid4(), user_id=user.id, travel_space_id=uuid.UUID(sid), category=BookingCategory.accommodation,
                provider="P", source=BookingSourceKind.gmail, details={}, location_label="Marine Dr, Mumbai, India",
                starts_at=datetime(*(start + timedelta(days=2)).timetuple()[:3], 15, tzinfo=UTC),
                ends_at=datetime(*(start + timedelta(days=6)).timetuple()[:3], 11, tzinfo=UTC),
            ))
            s.commit()
        assert c.get(f"{API}/travel-spaces/{sid}/days", headers=h).json()["conflicts"] == []
