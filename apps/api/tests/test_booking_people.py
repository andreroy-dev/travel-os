"""Who a booking is for, its seats, stays that clash, and group members left without a booking."""

import os
import tempfile
import uuid
from datetime import date, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import TripMember, TripRole, User  # noqa: E402

API = "/api/v1"


def _login(c, email, name):
    r = c.post(f"{API}/auth/dev-login", json={"email": email, "display_name": name}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _uid(email):
    with Session(get_engine()) as s:
        return str(s.scalar(select(User.id).where(User.email == email)))


def _join(sid, email):
    with Session(get_engine()) as s:
        s.add(TripMember(travel_space_id=uuid.UUID(sid), user_id=uuid.UUID(_uid(email)), role=TripRole.editor))
        s.commit()


def _trip(c, h, start, nights=6):
    return c.post(
        f"{API}/travel-spaces",
        json={"title": "Germany", "start_date": start.isoformat(), "end_date": (start + timedelta(days=nights)).isoformat()},
        headers=h,
    ).json()["id"]


def _at(day, hour):
    return f"{day.isoformat()}T{hour:02d}:00:00+00:00"


def _stay(c, h, sid, city, first, last, **extra):
    r = c.post(f"{API}/bookings", json={
        "travel_space_id": sid, "category": "accommodation", "provider": f"Hotel {city}",
        "location_label": f"Hauptstrasse 1, {city}, Germany",
        "starts_at": _at(first, 15), "ends_at": _at(last, 11), **extra,
    }, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def _flight(c, h, sid, day, **extra):
    r = c.post(f"{API}/bookings", json={
        "travel_space_id": sid, "category": "flight", "provider": "Air One",
        "details": {"destination_code": "LIS"}, "starts_at": _at(day, 8), "ends_at": _at(day, 11), **extra,
    }, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def test_two_stays_in_different_towns_on_one_night_are_a_clash():
    with TestClient(create_app()) as c:
        h = _login(c, "clash@t.test", "Asha")
        start = date.today() + timedelta(days=60)
        sid = _trip(c, h, start)
        munich = _stay(c, h, sid, "Munich", start + timedelta(days=2), start + timedelta(days=3))
        berlin = _stay(c, h, sid, "Berlin", start + timedelta(days=2), start + timedelta(days=4))
        plan = c.get(f"{API}/travel-spaces/{sid}/days", headers=h).json()
        assert len(plan["clashes"]) == 1
        clash = plan["clashes"][0]
        assert sorted(clash["cities"]) == ["Berlin", "Munich"] and clash["nights"] == 1
        assert clash["start"] == (start + timedelta(days=2)).isoformat()
        assert set(clash["booking_ids"]) == {munich["id"], berlin["id"]}
        assert plan["people_gaps"] == []  # a solo trip has nobody to leave out

        # Moving Munich a night earlier settles it.
        c.patch(f"{API}/bookings/{munich['id']}", json={
            "starts_at": _at(start + timedelta(days=1), 15), "ends_at": _at(start + timedelta(days=2), 11),
        }, headers=h)
        assert c.get(f"{API}/travel-spaces/{sid}/days", headers=h).json()["clashes"] == []


def test_a_cancelled_stay_never_clashes():
    with TestClient(create_app()) as c:
        h = _login(c, "cancel@t.test", "Asha")
        start = date.today() + timedelta(days=61)
        sid = _trip(c, h, start)
        _stay(c, h, sid, "Munich", start, start + timedelta(days=2))
        _stay(c, h, sid, "Berlin", start, start + timedelta(days=2), status="cancelled")
        assert c.get(f"{API}/travel-spaces/{sid}/days", headers=h).json()["clashes"] == []


def test_group_members_without_a_stay_or_flight_are_named():
    with TestClient(create_app()) as c:
        owner = _login(c, "own-g@t.test", "Asha")
        ben = _login(c, "ben-g@t.test", "Ben")
        _login(c, "cy-g@t.test", "Cy")
        start = date.today() + timedelta(days=62)
        sid = _trip(c, owner, start)
        _join(sid, "ben-g@t.test")
        _join(sid, "cy-g@t.test")
        me, b, cy = _uid("own-g@t.test"), _uid("ben-g@t.test"), _uid("cy-g@t.test")

        # Asha books a hotel for herself and Ben; Cy has nowhere to sleep.
        hotel = _stay(c, owner, sid, "Munich", start, start + timedelta(days=2), traveller_ids=[me, b])
        assert set(hotel["traveller_ids"]) == {me, b}
        # Asha books the flight for all three; Ben books his own as well, which is fine.
        _flight(c, owner, sid, start + timedelta(days=3), traveller_ids=[me, cy])
        _flight(c, ben, sid, start + timedelta(days=3))

        gaps = c.get(f"{API}/travel-spaces/{sid}/days", headers=owner).json()["people_gaps"]
        assert [(g["kind"], [p["name"] for p in g["missing"]], g["nights"]) for g in gaps] == [("stay", ["Cy"], 2)]
        assert gaps[0]["city"] == "Munich" and [p["name"] for p in gaps[0]["covered"]] == ["Asha", "Ben"]

        # Adding Cy to the hotel closes the gap.
        c.patch(f"{API}/bookings/{hotel['id']}", json={"traveller_ids": [me, b, cy]}, headers=owner)
        assert c.get(f"{API}/travel-spaces/{sid}/days", headers=owner).json()["people_gaps"] == []


def test_a_flight_for_some_of_the_group_flags_the_rest_and_can_be_dismissed():
    with TestClient(create_app()) as c:
        owner = _login(c, "own-f@t.test", "Asha")
        _login(c, "ben-f@t.test", "Ben")
        start = date.today() + timedelta(days=63)
        sid = _trip(c, owner, start)
        _join(sid, "ben-f@t.test")
        _flight(c, owner, sid, start)
        gaps = c.get(f"{API}/travel-spaces/{sid}/days", headers=owner).json()["people_gaps"]
        assert [(g["kind"], g["category"], g["city"], [p["name"] for p in g["missing"]]) for g in gaps] == [
            ("travel", "flight", "Lisbon", ["Ben"])
        ]
        r = c.post(f"{API}/travel-spaces/{sid}/prompts/dismiss", json={"kind": "people", "key": gaps[0]["key"]}, headers=owner)
        assert r.status_code == 204
        assert c.get(f"{API}/travel-spaces/{sid}/days", headers=owner).json()["people_gaps"] == []


def test_only_trip_members_can_be_travellers_and_seats_follow_them():
    with TestClient(create_app()) as c:
        owner = _login(c, "own-s@t.test", "Asha")
        _login(c, "ben-s@t.test", "Ben")
        _login(c, "out-s@t.test", "Stranger")
        start = date.today() + timedelta(days=64)
        sid = _trip(c, owner, start)
        _join(sid, "ben-s@t.test")
        me, b, out = _uid("own-s@t.test"), _uid("ben-s@t.test"), _uid("out-s@t.test")

        r = c.post(f"{API}/bookings", json={
            "travel_space_id": sid, "category": "bus", "provider": "FlixBus", "traveller_ids": [me, out],
        }, headers=owner)
        assert r.status_code == 422

        bus = _flight(c, owner, sid, start, traveller_ids=[me, b], seats=[
            {"user_id": me, "seat": " 14c "}, {"user_id": b, "seat": "14D"},
        ])
        assert [(s["user_id"], s["seat"]) for s in bus["seats"]] == [(me, "14C"), (b, "14D")]

        # A seat for someone the booking is not for is refused.
        r = c.patch(f"{API}/bookings/{bus['id']}", json={"seats": [{"user_id": out, "seat": "1A"}]}, headers=owner)
        assert r.status_code == 422
        # Taking Ben off the booking takes his seat with him.
        r = c.patch(f"{API}/bookings/{bus['id']}", json={"traveller_ids": [me]}, headers=owner)
        assert r.status_code == 200, r.text
        assert [s["seat"] for s in r.json()["seats"]] == ["14C"]
        # A solo seat with no member named still works.
        r = c.patch(f"{API}/bookings/{bus['id']}", json={"seats": [{"seat": "2B"}]}, headers=owner)
        assert r.json()["seats"] == [{"user_id": None, "name": None, "seat": "2B"}]


def test_a_member_missing_on_back_to_back_nights_is_one_gap_even_when_stays_overlap():
    with TestClient(create_app()) as c:
        owner = _login(c, "own-r@t.test", "Asha")
        _login(c, "cy-r@t.test", "Cy")
        start = date.today() + timedelta(days=65)
        sid = _trip(c, owner, start)
        _join(sid, "cy-r@t.test")
        me = _uid("own-r@t.test")
        # Munich for two nights, and Berlin booked over the second one: a clash,
        # and Cy left out of both nights, which should read as one two-night gap.
        _stay(c, owner, sid, "Munich", start, start + timedelta(days=2), traveller_ids=[me])
        _stay(c, owner, sid, "Berlin", start + timedelta(days=1), start + timedelta(days=2), traveller_ids=[me])
        plan = c.get(f"{API}/travel-spaces/{sid}/days", headers=owner).json()
        assert len(plan["clashes"]) == 1
        gaps = plan["people_gaps"]
        assert [(g["nights"], [p["name"] for p in g["missing"]], len(g["bookings"])) for g in gaps] == [(2, ["Cy"], 2)]
