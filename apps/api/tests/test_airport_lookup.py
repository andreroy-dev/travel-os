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


def test_flight_details_name_airline_airports_and_arrival(monkeypatch):
    ref = aviasales.reference
    monkeypatch.setattr(ref, "airlines", {"6E": {"code": "6E", "name": "IndiGo", "is_lowcost": True}})
    monkeypatch.setattr(ref, "airports", {
        "BLR": {"code": "BLR", "name": "Kempegowda International Airport", "city_code": "BLR", "time_zone": "Asia/Kolkata"},
        "GOX": {"code": "GOX", "name": "Manohar International Airport", "city_code": "GOI", "time_zone": "Asia/Kolkata"},
    })
    monkeypatch.setattr(ref, "cities", {"BLR": {"code": "BLR", "name": "Bengaluru"}, "GOI": {"code": "GOI", "name": "Goa"}})
    row = {"origin_airport": "BLR", "destination_airport": "GOX", "price": 3500, "airline": "6E", "flight_number": "512",
           "departure_at": "2027-01-04T23:30:00+05:30", "transfers": 1, "duration_to": 95, "link": "/search/x"}
    d = aviasales.normalize(row, "inr").details
    assert d["airline_name"] == "IndiGo" and d["airline_lowcost"] is True and d["airline_logo"].endswith("/6E@2x.png")
    assert d["origin_city"] == "Bengaluru" and d["destination_name"] == "Manohar International Airport"
    assert d["destination_city"] == "Goa" and d["destination_tz"] == "Asia/Kolkata"
    assert d["arrive_at"].startswith("2027-01-05T01:05") and d["duration_out"] == 95


def test_flight_details_without_reference_keep_codes(monkeypatch):
    ref = aviasales.reference
    for name in ("airlines", "airports", "cities"):
        monkeypatch.setattr(ref, name, {})
    row = {"origin_airport": "VIE", "destination_airport": "PRG", "price": 89, "airline": "OS",
           "departure_at": "2027-05-01T08:00:00+02:00", "transfers": 0, "duration_to": 60, "link": "/x"}
    d = aviasales.normalize(row, "eur").details
    assert d["origin"] == "VIE" and "origin_name" not in d and "airline_name" not in d
    assert d["arrive_at"].startswith("2027-05-01T09:00:00+02:00")
