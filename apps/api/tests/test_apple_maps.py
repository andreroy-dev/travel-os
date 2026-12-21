import time

import httpx
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from app.core.config import get_settings
from app.services import apple_maps, google_places  # noqa: F401  (registers both)
from app.services.providers import ListingQuery, registry


def _pem() -> str:
    key = ec.generate_private_key(ec.SECP256R1())
    return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                             serialization.NoEncryption()).decode()


def _configure(monkeypatch, on=True):
    s = get_settings()
    monkeypatch.setattr(s, "apple_maps_team_id", "TEAM" if on else None)
    monkeypatch.setattr(s, "apple_maps_key_id", "KEY" if on else None)
    monkeypatch.setattr(s, "apple_maps_private_key", _pem() if on else None)
    apple_maps.reset_token()


class _Resp:
    def __init__(self, body, status=200):
        self._body, self.status_code = body, status

    def json(self):
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("bad", request=httpx.Request("GET", "x"), response=httpx.Response(self.status_code))


def test_apple_maps_off_without_keys(monkeypatch):
    _configure(monkeypatch, on=False)
    assert not registry.enabled(apple_maps.AppleMapsLive.record)
    assert apple_maps.AppleMapsLive().search(ListingQuery(category="place", query="cafe")) == []


def test_google_places_off_unless_flag_set(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "google_places_api_key", "k")
    monkeypatch.setattr(s, "google_places_enabled", False)
    assert not registry.enabled(google_places.GooglePlacesLive.record)
    monkeypatch.setattr(s, "google_places_enabled", True)
    assert registry.enabled(google_places.GooglePlacesLive.record)


def test_apple_maps_search_normalizes_and_caches_token(monkeypatch):
    _configure(monkeypatch)
    calls = []

    def fake_get(url, params=None, headers=None, timeout=None):
        calls.append(url)
        if url.endswith("/token"):
            assert headers["Authorization"].startswith("Bearer ey")
            return _Resp({"accessToken": "maps-token", "expiresInSeconds": 1800})
        assert headers["Authorization"] == "Bearer maps-token"
        assert params["q"] == "coffee Porto" and params["searchLocation"] == "41.1,-8.6"
        return _Resp({"results": [
            {"id": "I1", "name": "Café Majestic", "coordinate": {"latitude": 41.147, "longitude": -8.606},
             "formattedAddressLines": ["Rua Santa Catarina 112", "Porto"], "poiCategory": "Cafe"},
            {"coordinate": {"latitude": 1, "longitude": 2}},
        ]})

    monkeypatch.setattr(apple_maps.httpx, "get", fake_get)
    q = ListingQuery(category="place", query="coffee", destination="Porto", latitude=41.1, longitude=-8.6)
    provider = apple_maps.AppleMapsLive()
    first = provider.search(q)
    provider.search(q)
    assert [c.rsplit("/", 1)[-1] for c in calls].count("token") == 1
    assert len(first) == 1
    item = first[0]
    assert item.provider == "apple_maps" and item.external_id == "I1" and item.images == ()
    assert item.address == "Rua Santa Catarina 112, Porto"
    assert item.booking_url.startswith("https://maps.apple.com/?q=")
    assert item.details == {"type": "Cafe"}
    assert registry.enabled(apple_maps.AppleMapsLive.record)


def test_apple_maps_refreshes_token_on_401(monkeypatch):
    _configure(monkeypatch)
    tokens = iter(["old", "new"])
    seen = []

    def fake_get(url, params=None, headers=None, timeout=None):
        if url.endswith("/token"):
            return _Resp({"accessToken": next(tokens), "expiresInSeconds": 1800})
        seen.append(headers["Authorization"])
        return _Resp({}, 401) if headers["Authorization"] == "Bearer old" else _Resp({"results": []})

    monkeypatch.setattr(apple_maps.httpx, "get", fake_get)
    assert apple_maps.AppleMapsLive().search(ListingQuery(category="place", query="museum")) == []
    assert seen == ["Bearer old", "Bearer new"]
    assert apple_maps._token["until"] > time.time()
