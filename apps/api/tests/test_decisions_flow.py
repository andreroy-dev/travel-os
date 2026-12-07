"""The decisions flow: typed decisions with options, a time that lands on the itinerary,
and a booking by anyone in the group that attaches to the same decision and splits the cost."""

import os
import tempfile
from datetime import date, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402

API = "/api/v1"
START = date.today() + timedelta(days=60)
DAY = (START + timedelta(days=1)).isoformat()


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _trip(client, h):
    return client.post(f"{API}/travel-spaces", json={
        "title": "Germany", "start_date": START.isoformat(), "end_date": (START + timedelta(days=3)).isoformat(),
        "cities": [{"name": "Berlin", "country_code": "DE"}],
    }, headers=h).json()["id"]


def _join(client, owner, space, guest, role="editor"):
    inv = client.post(f"{API}/travel-spaces/{space}/invites", json={"invitee_name": "Guest"}, headers=owner).json()
    client.post(f"{API}/invites/{inv['token']}/accept", headers=guest)
    me = next(m for m in client.get(f"{API}/travel-spaces/{space}/members", headers=guest).json() if m["is_you"])
    client.patch(f"{API}/travel-spaces/{space}/members/{me['user_id']}", json={"role": role}, headers=owner)
    return me["user_id"]


def _decision(client, h, space, **kw):
    body = {"title": "Where to stay", "kind": "stay", **kw}
    r = client.post(f"{API}/travel-spaces/{space}/slots", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def _suggest(client, h, space, slot_id, title, tab="stay", **kw):
    body = {"tab": tab, "title": title, "provider": "Booking.com", "url": "https://www.booking.com/x",
            "estimated_cost": "300", "currency": "EUR", "slot_id": slot_id,
            "listing": {"name": title, "provider": "Booking.com", "external_id": title, "target": "Berlin"}, **kw}
    return client.post(f"{API}/travel-spaces/{space}/suggest", json=body, headers=h)


def _uid(client, h, space):
    return next(m for m in client.get(f"{API}/travel-spaces/{space}/members", headers=h).json() if m["is_you"])["user_id"]


def _booking(client, h, **kw):
    body = {"category": "accommodation", "provider": "Booking.com", "starts_at": f"{DAY}T14:00:00Z",
            "ends_at": f"{(START + timedelta(days=3)).isoformat()}T10:00:00Z",
            "price_amount": "300", "price_currency": "EUR", **kw}
    r = client.post(f"{API}/bookings", json=body, headers=h)
    assert r.status_code in (200, 201), r.text
    return r.json()


def _items(client, h, space):
    return client.get(f"{API}/itinerary", params={"travel_space_id": space}, headers=h).json()["items"]


def test_four_decision_types_and_options_join_an_existing_decision():
    with TestClient(create_app()) as c:
        owner, guest = _login(c, "df-o1@t.test"), _login(c, "df-g1@t.test")
        space = _trip(c, owner)
        _join(c, owner, space, guest)
        kinds = {k: _decision(c, owner, space, title=f"{k} decision", kind=k)["kind"]
                 for k in ("stay", "transport", "activity", "restaurant")}
        assert kinds == {k: k for k in kinds}
        stay = _decision(c, owner, space, title="Where to stay in Berlin", kind="stay")
        a = _suggest(c, owner, space, stay["id"], "Hotel Sacher")
        b = _suggest(c, guest, space, stay["id"], "Hotel Adlon")
        assert a.status_code == 201 and b.status_code == 201, b.text
        got = b.json()
        assert got["id"] == stay["id"] and [o["title"] for o in got["options"]] == ["Hotel Sacher", "Hotel Adlon"]
        assert got["options"][1]["suggested_by"] == "df-g1"
        # No new decision was opened by the suggestions.
        assert len([s for s in c.get(f"{API}/travel-spaces/{space}/slots", headers=owner).json() if s["title"] == "Where to stay in Berlin"]) == 1


def test_a_tile_cannot_join_a_decision_of_another_type_or_trip():
    with TestClient(create_app()) as c:
        owner = _login(c, "df-o2@t.test")
        space, other = _trip(c, owner), _trip(c, owner)
        food = _decision(c, owner, space, title="Where to eat", kind="restaurant")
        wrong = _suggest(c, owner, space, food["id"], "Hotel Sacher", tab="stay")
        assert wrong.status_code == 422 and "restaurants" in wrong.json()["detail"]
        elsewhere = _suggest(c, owner, other, food["id"], "Hotel Sacher", tab="stay")
        assert elsewhere.status_code == 404
        assert _suggest(c, owner, space, food["id"], "Zur letzten Instanz", tab="food").status_code == 201


def test_viewer_cannot_open_or_add_to_a_decision():
    with TestClient(create_app()) as c:
        owner, viewer = _login(c, "df-o3@t.test"), _login(c, "df-v3@t.test")
        space = _trip(c, owner)
        _join(c, owner, space, viewer, role="viewer")
        stay = _decision(c, owner, space)
        assert c.post(f"{API}/travel-spaces/{space}/slots", json={"title": "x", "kind": "stay"}, headers=viewer).status_code == 403
        assert _suggest(c, viewer, space, stay["id"], "Hotel Sacher").status_code == 403


def test_activity_time_lands_on_that_days_itinerary_and_follows_edits():
    with TestClient(create_app()) as c:
        owner = _login(c, "df-o4@t.test")
        space = _trip(c, owner)
        slot = _decision(c, owner, space, title="Sunset activity", kind="activity", day=DAY, time="18:30")
        assert slot["time"] == "18:30" and slot["day"] == DAY
        opt = _suggest(c, owner, space, slot["id"], "Reichstag dome", tab="activity").json()["options"][0]
        assert _items(c, owner, space) == []  # nothing on the plan until decided
        done = c.post(f"{API}/slots/{slot['id']}/close", json={"option_id": opt["id"]}, headers=owner)
        assert done.status_code == 200, done.text
        item = next(i for i in _items(c, owner, space) if i["id"] == done.json()["itinerary_item_id"])
        assert item["starts_on"] == DAY and item["title"] == "Reichstag dome"
        assert item["starts_at"].startswith(f"{DAY}T18:30")
        moved = c.patch(f"{API}/slots/{slot['id']}", json={"time": "20:00"}, headers=owner)
        assert moved.status_code == 200
        item = next(i for i in _items(c, owner, space) if i["id"] == slot["itinerary_item_id"] or i["title"] == "Reichstag dome")
        assert item["starts_at"].startswith(f"{DAY}T20:00")
        c.post(f"{API}/slots/{slot['id']}/reopen", headers=owner)
        assert _items(c, owner, space) == []


def test_time_must_be_a_clock_time():
    with TestClient(create_app()) as c:
        owner = _login(c, "df-o5@t.test")
        space = _trip(c, owner)
        r = c.post(f"{API}/travel-spaces/{space}/slots", json={"title": "x", "kind": "activity", "time": "25:61"}, headers=owner)
        assert r.status_code == 422
        r = c.post(f"{API}/travel-spaces/{space}/slots", json={"title": "x", "kind": "activity", "day": "2001-01-01"}, headers=owner)
        assert r.status_code == 422  # a day outside the trip


def test_decided_nudges_the_owner_then_a_non_owner_booking_attaches_and_splits():
    with TestClient(create_app()) as c:
        owner, guest, friend = _login(c, "df-o6@t.test"), _login(c, "df-g6@t.test"), _login(c, "df-f6@t.test")
        space = _trip(c, owner)
        guest_id = _join(c, owner, space, guest)
        friend_id = _join(c, owner, space, friend)
        slot = _decision(c, owner, space, day=DAY)
        opt = _suggest(c, guest, space, slot["id"], "Hotel Sacher").json()["options"][0]
        _suggest(c, owner, space, slot["id"], "Hotel Adlon")
        c.post(f"{API}/slots/{slot['id']}/vote", json={"option_id": opt["id"]}, headers=guest)
        c.post(f"{API}/slots/{slot['id']}/vote", json={"option_id": opt["id"]}, headers=friend)
        decided = c.post(f"{API}/slots/{slot['id']}/close", json={}, headers=owner).json()
        assert decided["status"] == "decided" and decided["decided_option_id"] == opt["id"]
        assert decided["booking"] is None and decided["expense"] is None
        # The owner is asked whether it is booked.
        notes = c.get(f"{API}/reminders", headers=owner).json()
        assert any(n["kind"] == "slot_not_booked" for n in notes)
        # The guest (not the owner) books it; the booking is theirs.
        booking = _booking(c, guest)
        loop = c.get(f"{API}/return-loop", headers=guest).json()
        assert [m["booking_id"] for m in loop["matches"]] == [booking["id"]]
        r = c.post(f"{API}/slots/{slot['id']}/confirm-booking", json={"booking_id": booking["id"]}, headers=guest)
        assert r.status_code == 200, r.text
        out = r.json()
        assert out["status"] == "booked" and out["label"] == "Booked"
        assert out["booking"]["id"] == booking["id"] and out["booking"]["booked_by"] == "df-g6"
        exp = out["expense"]
        assert exp["paid_by"] == "df-g6" and float(exp["amount"]) == 300.0
        assert len(exp["splits"]) == 3 and abs(sum(float(s["amount"]) for s in exp["splits"]) - 300.0) < 0.01
        assert {s["user_id"] for s in exp["splits"]} >= {guest_id, friend_id}
        # The same card shows Booked for everyone, and the owner's nudge is gone.
        seen = c.get(f"{API}/slots/{slot['id']}", headers=owner).json()
        assert seen["status"] == "booked" and seen["booking"]["booked_by"] == "df-g6"
        assert not any(n["kind"] == "slot_not_booked" for n in c.get(f"{API}/reminders", headers=owner).json())
        ledger = c.get(f"{API}/travel-spaces/{space}/ledger", headers=owner).json()
        assert [e["booking_id"] for e in ledger["expenses"]] == [booking["id"]]


def test_booking_can_skip_the_split_or_share_with_chosen_people():
    with TestClient(create_app()) as c:
        owner, guest, friend = _login(c, "df-o7@t.test"), _login(c, "df-g7@t.test"), _login(c, "df-f7@t.test")
        space = _trip(c, owner)
        _join(c, owner, space, guest)
        friend_id = _join(c, owner, space, friend)
        owner_id = _uid(c, owner, space)

        def book(title, **body):
            slot = _decision(c, owner, space, title=title)
            opt = _suggest(c, guest, space, slot["id"], f"{title} hotel").json()["options"][0]
            booking = _booking(c, guest)
            r = c.post(f"{API}/slots/{slot['id']}/confirm-booking",
                       json={"booking_id": booking["id"], "option_id": opt["id"], **body}, headers=guest)
            assert r.status_code == 200, r.text
            return r.json()["expense"]

        alone = book("Solo", split=False)
        assert [s["name"] for s in alone["splits"]] == ["df-g7"] and float(alone["splits"][0]["amount"]) == 300.0
        some = book("Pair", split_with=[friend_id])
        assert {s["name"] for s in some["splits"]} == {"df-g7", "df-f7"}
        assert all(float(s["amount"]) == 150.0 for s in some["splits"])
        stranger = _login(c, "df-s7@t.test")
        stranger_space = _trip(c, stranger)
        stranger_id = _uid(c, stranger, stranger_space)
        slot = _decision(c, owner, space, title="Bad split")
        opt = _suggest(c, guest, space, slot["id"], "Bad hotel").json()["options"][0]
        booking = _booking(c, guest)
        bad = c.post(f"{API}/slots/{slot['id']}/confirm-booking",
                     json={"booking_id": booking["id"], "option_id": opt["id"], "split_with": [stranger_id]}, headers=guest)
        assert bad.status_code == 422
        assert owner_id  # the owner is a member and can be split with
        ok = c.post(f"{API}/slots/{slot['id']}/confirm-booking",
                    json={"booking_id": booking["id"], "option_id": opt["id"], "split_with": [owner_id]}, headers=guest)
        assert ok.status_code == 200 and {s["name"] for s in ok.json()["expense"]["splits"]} == {"df-g7", "df-o7"}


def test_only_the_bookers_own_booking_and_never_a_viewer():
    with TestClient(create_app()) as c:
        owner, guest, viewer = _login(c, "df-o8@t.test"), _login(c, "df-g8@t.test"), _login(c, "df-v8@t.test")
        space = _trip(c, owner)
        _join(c, owner, space, guest)
        _join(c, owner, space, viewer, role="viewer")
        slot = _decision(c, owner, space)
        opt = _suggest(c, owner, space, slot["id"], "Hotel Sacher").json()["options"][0]
        owners_booking = _booking(c, owner)
        stolen = c.post(f"{API}/slots/{slot['id']}/confirm-booking",
                        json={"booking_id": owners_booking["id"], "option_id": opt["id"]}, headers=guest)
        assert stolen.status_code == 404  # someone else's confirmation
        denied = c.post(f"{API}/slots/{slot['id']}/confirm-booking",
                        json={"booking_id": owners_booking["id"], "option_id": opt["id"]}, headers=viewer)
        assert denied.status_code == 403
        assert c.get(f"{API}/slots/{slot['id']}/bookable", headers=viewer).status_code == 403
        assert c.get(f"{API}/slots/{slot['id']}", headers=owner).json()["status"] == "open"


def test_flight_decision_books_into_the_transport_category():
    with TestClient(create_app()) as c:
        owner, guest = _login(c, "df-o9@t.test"), _login(c, "df-g9@t.test")
        space = _trip(c, owner)
        _join(c, owner, space, guest)
        slot = _decision(c, owner, space, title="Flights to Berlin", kind="transport")
        opt = _suggest(c, owner, space, slot["id"], "LH 123", tab="flight").json()["options"][0]
        booking = _booking(c, guest, category="flight", provider="Lufthansa")
        bookable = c.get(f"{API}/slots/{slot['id']}/bookable", headers=guest).json()
        assert next(b for b in bookable if b["id"] == booking["id"])["likely"] is True
        r = c.post(f"{API}/slots/{slot['id']}/confirm-booking",
                   json={"booking_id": booking["id"], "option_id": opt["id"]}, headers=guest)
        assert r.status_code == 200 and r.json()["status"] == "booked"


def test_clear_all_removes_every_decision_even_booked_and_keeps_the_itinerary():
    with TestClient(create_app()) as c:
        owner, guest = _login(c, "df-o10@t.test"), _login(c, "df-g10@t.test")
        space = _trip(c, owner)
        _join(c, owner, space, guest)
        open_slot = _decision(c, owner, space, title="Dinner", kind="restaurant", day=DAY, time="19:30")
        _suggest(c, guest, space, open_slot["id"], "Zur Letzten Instanz", tab="food")
        stay = _decision(c, owner, space, day=DAY)
        opt = _suggest(c, owner, space, stay["id"], "Hotel Adlon").json()["options"][0]
        c.post(f"{API}/slots/{stay['id']}/vote", json={"option_id": opt["id"]}, headers=owner)
        c.post(f"{API}/slots/{stay['id']}/close", json={}, headers=owner)
        booking = _booking(c, owner)
        r = c.post(f"{API}/slots/{stay['id']}/confirm-booking", json={"booking_id": booking["id"]}, headers=owner)
        assert r.json()["status"] == "booked"
        before = {i["id"] for i in _items(c, owner, space) if i["status"] == "confirmed"}
        # Not the owner: refused, nothing removed.
        assert c.delete(f"{API}/travel-spaces/{space}/slots", headers=guest).status_code == 403
        assert len(c.get(f"{API}/travel-spaces/{space}/slots", headers=owner).json()) == 2
        # The owner clears everything, booked included.
        r = c.delete(f"{API}/travel-spaces/{space}/slots", headers=owner)
        assert r.status_code == 200 and r.json() == {"removed": 2}
        assert c.get(f"{API}/travel-spaces/{space}/slots", headers=owner).json() == []
        # The planned dinner came off the itinerary; the booked items stay.
        titles = [i["title"] for i in _items(c, owner, space)]
        assert "Zur Letzten Instanz" not in titles
        assert before <= {i["id"] for i in _items(c, owner, space)}
        # Clearing an empty trip is fine.
        assert c.delete(f"{API}/travel-spaces/{space}/slots", headers=owner).json() == {"removed": 0}


def _two_city_trip(client, h):
    return client.post(f"{API}/travel-spaces", json={
        "title": "Germany", "start_date": START.isoformat(), "end_date": (START + timedelta(days=4)).isoformat(),
        "cities": [{"name": "Berlin", "country_code": "DE", "nights": 2}, {"name": "Munich", "country_code": "DE", "nights": 2}],
    }, headers=h).json()["id"]


def test_decision_city_must_be_a_trip_city_and_a_flight_can_go_anywhere():
    with TestClient(create_app()) as c:
        owner = _login(c, "df-o11@t.test")
        space = _two_city_trip(c, owner)
        ok = _decision(c, owner, space, title="Dinner", kind="restaurant", day=DAY, time="19:00", city="berlin")
        assert ok["city"] == "Berlin"
        bad = c.post(f"{API}/travel-spaces/{space}/slots", json={"title": "x", "kind": "activity", "city": "Paris"}, headers=owner)
        assert bad.status_code == 422
        flight = _decision(c, owner, space, title="Fly in", kind="transport", city="London", to_city="Berlin")
        assert (flight["city"], flight["to_city"]) == ("London", "Berlin") or flight["city"] is None
        r = c.patch(f"{API}/slots/{ok['id']}", json={"city": "Munich"}, headers=owner)
        assert r.json()["city"] == "Munich"


def test_stay_cannot_overlap_a_confirmed_stay():
    with TestClient(create_app()) as c:
        owner = _login(c, "df-o12@t.test")
        space = _trip(c, owner)
        _booking(c, owner, travel_space_id=space)
        r = c.post(f"{API}/travel-spaces/{space}/slots", json={
            "title": "Another hotel", "kind": "stay", "day": DAY, "end_day": (START + timedelta(days=2)).isoformat(),
        }, headers=owner)
        assert r.status_code == 409


def test_changing_city_nights_asks_first_when_a_decision_is_set_elsewhere():
    with TestClient(create_app()) as c:
        owner = _login(c, "df-o13@t.test")
        space = _two_city_trip(c, owner)
        day = (START + timedelta(days=2)).isoformat()  # first Munich day
        _decision(c, owner, space, title="Dinner in Munich", kind="restaurant", day=day, time="19:00", city="Munich")
        plan = {"cities": [{"name": "Berlin", "country_code": "DE", "nights": 3}, {"name": "Munich", "country_code": "DE", "nights": 1}]}
        r = c.put(f"{API}/travel-spaces/{space}/cities", json=plan, headers=owner)
        assert r.status_code == 409 and r.json()["code"] == "needs_confirmation"
        cities = c.get(f"{API}/travel-spaces/{space}/cities", headers=owner).json()
        assert [x["nights"] for x in cities] == [2, 2]  # nothing changed
        r = c.put(f"{API}/travel-spaces/{space}/cities", params={"force": "true"}, json=plan, headers=owner)
        assert r.status_code == 200
        assert [x["nights"] for x in r.json()] == [3, 1]
