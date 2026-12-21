import json
import os
import re
import tempfile
import uuid
from datetime import UTC, datetime

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import Booking, BookingCategory, BookingSourceKind, TravelSpace  # noqa: E402
from app.services.share_cards import centroid, country_name, haversine_km, route_km  # noqa: E402

API = "/api/v1"
BANNED_KEYS = re.compile(r"hotel|property|address|street|booking|confirmation|seat|flightnumber|provider|notes", re.I)
COORD = re.compile(r"\d{1,3}\.\d{4,}")


def _login(c: TestClient, email: str) -> dict:
    r = c.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "Maya Example"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _keys(value, out: list[str]) -> list[str]:
    if isinstance(value, dict):
        for k, v in value.items():
            out.append(k)
            _keys(v, out)
    elif isinstance(value, list):
        for v in value:
            _keys(v, out)
    return out


def test_sample_route_distance_matches_the_fixture():
    stops = [
        {"lat": 38.72, "lon": -9.14}, {"lat": 41.01, "lon": 28.98}, {"lat": 35.68, "lon": 139.69},
        {"lat": 35.01, "lon": 135.77}, {"lat": 34.68, "lon": 135.80}, {"lat": 34.69, "lon": 135.50},
    ]
    assert route_km(stops) == 12610
    assert round(haversine_km((0, 0), (0, 1))) == 111


def test_country_names_and_city_centroids():
    assert country_name("jp") == "Japan" and country_name("TR") == "Türkiye" and country_name(None) == ""
    lisbon = centroid("Lisbon", "PT")
    assert lisbon is not None and abs(lisbon[0] - 38.7) < 0.5
    assert centroid("Nowhere-ville", "PT") is None


def test_trip_card_is_allowlisted_and_counts_the_route():
    with TestClient(create_app()) as c:
        h = _login(c, "share-card@t.test")
        space = c.post(
            f"{API}/travel-spaces",
            json={
                "title": "Lisbon to Tokyo",
                "start_date": "2027-04-03",
                "end_date": "2027-04-16",
                "cities": [
                    {"name": "Lisbon", "country_code": "PT", "nights": 2},
                    {"name": "Istanbul", "country_code": "TR", "nights": 2},
                    {"name": "Tokyo", "country_code": "JP", "nights": 9},
                ],
            },
            headers=h,
        ).json()
        sid = space["id"]
        with Session(get_engine()) as s:
            owner = s.get(TravelSpace, uuid.UUID(sid)).user_id
            s.add(Booking(
                id=uuid.uuid4(), user_id=owner, travel_space_id=uuid.UUID(sid),
                category=BookingCategory.flight, provider="Secret Air", source=BookingSourceKind.gmail,
                confirmation_reference="ZX9Q2K", starts_at=datetime(2027, 4, 5, 9, 15, tzinfo=UTC),
                location_label="Hotel Avenida, Rua Augusta 12, Lisbon", latitude=38.711234, longitude=-9.139876,
                details={"segments": [{"flight_number": "TK1760"}]}, seats=["14C"],
            ))
            s.commit()

        r = c.get(f"{API}/share-cards/trip/{sid}", headers=h)
        assert r.status_code == 200, r.text
        card = r.json()
        assert card["title"] == "Lisbon to Tokyo"
        assert card["days"] == 14 and card["nights"] == 13
        assert card["countries"] == 3 and card["cities"] >= 3
        assert card["flights"] == 1 and card["status"] == "verified"
        assert [s["city"] for s in card["stops"]][:2] == ["Lisbon", "Istanbul"]
        assert card["distanceKm"] > 10000

        # Nothing private: no banned keys, no booking values, no precise coordinates outside stops.
        assert not [k for k in _keys(card, []) if BANNED_KEYS.search(k)]
        raw = json.dumps(card)
        for secret in ("ZX9Q2K", "TK1760", "14C", "Secret Air", "Avenida", "Augusta", "09:15"):
            assert secret not in raw
        without_stops = json.dumps({k: v for k, v in card.items() if k != "stops"})
        assert not COORD.search(without_stops)
        for stop in card["stops"]:
            assert set(stop) == {"city", "countryCode", "countryName", "lat", "lon", "nights"}
            assert stop["lat"] is None or round(stop["lat"], 2) == stop["lat"]


def test_trip_card_needs_access_and_marks_undated_trips_as_draft():
    with TestClient(create_app()) as c:
        owner = _login(c, "share-owner@t.test")
        stranger = _login(c, "share-stranger@t.test")
        sid = c.post(f"{API}/travel-spaces", json={"title": "Someday Porto"}, headers=owner).json()["id"]
        assert c.get(f"{API}/share-cards/trip/{sid}", headers=stranger).status_code == 404
        card = c.get(f"{API}/share-cards/trip/{sid}", headers=owner).json()
        assert card["status"] == "draft" and card["days"] == 0 and card["distanceKm"] == 0
        assert c.get(f"{API}/share-cards/trip/{uuid.uuid4()}", headers=owner).status_code == 404
