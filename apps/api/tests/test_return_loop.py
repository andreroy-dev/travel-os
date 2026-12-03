import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402

API = "/api/v1"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _setup(client, h):
    space = client.post(f"{API}/travel-spaces", json={"title": "Vienna", "kind": "holiday"}, headers=h).json()["id"]
    slot = client.post(
        f"{API}/travel-spaces/{space}/suggest", headers=h,
        json={"kind": "stay", "title": "Hotel Sacher", "provider": "Booking.com",
              "url": "https://www.booking.com/hotel/x", "estimated_cost": "180", "currency": "EUR"},
    ).json()
    return space, slot


def _booking(client, h, **kw):
    body = {"category": "accommodation", "provider": "Booking.com", "starts_at": "2027-03-01T14:00:00Z",
            "ends_at": "2027-03-04T10:00:00Z", "price_amount": "540", "price_currency": "EUR", **kw}
    r = client.post(f"{API}/bookings", json=body, headers=h)
    assert r.status_code in (200, 201), r.text
    return r.json()


def test_did_you_book_then_match_then_one_tap():
    with TestClient(create_app()) as client:
        h = _login(client, "loop-a@travelos.test")
        space, slot = _setup(client, h)
        option = slot["options"][0]
        assert client.get(f"{API}/return-loop", headers=h).json() == {"matches": [], "prompts": []}

        opened = client.post(f"{API}/slots/{slot['id']}/options/{option['id']}/open", headers=h)
        assert opened.json()["url"].startswith("https://www.booking.com")
        loop = client.get(f"{API}/return-loop", headers=h).json()
        assert [p["option_title"] for p in loop["prompts"]] == ["Hotel Sacher"] and loop["matches"] == []

        booking = _booking(client, h)  # the confirmation arrives
        loop = client.get(f"{API}/return-loop", headers=h).json()
        assert loop["prompts"] == []  # the match is asked instead
        match = loop["matches"][0]
        assert match["booking_id"] == booking["id"] and match["option_id"] == option["id"]
        assert any("provider" in r for r in match["reasons"])

        done = client.post(f"{API}/slots/{slot['id']}/confirm-booking", json={"booking_id": booking["id"], "option_id": option["id"]}, headers=h)
        assert done.status_code == 200, done.text
        assert done.json()["status"] == "booked" and done.json()["booking_id"] == booking["id"]
        assert client.get(f"{API}/return-loop", headers=h).json() == {"matches": [], "prompts": []}
        ledger = client.get(f"{API}/travel-spaces/{space}/ledger", headers=h).json()
        assert [e["booking_id"] for e in ledger["expenses"]] == [booking["id"]]
        again = client.post(f"{API}/slots/{slot['id']}/confirm-booking", json={"booking_id": booking["id"]}, headers=h)
        assert again.status_code == 409


def test_unrelated_booking_is_not_offered_and_not_yet_stops_the_prompt():
    with TestClient(create_app()) as client:
        h = _login(client, "loop-b@travelos.test")
        _space, slot = _setup(client, h)
        option = slot["options"][0]
        client.post(f"{API}/slots/{slot['id']}/options/{option['id']}/open", headers=h)
        _booking(client, h, provider="Airbnb", category="flight")  # wrong kind and provider
        _booking(client, h, provider="Airbnb")  # right kind, other provider, no place in common
        assert client.get(f"{API}/return-loop", headers=h).json()["matches"] == []
        client.post(f"{API}/slots/{slot['id']}/options/{option['id']}/not-booked", headers=h)
        assert client.get(f"{API}/return-loop", headers=h).json()["prompts"] == []
        client.post(f"{API}/slots/{slot['id']}/options/{option['id']}/open", headers=h)  # opening again asks again
        assert len(client.get(f"{API}/return-loop", headers=h).json()["prompts"]) == 1


def test_other_peoples_bookings_and_slots_are_off_limits():
    with TestClient(create_app()) as client:
        h = _login(client, "loop-c@travelos.test")
        other = _login(client, "loop-d@travelos.test")
        _space, slot = _setup(client, h)
        option = slot["options"][0]
        foreign = _booking(client, other)
        r = client.post(f"{API}/slots/{slot['id']}/confirm-booking", json={"booking_id": foreign["id"], "option_id": option["id"]}, headers=h)
        assert r.status_code == 404
        assert client.post(f"{API}/slots/{slot['id']}/options/{option['id']}/open", headers=other).status_code in (403, 404)
        assert client.get(f"{API}/return-loop", headers=other).json()["matches"] == []
