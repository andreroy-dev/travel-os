import os
import tempfile
from datetime import date, timedelta
from decimal import Decimal

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.services import itinerary_draft  # noqa: E402
from app.services.providers import NormalizedListing  # noqa: E402

API = "/api/v1"
START = date.today() + timedelta(days=60)


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _trip(client, h, cities=("Berlin",)):
    return client.post(f"{API}/travel-spaces", json={
        "title": "Germany", "start_date": START.isoformat(), "end_date": (START + timedelta(days=3)).isoformat(),
        "cities": [{"name": c, "country_code": "DE"} for c in cities],
    }, headers=h).json()["id"]


def _join(client, owner, space, guest, role="editor"):
    inv = client.post(f"{API}/travel-spaces/{space}/invites", json={"invitee_name": "Guest"}, headers=owner).json()
    client.post(f"{API}/invites/{inv['token']}/accept", headers=guest)
    me = next(m for m in client.get(f"{API}/travel-spaces/{space}/members", headers=guest).json() if m["is_you"])
    client.patch(f"{API}/travel-spaces/{space}/members/{me['user_id']}", json={"role": role}, headers=owner)


TILE = {"kind": "activity", "tab": "activity", "title": "Reichstag dome", "provider": "Viator",
        "url": "https://www.viator.com/x", "note": "Sunset is the best time",
        "listing": {"name": "Reichstag dome", "provider": "Viator", "external_id": "r1", "category": "activity",
                    "latitude": 52.5186, "longitude": 13.3762, "images": ["https://img/x.jpg"], "target": "Berlin",
                    "secret_field": "dropped"}}


def _items(client, h, space):
    return client.get(f"{API}/itinerary", params={"travel_space_id": space}, headers=h).json()["items"]


def test_tile_suggested_for_a_day_then_accepted_declined_and_removed():
    with TestClient(create_app()) as c:
        owner, guest = _login(c, "tile-o@t.test"), _login(c, "tile-g@t.test")
        space = _trip(c, owner)
        _join(c, owner, space, guest)
        day = (START + timedelta(days=1)).isoformat()
        r = c.post(f"{API}/travel-spaces/{space}/suggest", json={**TILE, "day": day}, headers=guest)
        assert r.status_code == 201, r.text
        slot = r.json()
        assert slot["day"] == day and slot["note"] == "Sunset is the best time"
        assert slot["suggested_by"] == "tile-g" and slot["source"] == "member" and slot["kind"] == "activity"
        assert "secret_field" not in slot["listing"] and slot["listing"]["tab"] == "activity"
        assert slot["itinerary_item_id"] is None
        # a day outside the trip is refused
        bad = c.post(f"{API}/travel-spaces/{space}/suggest", json={**TILE, "day": (START - timedelta(days=5)).isoformat()}, headers=guest)
        assert bad.status_code == 422
        # yes: it goes on its day
        acc = c.post(f"{API}/slots/{slot['id']}/accept", headers=owner)
        assert acc.status_code == 200, acc.text
        assert acc.json()["status"] == "decided" and acc.json()["itinerary_item_id"]
        items = [i for i in _items(c, owner, space) if i.get("slot_id") == slot["id"]]
        assert len(items) == 1 and items[0]["starts_on"] == day and items[0]["status"] == "planned"
        # no: off the itinerary
        dec = c.post(f"{API}/slots/{slot['id']}/decline", headers=owner)
        assert dec.status_code == 200 and dec.json()["status"] == "declined"
        assert not [i for i in _items(c, owner, space) if i.get("slot_id") == slot["id"]]
        # the suggester may remove their own; a stranger may not
        stranger = _login(c, "tile-s@t.test")
        assert c.delete(f"{API}/slots/{slot['id']}", headers=stranger).status_code in (403, 404)
        assert c.delete(f"{API}/slots/{slot['id']}", headers=guest).status_code == 204
        assert c.get(f"{API}/slots/{slot['id']}", headers=owner).status_code == 404


def test_booked_tile_is_locked_and_clear_all_takes_it_but_keeps_the_itinerary():
    with TestClient(create_app()) as c:
        h = _login(c, "tile-b@t.test")
        space = _trip(c, h)
        day = START.isoformat()
        stay = c.post(f"{API}/travel-spaces/{space}/suggest", json={**TILE, "kind": "stay", "tab": "stay", "title": "Hotel Adlon", "day": day}, headers=h).json()
        c.post(f"{API}/travel-spaces/{space}/suggest", json={**TILE, "day": day}, headers=h).json()
        c.post(f"{API}/slots/{stay['id']}/accept", headers=h)
        booking = c.post(f"{API}/bookings", json={
            "category": "accommodation", "provider": "Booking.com", "travel_space_id": space,
            "starts_at": f"{day}T14:00:00Z", "ends_at": f"{(START + timedelta(days=2)).isoformat()}T10:00:00Z",
        }, headers=h).json()
        booked = c.post(f"{API}/slots/{stay['id']}/book", json={"booking_id": booking["id"]}, headers=h)
        assert booked.status_code == 200, booked.text
        assert c.post(f"{API}/slots/{stay['id']}/decline", headers=h).status_code == 409
        assert c.delete(f"{API}/slots/{stay['id']}", headers=h).status_code == 409
        cleared = c.delete(f"{API}/travel-spaces/{space}/slots", headers=h)
        # Clear all takes booked decisions too: a booked one is on the itinerary already.
        assert cleared.status_code == 200 and cleared.json()["removed"] == 2
        assert c.get(f"{API}/travel-spaces/{space}/slots", headers=h).json() == []
        assert any(i["status"] == "confirmed" for i in c.get(f"{API}/itinerary", params={"travel_space_id": space}, headers=h).json()["items"])


def _fake(category, n):
    return [NormalizedListing(provider="Fake", external_id=f"{category}-{i}", name=f"{category.title()} {i}",
                              category=category, price_amount=Decimal("10"), price_currency="EUR",
                              booking_url="https://example.com/x") for i in range(n)]


def test_companion_drafts_then_pushes_itinerary(monkeypatch):
    monkeypatch.setattr(itinerary_draft.registry, "search", lambda q: _fake(q.category, 5))
    with TestClient(create_app()) as c:
        h = _login(c, "tile-d@t.test")
        space = _trip(c, h)
        r = c.post(f"{API}/ai/chat", json={"message": "Draft a whole itinerary for me", "travel_space_id": space}, headers=h)
        assert r.status_code == 200, r.text
        proposal = r.json()["proposal"]
        assert proposal["kind"] == "draft_itinerary"
        tabs = [t["tab"] for t in proposal["tiles"]]
        assert tabs.count("stay") == 1 and "activity" in tabs and "food" in tabs
        # a member who is not the owner can't push it
        guest = _login(c, "tile-dg@t.test")
        _join(c, h, space, guest)
        assert c.post(f"{API}/travel-spaces/{space}/planner/push", json={"tiles": proposal["tiles"]}, headers=guest).status_code == 403
        pushed = c.post(f"{API}/travel-spaces/{space}/planner/push", json={"tiles": proposal["tiles"]}, headers=h)
        assert pushed.status_code == 200, pushed.text
        assert pushed.json()["placed"] == len(proposal["tiles"])
        # The AI's picks go straight on the itinerary: no decision is made.
        assert c.get(f"{API}/travel-spaces/{space}/slots", headers=h).json() == []
        items = [i for i in _items(c, h, space) if i.get("listing")]
        assert len(items) == len(proposal["tiles"])
        stay = next(i for i in items if i["kind"] == "accommodation")
        assert stay["starts_on"] == START.isoformat() and stay["ends_on"] == (START + timedelta(days=3)).isoformat()
        # pushing the same draft twice adds nothing
        assert c.post(f"{API}/travel-spaces/{space}/planner/push", json={"tiles": proposal["tiles"]}, headers=h).json()["placed"] == 0
        # a guest asking gets told only the owner can
        r2 = c.post(f"{API}/ai/chat", json={"message": "draft the itinerary", "travel_space_id": space}, headers=guest)
        assert r2.json()["proposal"] is None and "owner" in r2.json()["reply"]


def test_draft_covers_each_city_and_survives_a_failing_provider(monkeypatch):
    def flaky(q):
        if q.category == "place":
            raise RuntimeError("provider down")
        return _fake(q.category, 6)

    monkeypatch.setattr(itinerary_draft.registry, "search", flaky)
    with TestClient(create_app()) as c:
        h = _login(c, "tile-m@t.test")
        space = _trip(c, h, cities=("Berlin", "Munich"))
        proposal = c.post(f"{API}/ai/chat", json={"message": "plan the day-by-day itinerary", "travel_space_id": space}, headers=h).json()["proposal"]
        assert proposal is not None
        tabs = [t["tab"] for t in proposal["tiles"]]
        assert tabs.count("stay") == 2 and "activity" in tabs
        assert "food" not in tabs  # the failing provider leaves a gap, not a failed draft
        assert {t["city"] for t in proposal["tiles"]} == {"Berlin", "Munich"}
        days = [t["day"] for t in proposal["tiles"]]
        assert days == sorted(days)
        assert all(START.isoformat() <= d <= (START + timedelta(days=3)).isoformat() for d in days)


def test_draft_without_dates_or_listings_says_why(monkeypatch):
    monkeypatch.setattr(itinerary_draft.registry, "search", lambda q: [])
    with TestClient(create_app()) as c:
        h = _login(c, "tile-n@t.test")
        space = _trip(c, h)
        empty = c.post(f"{API}/ai/chat", json={"message": "draft the itinerary", "travel_space_id": space}, headers=h).json()
        assert empty["proposal"] is None and "couldn't find listings" in empty["reply"]
        bare = c.post(f"{API}/travel-spaces", json={"title": "Someday"}, headers=h).json()["id"]
        nodates = c.post(f"{API}/ai/chat", json={"message": "build me an itinerary", "travel_space_id": bare}, headers=h).json()
        assert nodates["proposal"] is None and "dates" in nodates["reply"]


def test_push_skips_days_outside_the_trip_and_untitled_tiles(monkeypatch):
    monkeypatch.setattr(itinerary_draft.registry, "search", lambda q: _fake(q.category, 5))
    with TestClient(create_app()) as c:
        h = _login(c, "tile-p@t.test")
        space = _trip(c, h)
        good = c.post(f"{API}/ai/chat", json={"message": "draft the itinerary", "travel_space_id": space}, headers=h).json()["proposal"]["tiles"][0]
        outside = {**good, "title": "Too late", "day": (START + timedelta(days=30)).isoformat()}
        untitled = {**good, "title": "  "}
        r = c.post(f"{API}/travel-spaces/{space}/planner/push", json={"tiles": [good, outside, untitled]}, headers=h).json()
        assert (r["placed"], r["skipped"], len(r["item_ids"])) == (1, 2, 1) and r["change_id"]
        assert c.post(f"{API}/travel-spaces/{space}/planner/push", json={"tiles": []}, headers=h).status_code == 422


def test_add_to_itinerary_directly_and_members_can_remove(monkeypatch):
    with TestClient(create_app()) as c:
        h = _login(c, "tile-add@t.test")
        space = _trip(c, h)
        guest = _login(c, "tile-addg@t.test")
        _join(c, h, space, guest)
        r = c.post(f"{API}/travel-spaces/{space}/itinerary/items", headers=guest, json={
            "title": "Casa Rio", "tab": "food", "day": START.isoformat(),
            "listing": {"provider": "Google Places", "external_id": "p1", "name": "Casa Rio", "booking_url": "https://example.com/p1"},
        })
        assert r.status_code == 201, r.text
        item = r.json()
        assert item["kind"] == "restaurant" and item["listing"]["booking_url"] == "https://example.com/p1"
        assert c.get(f"{API}/travel-spaces/{space}/slots", headers=h).json() == []
        assert c.delete(f"{API}/itinerary/plans/{item['id']}", headers=h).status_code in (200, 204)
        assert all(i["id"] != item["id"] for i in _items(c, h, space))


def test_confirm_toggle_time_and_attach_booking():
    with TestClient(create_app()) as c:
        h = _login(c, "tile-conf@t.test")
        space = _trip(c, h)
        item = c.post(f"{API}/travel-spaces/{space}/itinerary/items", headers=h, json={
            "title": "Museu do Amanhã", "tab": "activity", "day": START.isoformat(), "time": "10:30",
            "listing": {"name": "Museu do Amanhã", "booking_url": "https://example.com/m"},
        }).json()
        assert item["status"] == "planned" and "T10:30" in item["starts_at"]
        r = c.patch(f"{API}/itinerary/plans/{item['id']}", headers=h, json={"confirmed": True, "time": "11:15"})
        assert r.status_code == 200 and r.json()["status"] == "confirmed" and "T11:15" in r.json()["starts_at"]
        assert c.patch(f"{API}/itinerary/plans/{item['id']}", headers=h, json={"confirmed": False}).json()["status"] == "planned"
        booking = c.post(f"{API}/bookings", headers=h, json={
            "travel_space_id": space, "category": "activity", "provider": "Museu",
            "starts_at": f"{START.isoformat()}T11:15:00+00:00",
        }).json()
        r = c.post(f"{API}/itinerary/plans/{item['id']}/booking", headers=h, json={"booking_id": booking["id"]})
        assert r.status_code == 200, r.text
        assert r.json()["booking_id"] == booking["id"] and r.json()["status"] == "confirmed"
        assert r.json()["listing"]["name"] == "Museu do Amanhã"
        assert c.post(f"{API}/itinerary/plans/{item['id']}/booking", headers=h, json={"booking_id": booking["id"]}).status_code == 409
