"""Live prices on a trip: suggest a provider listing, keep its price current, tell the group."""

import os
import tempfile
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import httpx  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import SlotOption  # noqa: E402
from app.services import price_watch  # noqa: E402
from app.services.providers import ListingQuery, NormalizedListing, ProviderRecord, registry  # noqa: E402

API = "/api/v1"
FUTURE = (date.today() + timedelta(days=60)).isoformat()


class FakeFlights:
    """A live provider whose answer each test sets."""

    record = ProviderRecord(id="fakeflights", name="FakeFlights", category="flight", kind="live")

    def __init__(self):
        self.price: Decimal | None = Decimal("200")
        self.calls = 0
        self.fail = False

    def search(self, query):
        return [self._listing()] if self.price is not None else []

    def lookup(self, external_id, query):
        self.calls += 1
        if self.fail:
            raise httpx.ConnectError("down")
        return self._listing() if self.price is not None else None

    def _listing(self):
        return NormalizedListing(provider="fakeflights", external_id="VIE-PRG-1", name="VIE → PRG",
                                 category="flight", price_amount=self.price, price_currency="EUR")


@pytest.fixture
def fake():
    adapter = FakeFlights()
    registry.register(adapter)
    yield adapter
    registry._live[:] = [a for a in registry._live if a.record.id != "fakeflights"]


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _join(client, owner, space, guest, role=None):
    inv = client.post(f"{API}/travel-spaces/{space}/invites", json={"invitee_name": "Guest"}, headers=owner).json()
    assert client.post(f"{API}/invites/{inv['token']}/accept", headers=guest).status_code == 200
    if role:
        members = client.get(f"{API}/travel-spaces/{space}/members", headers=owner).json()
        mid = next(m["user_id"] for m in members if not m["is_you"])
        r = client.patch(f"{API}/travel-spaces/{space}/members/{mid}", json={"role": role}, headers=owner)
        assert r.status_code == 200, r.text


def _suggest(client, h, space, **extra):
    body = {"kind": "transport", "title": "VIE → PRG", "provider": "FakeFlights", "estimated_cost": "200",
            "currency": "EUR", "provider_id": "fakeflights", "external_id": "VIE-PRG-1",
            "listing_query": {"category": "flight", "origin": "VIE", "destination": "PRG", "start_date": FUTURE,
                              "preferences": {"currency": "EUR", "secret": "dropped"}},
            "details": {"airline": "OS", "stops": 0, "nested": {"x": 1}}, **extra}
    r = client.post(f"{API}/travel-spaces/{space}/suggest", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def _kinds(client, h):
    return [n["kind"] for n in client.get(f"{API}/notifications", headers=h).json()]


def _age(option_id, minutes):
    """Pretend the option was last checked `minutes` ago."""
    import uuid as _uuid

    with Session(get_engine()) as s:
        row = s.get(SlotOption, _uuid.UUID(option_id))
        row.price_checked_at = datetime.now(UTC) - timedelta(minutes=minutes)
        s.commit()


def _checked_minutes_ago(option_id):
    import uuid as _uuid

    with Session(get_engine()) as s:
        at = s.get(SlotOption, _uuid.UUID(option_id)).price_checked_at
    at = at if at.tzinfo else at.replace(tzinfo=UTC)
    return (datetime.now(UTC) - at).total_seconds() / 60


def test_query_round_trip_keeps_only_safe_preferences():
    q = ListingQuery(category="stay", query="Rome", country="IT", start_date=date(2027, 5, 1), guests=3,
                     preferences={"currency": "EUR", "nationality": "IN", "interests": ["food"]})
    data = price_watch.query_to_json(q)
    assert data["preferences"] == {"currency": "EUR", "nationality": "IN"}
    back = price_watch.query_from_json(data)
    assert back.start_date == date(2027, 5, 1) and back.guests == 3 and back.country == "IT"


def test_suggested_listing_is_watched_and_group_is_told(fake):
    with TestClient(create_app()) as c:
        owner, guest = _login(c, "pw-o@t.test"), _login(c, "pw-g@t.test")
        space = c.post(f"{API}/travel-spaces", json={"title": "Prague", "kind": "holiday"}, headers=owner).json()["id"]
        _join(c, owner, space, guest)
        slot = _suggest(c, owner, space)
        opt = slot["options"][0]
        assert opt["live_price"] is True and opt["availability"] == "available" and opt["price_checked_at"]
        assert opt["details"] == {"airline": "OS", "stops": 0}  # nested values are dropped
        assert "slot_new" in _kinds(c, guest)  # a new decision was opened for the group

        # Price moves: the scheduled run records it and tells everyone.
        fake.price = Decimal("150")
        _age(opt["id"], 120)
        with Session(get_engine()) as s:
            stats = price_watch.run(s)
        assert stats.changed >= 1
        after = c.get(f"{API}/travel-spaces/{space}/slots", headers=guest).json()[0]["options"][0]
        assert Decimal(after["estimated_cost"]) == Decimal("150") and Decimal(after["price_previous"]) == Decimal("200")
        notes = c.get(f"{API}/notifications", headers=guest).json()
        note = next(n for n in notes if n["kind"] == "price_changed")
        assert "dropped" in note["body"] and "EUR 200.00" in note["body"]

        # Checked again within the window: skipped.
        before = _checked_minutes_ago(opt["id"])
        with Session(get_engine()) as s:
            price_watch.run(s)
        assert _checked_minutes_ago(opt["id"]) >= before  # not checked again

        # A tiny move is recorded but not announced.
        fake.price = Decimal("150.50")
        _age(opt["id"], 120)
        with Session(get_engine()) as s:
            price_watch.run(s)
        assert _kinds(c, guest).count("price_changed") == 1

        # The listing goes away: marked unavailable, told once.
        fake.price = None
        for _ in range(2):
            _age(opt["id"], 120)
            with Session(get_engine()) as s:
                price_watch.run(s)
        after = c.get(f"{API}/travel-spaces/{space}/slots", headers=guest).json()[0]["options"][0]
        assert after["availability"] == "unavailable"
        assert _kinds(c, guest).count("option_unavailable") == 1


def test_only_the_chosen_option_is_watched_and_failures_are_isolated(fake):
    with TestClient(create_app()) as c:
        owner = _login(c, "pw-dec@t.test")
        space = c.post(f"{API}/travel-spaces", json={"title": "Brno", "kind": "holiday"}, headers=owner).json()["id"]
        slot = _suggest(c, owner, space)
        # Every Discover suggestion is its own decision; a second option is added to it directly.
        body = {"title": "Other flight", "provider": "FakeFlights", "estimated_cost": "200", "currency": "EUR",
                "provider_id": "fakeflights", "external_id": "VIE-PRG-2",
                "listing_query": {"category": "flight", "origin": "VIE", "destination": "PRG", "start_date": FUTURE}}
        r = c.post(f"{API}/slots/{slot['id']}/options", json=body, headers=owner)
        assert r.status_code == 201, r.text
        slot = r.json()
        chosen, other = slot["options"]
        c.post(f"{API}/slots/{slot['id']}/close", json={"option_id": chosen["id"]}, headers=owner)
        _age(chosen["id"], 120)
        _age(other["id"], 120)
        with Session(get_engine()) as s:
            price_watch.run(s)
        assert _checked_minutes_ago(chosen["id"]) < 1 and _checked_minutes_ago(other["id"]) >= 119

        fake.fail = True
        _age(chosen["id"], 120)
        with Session(get_engine()) as s:
            stats = price_watch.run(s)
        assert stats.failed >= 1 and _checked_minutes_ago(chosen["id"]) >= 119


def test_past_dates_and_hand_added_options_are_not_watched(fake):
    with TestClient(create_app()) as c:
        owner = _login(c, "pw-past@t.test")
        space = c.post(f"{API}/travel-spaces", json={"title": "Graz", "kind": "holiday"}, headers=owner).json()["id"]
        past = {"category": "flight", "origin": "VIE", "destination": "PRG", "start_date": "2020-01-01"}
        slot = _suggest(c, owner, space, listing_query=past)
        past_id = slot["options"][0]["id"]
        _age(past_id, 120)
        c.post(f"{API}/slots/{slot['id']}/options", json={"title": "By hand"}, headers=owner)
        with Session(get_engine()) as s:
            price_watch.run(s)
        assert _checked_minutes_ago(past_id) >= 119  # untouched: its dates have passed
        hand = next(o for o in c.get(f"{API}/travel-spaces/{space}/slots", headers=owner).json()[0]["options"] if o["title"] == "By hand")
        assert hand["live_price"] is False
        r = c.post(f"{API}/slot-options/{hand['id']}/refresh-price", headers=owner)
        assert r.status_code == 409


def test_refresh_price_endpoint(fake, monkeypatch):
    with TestClient(create_app()) as c:
        owner, guest, stranger = (_login(c, f"pw-r{n}@t.test") for n in ("o", "g", "s"))
        space = c.post(f"{API}/travel-spaces", json={"title": "Linz", "kind": "holiday"}, headers=owner).json()["id"]
        _join(c, owner, space, guest)
        opt = _suggest(c, owner, space)["options"][0]
        url = f"{API}/slot-options/{opt['id']}/refresh-price"

        assert c.post(url, headers=stranger).status_code in (403, 404)
        # Just checked: the stored result comes back without calling the provider.
        calls = fake.calls
        assert c.post(url, headers=guest).status_code == 200 and fake.calls == calls

        fake.price = Decimal("260")
        _age(opt["id"], 10)
        r = c.post(url, headers=guest)  # a viewer may refresh
        assert r.status_code == 200, r.text
        assert Decimal(r.json()["options"][0]["estimated_cost"]) == Decimal("260")
        assert "price_changed" in _kinds(c, owner)

        fake.fail = True
        _age(opt["id"], 10)
        assert c.post(url, headers=owner).status_code == 502

        registry._live[:] = [a for a in registry._live if a.record.id != "fakeflights"]
        _age(opt["id"], 10)
        assert c.post(url, headers=owner).status_code == 503


def test_bad_listing_query_is_rejected(fake):
    with TestClient(create_app()) as c:
        owner = _login(c, "pw-bad@t.test")
        space = c.post(f"{API}/travel-spaces", json={"title": "Wels", "kind": "holiday"}, headers=owner).json()["id"]
        r = c.post(f"{API}/travel-spaces/{space}/suggest", headers=owner, json={
            "kind": "transport", "title": "x", "provider_id": "fakeflights", "external_id": "1",
            "listing_query": {"start_date": "not-a-date"}})
        assert r.status_code == 422


def test_reopen_and_book_tell_the_group():
    with TestClient(create_app()) as c:
        owner, guest = _login(c, "pw-rb-o@t.test"), _login(c, "pw-rb-g@t.test")
        space = c.post(f"{API}/travel-spaces", json={"title": "Bled", "kind": "holiday"}, headers=owner).json()["id"]
        _join(c, owner, space, guest)
        slot = c.post(f"{API}/travel-spaces/{space}/slots", json={"title": "Stay", "kind": "stay"}, headers=owner).json()
        opt = c.post(f"{API}/slots/{slot['id']}/options", json={"title": "Hotel"}, headers=owner).json()["options"][0]
        c.post(f"{API}/slots/{slot['id']}/close", json={"option_id": opt["id"]}, headers=owner)
        c.post(f"{API}/slots/{slot['id']}/reopen", headers=owner)
        assert "slot_reopened" in _kinds(c, guest)
        c.post(f"{API}/slots/{slot['id']}/close", json={"option_id": opt["id"]}, headers=owner)
        b = c.post(f"{API}/bookings", json={"provider": "Hotel", "category": "accommodation", "travel_space_id": space}, headers=owner)
        c.post(f"{API}/slots/{slot['id']}/book", json={"booking_id": b.json()["id"]}, headers=owner)
        assert "slot_booked" in _kinds(c, guest)


def test_vote_deadline_reminder_goes_once_to_those_who_have_not_voted():
    from app.services.slots import vote_deadline_reminders

    today = date.today()
    with TestClient(create_app()) as c:
        owner, guest = _login(c, "pw-dl-o@t.test"), _login(c, "pw-dl-g@t.test")
        space = c.post(f"{API}/travel-spaces", json={"title": "Hvar", "kind": "holiday"}, headers=owner).json()["id"]
        _join(c, owner, space, guest, role="contributor")
        slot = c.post(
            f"{API}/travel-spaces/{space}/slots",
            json={"title": "Boat day", "kind": "activity", "deadline": (today + timedelta(days=1)).isoformat()},
            headers=owner,
        ).json()
        opt = c.post(f"{API}/slots/{slot['id']}/options", json={"title": "Island hop"}, headers=owner).json()["options"][0]
        c.post(f"{API}/slots/{slot['id']}/vote", json={"option_id": opt["id"]}, headers=owner)
        with Session(get_engine()) as s:
            assert vote_deadline_reminders(s, today) == 1
            assert vote_deadline_reminders(s, today) == 0
        assert _kinds(c, guest).count("deadline") == 1
        assert "deadline" not in _kinds(c, owner)


def test_inventory_reports_errors_searched_and_query(monkeypatch):
    class Broken:
        record = ProviderRecord(id="broken", name="Broken", category="activity", kind="live")

        def search(self, query):
            raise httpx.ConnectError("down")

    monkeypatch.setattr(get_settings(), "viator_api_key", None, raising=False)
    monkeypatch.setattr(get_settings(), "google_places_api_key", None, raising=False)
    registry.register(Broken())
    try:
        with TestClient(create_app()) as c:
            h = _login(c, "inv-err@t.test")
            r = c.get(f"{API}/inventory/search", params={"q": "Rome", "category": "activity", "currency": "eur"}, headers=h)
            assert r.status_code == 200, r.text
            out = r.json()
            assert out["errors"].get("broken") == "ConnectError" and "broken" in out["searched"]
            assert out["query"]["destination"] == "Rome" and out["query"]["preferences"] == {"currency": "EUR"}
    finally:
        registry._live[:] = [a for a in registry._live if a.record.id != "broken"]


def test_aviasales_and_liteapi_normalize(monkeypatch):
    from app.services import aviasales, liteapi

    row = {"origin_airport": "VIE", "destination_airport": "PRG", "price": 89, "airline": "OS", "flight_number": "701",
           "departure_at": "2027-05-01T08:00:00+02:00", "transfers": 0, "link": "/search/VIE0105PRG1"}
    monkeypatch.setattr(get_settings(), "travelpayouts_marker", "m1", raising=False)
    item = aviasales.normalize(row, "eur")
    assert item.price_amount == Decimal("89") and item.price_currency == "EUR" and item.stops == 0
    assert item.booking_url.endswith("marker=m1") and item.price_label
    assert aviasales.normalize({"origin": "VIE"}, "eur") is None
    assert aviasales.iata("VIE") == "VIE"  # codes pass through without a network call

    calls = []

    def fake_post(url, json, headers, timeout):
        calls.append((url, json))
        return httpx.Response(200, json={"data": [], "hotels": []}, request=httpx.Request("POST", url))

    def fake_get(*args, **kwargs):
        raise AssertionError("the paid place lookup must never be called")

    monkeypatch.setattr(liteapi.httpx, "post", fake_post)
    monkeypatch.setattr(liteapi.httpx, "get", fake_get)
    monkeypatch.setattr(get_settings(), "liteapi_api_key", None, raising=False)
    q = ListingQuery(category="stay", query="Rome", destination="Rome", country="IT",
                     start_date=date(2027, 5, 1), end_date=date(2027, 5, 3), preferences={"nationality": "in"})
    adapter = registry.live_adapter("liteapi")
    assert adapter is not None
    assert not registry.enabled(adapter.record)  # off without a key
    monkeypatch.setattr(get_settings(), "liteapi_api_key", "k", raising=False)
    assert adapter.search(q) == []
    assert calls and all(url.endswith("/hotels/rates") for url, _ in calls)
    # the city name in the trip's country first, then the city's own area when that finds nothing
    assert calls[0][1]["cityName"] == "Rome" and calls[0][1]["countryCode"] == "IT"
    assert calls[0][1]["guestNationality"] == "IN"
    assert abs(calls[1][1]["latitude"] - 41.8) < 0.3 and calls[1][1]["radius"] == 25_000
    calls.clear()
    assert adapter.search(ListingQuery(category="stay", query="Nowhere", destination="Nowhere",
                                       start_date=date(2027, 5, 1), end_date=date(2027, 5, 3))) == []
    assert not calls  # no place and no country: nothing to search


def test_aviasales_asks_for_months(monkeypatch):
    from app.services import aviasales

    seen = {}

    def fake_get(url, params, timeout):
        seen.update(params)
        return httpx.Response(200, json={"data": []}, request=httpx.Request("GET", url))

    monkeypatch.setattr(aviasales.httpx, "get", fake_get)
    adapter = registry.live_adapter("aviasales_live")
    adapter.search(ListingQuery(category="flight", query="LIS", destination="LIS", origin="BLR",
                                start_date=date(2027, 1, 4), end_date=date(2027, 1, 6)))
    assert seen["departure_at"] == "2027-01" and seen["return_at"] == "2027-01" and seen["one_way"] == "false"


def test_activities_include_google_places(monkeypatch):
    from app.services import google_places

    sent = []

    def fake_post(url, json, timeout, headers):
        sent.append(json["textQuery"])
        place = {"id": "p1", "displayName": {"text": "Belem Tower"}, "googleMapsUri": "https://maps.google.com/?cid=1"}
        return httpx.Response(200, json={"places": [place]}, request=httpx.Request("POST", url))

    monkeypatch.setattr(google_places.httpx, "post", fake_post)
    monkeypatch.setattr(get_settings(), "google_places_api_key", "k", raising=False)
    monkeypatch.setattr(get_settings(), "google_places_enabled", True, raising=False)
    q = ListingQuery(category="activity", query="Lisbon", destination="Lisbon")
    assert "google_places" in [a.record.id for a in registry._active(registry._live, q)]
    adapter = registry.live_adapter("google_places")
    assert adapter.search(q)[0].name == "Belem Tower"
    assert sent[-1] == "things to do in Lisbon"
    adapter.search(ListingQuery(category="place", query="restaurants", destination="Lisbon"))
    assert sent[-1] == "restaurants in Lisbon"
    stays = ListingQuery(category="stay", query="Lisbon", destination="Lisbon")
    assert "google_places" not in [a.record.id for a in registry._active(registry._live, stays)]
