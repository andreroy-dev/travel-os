import os
import tempfile
import uuid
from datetime import date

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/itinerary_map.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.api.deps import get_db  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import User, ItineraryItem, ItineraryKind, ItineraryStatus  # noqa: E402
from app.services import apple_maps  # noqa: E402

API = "/api/v1"


def _add(space, user_id, title, kind, day, **extra):
    db = next(get_db())
    try:
        db.add(ItineraryItem(user_id=user_id, travel_space_id=uuid.UUID(space), kind=kind,
                             status=ItineraryStatus.planned, title=title, starts_on=day, **extra))
        db.commit()
    finally:
        db.close()


def _setup(client, email):
    me = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "Mo"}).json()
    h = {"Authorization": f"Bearer {me['access_token']}"}
    space = client.post(f"{API}/travel-spaces", json={"title": "Ibiza", "start_date": "2099-06-01", "end_date": "2099-06-05"}, headers=h).json()
    db = next(get_db())
    try:
        uid = db.query(User).filter(User.email == email).one().id
    finally:
        db.close()
    return h, space["id"], uid


def test_itinerary_mode_returns_coords_geocoded_and_unplaceable(monkeypatch):
    calls: list[str] = []

    def fake(text, near=None):
        calls.append(text)
        return (38.9, 1.43) if "Marina" in text else None

    monkeypatch.setattr(apple_maps, "geocode", fake)
    with TestClient(create_app()) as client:
        h, sid, uid = _setup(client, "itmap@travelos.test")
        _add(sid, uid, "Beach club", ItineraryKind.restaurant, date(2099, 6, 2), latitude=38.98, longitude=1.3)
        _add(sid, uid, "Marina walk", ItineraryKind.activity, date(2099, 6, 3), location_label="Marina Botafoch")
        _add(sid, uid, "Mystery stop", ItineraryKind.activity, date(2099, 6, 4))
        _add(sid, uid, "Listing tile", ItineraryKind.activity, date(2099, 6, 5),
             listing={"latitude": 39.0, "longitude": 1.5, "address": "Dalt Vila"})

        data = client.get(f"{API}/map/points?travel_space_id={sid}&mode=itinerary", headers=h).json()
        assert [(p["title"], p["day"], p["order"]) for p in data["points"]] == [
            ("Beach club", 2, 1), ("Marina walk", 3, 2), ("Listing tile", 5, 3)]
        assert [u["title"] for u in data["unlocated"]] == ["Mystery stop"]
        assert data["unlocated"][0]["day"] == 4
        assert {p["kind"] for p in data["points"]} == {"item"}

        # The geocoded result was saved, so the second call looks nothing up for it.
        calls.clear()
        again = client.get(f"{API}/map/points?travel_space_id={sid}&mode=itinerary", headers=h).json()
        assert len(again["points"]) == 3
        assert all("Marina" not in c for c in calls)
        # Nor for the place that wasn't found a moment ago.
        assert calls == [] and [u["title"] for u in again["unlocated"]] == ["Mystery stop"]


def test_itinerary_mode_leaves_out_saved_places_and_photos(monkeypatch):
    monkeypatch.setattr(apple_maps, "geocode", lambda text, near=None: None)
    with TestClient(create_app()) as client:
        h, sid, uid = _setup(client, "itmap2@travelos.test")
        _add(sid, uid, "Hotel", ItineraryKind.stay, date(2099, 6, 1), latitude=38.9, longitude=1.4)
        client.post(f"{API}/saved-places", json={"name": "Saved cafe", "latitude": 38.91, "longitude": 1.41, "travel_space_id": sid}, headers=h)
        itinerary = client.get(f"{API}/map/points?travel_space_id={sid}&mode=itinerary", headers=h).json()
        assert [p["title"] for p in itinerary["points"]] == ["Hotel"]
