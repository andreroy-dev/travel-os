"""'Search this area' on the stays map: the visible region becomes a point and a radius."""

import json
import os
import tempfile
from datetime import date

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import httpx  # noqa: E402
import pytest  # noqa: E402

from app.api.v1.routes.inventory import _area  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.errors import AppError  # noqa: E402
from app.services import liteapi  # noqa: E402
from app.services.providers import ListingQuery  # noqa: E402


def test_area_radius_is_clamped():
    assert _area(None, 2.0, 900) == {}
    assert _area(15.5, 73.8, 120)["radius"] == 500
    assert _area(15.5, 73.8, 900_000)["radius"] == 50_000
    assert _area(15.5, 73.8, None)["radius"] is None
    with pytest.raises(AppError):
        _area(95, 0, 1000)


def test_liteapi_searches_the_visible_area(monkeypatch):
    monkeypatch.setattr(get_settings(), "liteapi_api_key", "k")
    sent: list[dict] = []

    def post(url, json=None, headers=None, timeout=None):
        sent.append(json)
        return httpx.Response(200, json={"data": [], "hotels": []}, request=httpx.Request("POST", url))

    monkeypatch.setattr(liteapi.httpx, "post", post)
    q = ListingQuery(category="stay", query="Goa", latitude=15.5, longitude=73.8, radius=3000, start_date=date(2027, 1, 1), end_date=date(2027, 1, 3))
    liteapi.LiteApiLive().search(q)
    assert (sent[0]["latitude"], sent[0]["longitude"], sent[0]["radius"]) == (15.5, 73.8, 3000)
    assert sent[0]["limit"] == 60
    assert "placeId" not in sent[0] and json.dumps(sent[0])


def test_goa_stays_search_goa_in_india_for_free():
    from app.services.liteapi import area_of

    goa = area_of("Goa", "IN")
    assert goa and 15 < goa["latitude"] < 16 and 73 < goa["longitude"] < 74.5 and goa["radius"] == 40_000
    paris = area_of("Paris", None)
    assert paris and 48 < paris["latitude"] < 50  # France, not Paris, Texas
    assert area_of("Atlantis", "IN") is None
