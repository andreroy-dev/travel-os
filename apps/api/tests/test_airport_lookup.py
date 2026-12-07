"""Flight places resolve to the right airport: "Goa" is India's GOI, not GOA (Genoa)."""

import httpx

from app.services import aviasales, provider_links
from app.services.providers import ListingQuery

ROWS = {
    "goa": [
        {"code": "GOA", "name": "Genoa", "country_code": "IT", "type": "city"},
        {"code": "GOI", "name": "Goa", "country_code": "IN", "type": "city"},
        {"code": "GOX", "name": "Manohar International Airport", "country_code": "IN", "type": "airport"},
    ],
    "bangalore": [{"code": "BLR", "name": "Bengaluru", "country_code": "IN", "type": "city"}],
    "springfield": [
        {"code": "SGF", "name": "Springfield", "country_code": "US", "type": "city"},
        {"code": "SPI", "name": "Springfield", "country_code": "US", "type": "city"},
    ],
}


def _fake(monkeypatch, calls=None):
    aviasales._places_cache.clear()

    def get(url, params=None, timeout=None):
        if calls is not None:
            calls.append(params["term"])
        return httpx.Response(200, json=ROWS.get(params["term"].lower(), []), request=httpx.Request("GET", url))

    monkeypatch.setattr(aviasales.httpx, "get", get)


def test_goa_is_india_not_genoa(monkeypatch):
    _fake(monkeypatch)
    assert aviasales.iata("Goa") == "GOI"  # exact name beats the code match
    assert aviasales.iata("Goa", "IN") == "GOI"
    assert aviasales.iata("Bangalore", "IN") == "BLR"
    assert aviasales.iata("Nowhere") is None


def test_lookup_is_cached(monkeypatch):
    calls: list[str] = []
    _fake(monkeypatch, calls)
    aviasales.iata("Goa", "IN")
    aviasales.iata("goa")
    assert calls == ["Goa"]


def test_google_flights_link_names_airports():
    q = ListingQuery(category="flight", query="Goa", origin="BLR", destination="GOI")
    url = provider_links._flight_url(q)
    assert "BLR" in url and "GOI" in url and "Goa" not in url
