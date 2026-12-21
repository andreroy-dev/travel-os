"""Free place photos: Wikimedia lookup order, licence filter, WebP sizes in R2, and the Discover hook."""
import io
import os
import tempfile
import uuid

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import httpx  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.main import create_app  # noqa: E402
from app.models.places import PlacePhoto  # noqa: E402
from app.services import object_store, place_media  # noqa: E402
from app.services.providers import NormalizedListing, registry  # noqa: E402

API = "/api/v1"


def _jpeg(w=2000, h=1000) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), (200, 100, 50)).save(buf, "JPEG")
    return buf.getvalue()


def _meta(licence="CC BY-SA 4.0", artist='<a href="x">Ana Lopes</a>'):
    return {"LicenseShortName": {"value": licence}, "Artist": {"value": artist},
            "LicenseUrl": {"value": "https://creativecommons.org/licenses/by-sa/4.0"}}


def wikimedia(p18="Torre.jpg", summary=None, nearby=(), licences=None, seen=None):
    licences = licences or {}

    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        q = dict(request.url.params)
        host = request.url.host
        if host == "www.wikidata.org" and q.get("action") == "wbsearchentities":
            return httpx.Response(200, json={"search": [{"id": "Q1"}] if p18 else []})
        if host == "www.wikidata.org":
            return httpx.Response(200, json={"claims": {"P18": [{"mainsnak": {"datavalue": {"value": p18}}}]}})
        if host == "en.wikipedia.org":
            if not summary:
                return httpx.Response(404)
            return httpx.Response(200, json={"originalimage": {"source": f"https://upload.wikimedia.org/a/b/{summary}"}})
        if host == "commons.wikimedia.org" and q.get("list") == "geosearch":
            return httpx.Response(200, json={"query": {"geosearch": [{"title": f"File:{n}"} for n in nearby]}})
        if host == "commons.wikimedia.org":
            name = q["titles"].removeprefix("File:")
            return httpx.Response(200, json={"query": {"pages": {"1": {"imageinfo": [{
                "mime": "image/jpeg", "thumburl": f"https://upload.wikimedia.org/thumb/{name}",
                "descriptionurl": f"https://commons.wikimedia.org/wiki/File:{name}",
                "extmetadata": _meta(licences.get(name, "CC BY-SA 4.0")),
            }]}}}})
        if host == "upload.wikimedia.org":
            return httpx.Response(200, content=_jpeg())
        return httpx.Response(404)

    return httpx.Client(transport=httpx.MockTransport(handler), headers={"User-Agent": place_media.USER_AGENT})


@pytest.fixture
def store(monkeypatch):
    saved = {}
    monkeypatch.setattr(object_store, "enabled", lambda: True)
    monkeypatch.setattr(object_store, "put", lambda key, raw, ct="": saved.__setitem__(key, (raw, ct)))
    monkeypatch.setattr(object_store, "download_url", lambda key, *a, **k: f"https://r2.test/{key}")
    return saved


@pytest.fixture
def db():
    from sqlalchemy.orm import Session

    from app.core.database import get_engine
    with TestClient(create_app()):
        with Session(get_engine(), expire_on_commit=False) as s:
            yield s


def test_wikidata_photo_stored_as_two_webp_sizes_with_credit(db, store):
    seen = []
    key = f"torre-{uuid.uuid4().hex[:6]}|porto"
    row = place_media.fetch_and_store(db, key, "Clérigos Tower", 41.1, -8.6, http=wikimedia(seen=seen))
    assert row.source == "wikidata" and row.author == "Ana Lopes" and row.license == "CC BY-SA 4.0"
    assert (row.width, row.height) == (1200, 600)
    assert set(store) == {row.r2_key_small, row.r2_key_large}
    small = Image.open(io.BytesIO(store[row.r2_key_small][0]))
    assert small.format == "WEBP" and small.width == 400
    assert all(ct == "image/webp" for _, ct in store.values())
    assert all(r.headers["User-Agent"] == "Vyago/1.0 (https://vyago.app)" for r in seen)
    photo = place_media.photos_for(db, [key])[key]
    assert photo["url_small"].endswith("/400.webp") and photo["source_url"].endswith("File:Torre.jpg")


def test_non_free_files_skipped_and_falls_through_to_commons(db, store):
    http = wikimedia(p18="Logo.png", summary="Poster.jpg", nearby=["Street.jpg"],
                     licences={"Logo.png": "Fair use", "Poster.jpg": "All rights reserved"})
    row = place_media.fetch_and_store(db, f"x-{uuid.uuid4().hex[:6]}", "Somewhere", 1.0, 2.0, http=http)
    assert row.source == "commons" and row.source_url.endswith("File:Street.jpg")


def test_miss_recorded_and_not_queued_again(db, store):
    key = place_media.place_key(f"Nowhere {uuid.uuid4().hex[:6]}")
    row = place_media.fetch_and_store(db, key, "Nowhere", None, None, http=wikimedia(p18=None))
    assert row.source is None and store == {}
    assert place_media.photos_for(db, [key]) == {}

    class Bg:
        tasks = []

        def add_task(self, *a):
            self.tasks.append(a)

    assert place_media.schedule(db, Bg(), [{"name": key}]) == 0


def test_nothing_runs_without_r2(db, monkeypatch):
    monkeypatch.setattr(object_store, "enabled", lambda: False)

    class Bg:
        def add_task(self, *a):
            raise AssertionError("should not queue")

    assert place_media.schedule(db, Bg(), [{"name": "Porto"}]) == 0


def test_free_licence_filter():
    assert place_media.free_licence("CC BY-SA 3.0") and place_media.free_licence("Public domain")
    assert place_media.free_licence("CC0") and not place_media.free_licence("Fair use")
    assert not place_media.free_licence(None)


def test_discover_search_fetches_after_response_then_shows_photo(store, monkeypatch):
    name = f"Livraria {uuid.uuid4().hex[:6]}"
    listing = NormalizedListing(provider="apple_maps", external_id="1", name=name, category="place",
                                latitude=41.1, longitude=-8.6)
    monkeypatch.setattr(registry, "search", lambda *a, **k: [listing])
    monkeypatch.setattr(place_media, "_client", lambda: wikimedia())
    with TestClient(create_app()) as client:
        r = client.post(f"{API}/auth/dev-login", json={"email": f"pm-{uuid.uuid4().hex[:6]}@example.com",
                                                        "display_name": "P"}).json()
        h = {"Authorization": f"Bearer {r['access_token']}"}
        first = client.get(f"{API}/inventory/search", params={"category": "place", "q": "Porto"}, headers=h).json()
        assert first["listings"][0]["photo"] is None  # looked up after the response, never during it
        second = client.get(f"{API}/inventory/search", params={"category": "place", "q": "Porto"}, headers=h).json()
        photo = second["listings"][0]["photo"]
        assert photo["author"] == "Ana Lopes" and photo["url_large"].endswith("/1200.webp")

    from sqlalchemy.orm import Session

    from app.core.database import get_engine
    with Session(get_engine()) as s:
        assert s.scalar(select(PlacePhoto).where(PlacePhoto.place_key == place_media.place_key(name, "Porto")))
