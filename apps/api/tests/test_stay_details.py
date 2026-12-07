"""Stay detail (B4): rooms with photos and offers, reviews, other sites' prices under a cap, booking links."""

import os
import tempfile
from datetime import date

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import httpx  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.usage import ProviderUsage  # noqa: E402
from app.services import stay_details  # noqa: E402

HOTEL = {
    "id": "lp1", "name": "Casa Azul", "city": "Lisbon", "address": "Rua 1", "starRating": 4, "rating": 8.6, "reviewCount": 120,
    "hotelDescription": "<p>Bright rooms.</p><p>Near the river &amp; tram.</p>",
    "hotelImages": [{"url": "https://img/2.jpg", "order": 2}, {"url": "https://img/1.jpg", "urlHd": "https://img/1hd.jpg", "defaultImage": True}],
    "hotelFacilities": ["Free WiFi", "Bar"],
    "checkinCheckoutTimes": {"checkin_start": "15:00", "checkin_end": "23:00", "checkout": "11:00"},
    "sentiment_analysis": {"pros": ["Location"], "cons": ["Small lift"], "categories": [{"name": "Cleanliness", "rating": 9.1}]},
    "location": {"latitude": 38.7, "longitude": -9.1},
    "rooms": [
        {"id": 11, "roomName": "Double Room", "roomSizeSquare": 18, "roomSizeUnit": "m2", "maxOccupancy": 2,
         "bedTypes": [{"quantity": 1, "bedType": "Double bed"}], "roomAmenities": [{"name": "Air conditioning", "sort": 1}],
         "photos": [{"url": "https://img/r1.jpg", "hd_url": "https://img/r1hd.jpg", "mainPhoto": True}]},
        {"id": 12, "roomName": "Suite", "photos": []},
    ],
}


def rate(name, amount, tag, room_id=None):
    return {"offerRetailRate": {"amount": amount, "currency": "EUR"}, "rates": [{
        "name": name, "boardName": "Room only", "mappedRoomId": room_id, "maxOccupancy": 2,
        "retailRate": {"total": [{"amount": amount, "currency": "EUR"}], "taxesAndFees": [{"included": False, "amount": 4, "currency": "EUR"}]},
        "cancellationPolicies": {"refundableTag": tag, "cancelPolicyInfos": [{"cancelTime": "2027-01-08 12:00:00"}]},
    }]}


def _liteapi(calls, prices_status=200):
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        assert request.headers["X-API-Key"] == "test-key"
        path = request.url.path
        if path.endswith("/data/hotel"):
            return httpx.Response(200, json={"data": HOTEL})
        if path.endswith("/data/reviews"):
            return httpx.Response(200, json={"total": 120, "data": [{"averageScore": 9, "name": "Ana", "country": "pt", "type": "couple", "date": "2026-10-01 10:00:00", "headline": "Lovely", "pros": "Staff", "cons": ""}]})
        if path.endswith("/hotels/rates"):
            return httpx.Response(200, json={"data": [{"hotelId": "lp1", "roomTypes": [
                rate("Double Room Flexible", 240, "RFN", 11), rate("Double Room Saver", 200, "NRFN", 11), rate("Family Room", 300, "RFN"),
            ]}]})
        if path.endswith("/prices/public"):
            if prices_status != 200:
                return httpx.Response(prices_status, json={"status": "not_found"})
            return httpx.Response(200, json={"data": {"currency": "USD", "fetchedAt": "2026-12-01T00:00:00Z", "offers": [
                {"provider": "booking", "stayTotalWithFees": 260}, {"provider": "booking", "stayTotalWithFees": 250}, {"provider": "expedia", "amount": 270},
            ]}})
        return httpx.Response(404)

    return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.fixture
def db(monkeypatch):
    with TestClient(create_app()):
        pass
    monkeypatch.setattr(get_settings(), "liteapi_api_key", "test-key")
    monkeypatch.setattr(get_settings(), "liteapi_booking_domain", None)
    stay_details._hotel_cache.clear()
    stay_details._prices_cache.clear()
    with Session(get_engine()) as session:
        session.query(ProviderUsage).delete()
        session.commit()
        yield session


def test_rooms_reviews_prices_and_links(db):
    calls: list[str] = []
    out = stay_details.details(db, "lp1", date(2027, 1, 10), date(2027, 1, 13), 2, 1, "EUR", "PT", _liteapi(calls))
    assert out["description"] == "Bright rooms.\nNear the river & tram."
    assert out["photos"][0] == "https://img/1hd.jpg"
    assert out["check_in"] == "15:00 to 23:00" and out["check_out"] == "11:00"
    assert out["nights"] == 3
    double, family = out["rooms"]
    assert double["name"] == "Double Room" and double["size"] == "18 m²" and double["beds"] == "1 double bed"
    assert double["photos"] == ["https://img/r1hd.jpg"]
    assert [o["amount"] for o in double["offers"]] == ["200", "240"]
    assert double["offers"][1]["refundable"] is True and double["offers"][1]["cancel_by"] == "2027-01-08 12:00"
    assert double["offers"][0]["cancel_by"] is None and double["offers"][0]["pay_at_hotel"] == "4"
    assert family["name"] == "Family Room" and family["photos"] == []
    assert out["cheapest"]["amount"] == "200"
    assert out["reviews"]["items"][0]["country"] == "PT" and out["reviews"]["items"][0]["cons"] is None
    assert out["highlights"]["pros"] == ["Location"]
    assert [(o["provider"], o["amount"]) for o in out["prices_elsewhere"]["offers"]] == [("Booking.com", "250"), ("Expedia", "270")]
    names = [b["provider"] for b in out["book"]]
    assert names[:2] == ["Booking.com", "Expedia"] and "Vyago" not in names
    assert "checkin=2027-01-10" in out["book"][0]["url"] and "Casa+Azul" in out["book"][0]["url"]
    assert "LiteAPI" not in str(out) and "liteapi" not in str(out).lower().replace("lp1", "")


def test_public_prices_stop_at_cap_and_are_cached(db, monkeypatch):
    monkeypatch.setattr(get_settings(), "liteapi_public_prices_monthly_cap", 1)
    calls: list[str] = []
    client = _liteapi(calls)
    stay_details.details(db, "lp1", date(2027, 1, 10), date(2027, 1, 13), 2, 1, "EUR", "PT", client)
    stay_details.details(db, "lp1", date(2027, 1, 10), date(2027, 1, 13), 2, 1, "EUR", "PT", client)  # cached
    assert sum(p.endswith("/prices/public") for p in calls) == 1
    out = stay_details.details(db, "lp1", date(2027, 2, 10), date(2027, 2, 13), 2, 1, "EUR", "PT", client)
    assert out["prices_elsewhere"] == {"offers": [], "limited": "cap"}
    assert sum(p.endswith("/prices/public") for p in calls) == 1
    assert sum(p.endswith("/data/hotel") for p in calls) == 1  # hotel data cached for a day


def test_without_dates_shows_rooms_but_no_prices(db):
    calls: list[str] = []
    out = stay_details.details(db, "lp1", None, None, 2, 1, "EUR", "PT", _liteapi(calls))
    assert [r["name"] for r in out["rooms"]] == ["Double Room", "Suite"]
    assert out["prices_elsewhere"]["limited"] == "no_dates" and out["cheapest"] is None
    assert not any(p.endswith(("/hotels/rates", "/prices/public")) for p in calls)


def test_white_label_link_comes_first(db, monkeypatch):
    monkeypatch.setattr(get_settings(), "liteapi_booking_domain", "book.example.com")
    out = stay_details.details(db, "lp1", date(2027, 1, 10), date(2027, 1, 13), 2, 1, "EUR", "PT", _liteapi([], prices_status=404))
    assert out["book"][0]["provider"] == "Vyago" and out["book"][0]["url"].startswith("https://book.example.com/hotels/lp1?")
    assert out["prices_elsewhere"]["limited"] == "not_found"


def test_endpoint_needs_the_key(db, monkeypatch):
    monkeypatch.setattr(get_settings(), "liteapi_api_key", None)
    with TestClient(create_app()) as api:
        token = api.post("/api/v1/auth/dev-login", json={"email": "stay@example.com", "display_name": "S"}).json()["access_token"]
        r = api.get("/api/v1/stays/lp1", headers={"Authorization": f"Bearer {token}"})
        assert r.status_code == 503
