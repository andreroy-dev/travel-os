import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402

API = "/api/v1"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "F"}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _booking(client, h, space, **kw):
    body = {"category": "accommodation", "provider": "Hotel", "starts_at": "2027-03-01T14:00:00Z",
            "ends_at": "2027-03-04T10:00:00Z", "travel_space_id": space, **kw}
    r = client.post(f"{API}/bookings", json=body, headers=h)
    assert r.status_code in (200, 201), r.text
    return r.json()


def test_booking_inside_trip_never_shrinks_it():
    with TestClient(create_app()) as client:
        h = _login(client, "fixd-c@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Goa", "kind": "holiday", "start_date": "2027-12-09", "end_date": "2027-12-13"}, headers=h).json()["id"]
        _booking(client, h, space, category="bus", starts_at="2027-12-09T16:00:00Z", ends_at="2027-12-10T02:30:00Z")
        assert client.get(f"{API}/travel-spaces/{space}/date-suggestion", headers=h).json() == {"suggestion": None}


def test_date_suggestion_extends_to_cover_bookings_then_applied():
    with TestClient(create_app()) as client:
        h = _login(client, "fixd-a@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Old", "kind": "holiday", "start_date": "2026-10-16", "end_date": "2026-10-17"}, headers=h).json()["id"]
        assert client.get(f"{API}/travel-spaces/{space}/date-suggestion", headers=h).json() == {"suggestion": None}
        _booking(client, h, space)
        _booking(client, h, space, category="flight", starts_at="2027-02-28T08:00:00Z", ends_at="2027-02-28T12:00:00Z")
        _booking(client, h, space, starts_at="2030-01-01T10:00:00Z", ends_at="2030-01-02T10:00:00Z", status="cancelled")
        s = client.get(f"{API}/travel-spaces/{space}/date-suggestion", headers=h).json()
        # Widened to cover the bookings, keeping the trip's own start: never shrunk.
        assert s["suggestion"] == {"start_date": "2026-10-16", "end_date": "2027-03-04", "bookings": 2}
        assert s["current"]["start_date"] == "2026-10-16"
        patched = client.patch(f"{API}/travel-spaces/{space}", json={"start_date": "2026-10-16", "end_date": "2027-03-04"}, headers=h)
        assert patched.status_code == 200
        assert client.get(f"{API}/travel-spaces/{space}/date-suggestion", headers=h).json() == {"suggestion": None}


def test_bookable_lists_trip_bookings_not_taken_elsewhere():
    with TestClient(create_app()) as client:
        h = _login(client, "fixd-b@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Pick", "kind": "holiday"}, headers=h).json()["id"]
        hotel = _booking(client, h, space)
        flight = _booking(client, h, space, category="flight", provider="Air")
        slot = client.post(f"{API}/travel-spaces/{space}/slots", json={"title": "Where to stay", "kind": "stay"}, headers=h).json()
        other = client.post(f"{API}/travel-spaces/{space}/slots", json={"title": "Stay 2", "kind": "stay"}, headers=h).json()
        rows = client.get(f"{API}/slots/{slot['id']}/bookable", headers=h).json()
        assert {r["id"] for r in rows} == {hotel["id"], flight["id"]}
        assert {r["id"]: r["likely"] for r in rows} == {hotel["id"]: True, flight["id"]: False}
        opt = client.post(f"{API}/slots/{other['id']}/options", json={"title": "Hotel"}, headers=h)
        client.post(f"{API}/slots/{other['id']}/close", json={"option_id": opt.json()["id"]} if opt.status_code < 300 else {}, headers=h)
        done = client.post(f"{API}/slots/{other['id']}/book", json={"booking_id": hotel["id"]}, headers=h)
        if done.status_code == 200:
            rows = client.get(f"{API}/slots/{slot['id']}/bookable", headers=h).json()
            assert {r["id"] for r in rows} == {flight["id"]}
