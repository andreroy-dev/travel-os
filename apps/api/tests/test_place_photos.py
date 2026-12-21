"""Google place photos stay inside Google's free allowance: the server stops at the monthly caps."""

import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import httpx  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.usage import ProviderUsage  # noqa: E402
from app.services import place_photos  # noqa: E402

API = "/api/v1"


def _google(photo_count=6, found=True, calls=None):
    calls = calls if calls is not None else []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        assert request.headers["X-Goog-Api-Key"] == "test-key"
        if request.url.path.endswith(":searchText"):
            places = [{
                "id": "ChIJtest",
                "displayName": {"text": "Locavore"},
                "googleMapsUri": "https://maps.google.com/?cid=1",
                "photos": [
                    {"name": f"places/ChIJtest/photos/p{i}", "widthPx": 4000, "heightPx": 3000,
                     "authorAttributions": [{"displayName": f"Author {i}", "uri": "https://maps.google.com/contrib/1"}]}
                    for i in range(photo_count)
                ],
            }] if found else []
            return httpx.Response(200, json={"places": places})
        assert request.url.params["skipHttpRedirect"] == "true"
        return httpx.Response(200, json={"photoUri": f"https://lh3.googleusercontent.com/{request.url.path.split('/')[-2]}"})

    return httpx.Client(transport=httpx.MockTransport(handler)), calls


@pytest.fixture
def db(monkeypatch):
    with TestClient(create_app()):
        pass  # runs the app's startup, which creates the tables
    monkeypatch.setattr(get_settings(), "google_places_api_key", "test-key")
    monkeypatch.setattr(get_settings(), "google_places_enabled", True)
    monkeypatch.setattr(get_settings(), "google_maps_embed_key", None)
    with Session(get_engine()) as session:
        session.query(ProviderUsage).delete()
        session.commit()
        yield session


def test_returns_photos_with_credits_and_links(db):
    client, calls = _google()
    out = place_photos.find(db, "Locavore", -8.507, 115.263, client)
    assert len(out.photos) == get_settings().google_photos_per_place == 4
    assert out.photos[0]["url"].startswith("https://lh3.googleusercontent.com/")
    assert out.photos[0]["authors"][0]["name"] == "Author 0"
    assert out.photos_total == 6 and out.limited is None
    assert out.place_id == "ChIJtest" and out.google_maps_url == "https://maps.google.com/?cid=1"
    assert "map_action=pano" in out.street_view_url and out.street_view_embed_url is None
    assert len(calls) == 5
    assert place_photos.used(db, place_photos.PHOTO_METER) == 4
    assert place_photos.used(db, place_photos.LOOKUP_METER) == 1


def test_stops_at_the_monthly_photo_cap(db, monkeypatch):
    monkeypatch.setattr(get_settings(), "google_photos_monthly_cap", 6)
    client, calls = _google()
    assert len(place_photos.find(db, "Locavore", 0, 0, client).photos) == 4
    second = place_photos.find(db, "Locavore", 0, 0, client)
    assert len(second.photos) == 2 and second.limited == "cap"
    third = place_photos.find(db, "Locavore", 0, 0, client)
    assert third.photos == [] and third.limited == "cap"
    assert place_photos.used(db, place_photos.PHOTO_METER) == 6
    assert sum(1 for c in calls if c.url.path.endswith("/media")) == 6


def test_stops_at_the_monthly_lookup_cap(db, monkeypatch):
    monkeypatch.setattr(get_settings(), "google_photo_lookups_monthly_cap", 1)
    client, calls = _google()
    place_photos.find(db, "Locavore", 0, 0, client)
    out = place_photos.find(db, "Locavore", 0, 0, client)
    assert out.limited == "cap" and out.photos == []
    assert sum(1 for c in calls if c.url.path.endswith(":searchText")) == 1


def test_no_key_means_no_google_calls_but_free_links(db, monkeypatch):
    monkeypatch.setattr(get_settings(), "google_places_api_key", None)
    monkeypatch.setattr(get_settings(), "google_maps_embed_key", "embed-key")
    client, calls = _google()
    out = place_photos.find(db, "Tegenungan Waterfall", -8.575, 115.29, client)
    assert out.limited == "no_key" and calls == []
    assert out.google_maps_url.startswith("https://www.google.com/maps/search/?api=1&query=Tegenungan")
    assert out.street_view_embed_url.startswith("https://www.google.com/maps/embed/v1/streetview?")


def test_not_found_and_google_errors_degrade(db):
    client, _ = _google(found=False)
    assert place_photos.find(db, "Nowhere", 0, 0, client).limited == "not_found"
    broken = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(500)))
    assert place_photos.find(db, "Locavore", 0, 0, broken).limited == "error"


def test_endpoint_needs_sign_in_and_returns_the_sheet(db, monkeypatch):
    monkeypatch.setattr(get_settings(), "google_places_api_key", None)
    with TestClient(create_app()) as api:
        assert api.get(f"{API}/places/photos", params={"name": "Locavore", "lat": 1, "lng": 2}).status_code == 401
        token = api.post(f"{API}/auth/dev-login", json={"email": "photos@example.com", "display_name": "P"}).json()["access_token"]
        h = {"Authorization": f"Bearer {token}"}
        r = api.get(f"{API}/places/photos", params={"name": "Locavore", "lat": -8.5, "lng": 115.2}, headers=h)
        assert r.status_code == 200
        body = r.json()
        assert body["photos"] == [] and body["limited"] == "no_key" and body["attribution"] == "Photos from Google"
        assert api.get(f"{API}/places/photos", params={"name": "x", "lat": 100, "lng": 0}, headers=h).status_code == 422
