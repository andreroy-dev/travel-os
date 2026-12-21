"""Data for share cards: the images people post of their trips.

Privacy rule: a card shows a trip down to city and country, never a hotel, address,
flight number, booking reference, seat or exact time. Everything here is built by
copying allowed fields one by one into a fresh dict, never by passing a database row
through. City coordinates are public city centroids (the mean of the city's airports
in the bundled IATA list, rounded to 2 decimals) and are only used to draw maps.
"""

import json
import math
from collections import defaultdict
from datetime import date
from functools import lru_cache
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Booking, BookingCategory, BookingStatus, TravelSpace
from app.services.timezones import _airports
from app.services.trip_cities import _span, lay_out, norm, sync_trip_cities

EARTH_KM = 6371.0


@lru_cache(maxsize=1)
def country_names() -> dict[str, str]:
    return json.loads((Path(__file__).resolve().parent.parent / "data" / "countries.json").read_text("utf-8"))


def country_name(code: str | None) -> str:
    return country_names().get((code or "").upper(), "")


@lru_cache(maxsize=1)
def _centroids() -> dict[tuple[str, str], tuple[float, float]]:
    """(city key, country code) -> mean position of the city's airports."""
    points: dict[tuple[str, str], list[tuple[float, float]]] = defaultdict(list)
    for airport in _airports().values():
        city, country = airport.get("city"), (airport.get("country") or "").upper()
        lat, lon = airport.get("lat"), airport.get("lon")
        if city and country and lat is not None and lon is not None:
            points[(norm(city), country)].append((float(lat), float(lon)))
    return {
        key: (round(sum(p[0] for p in pts) / len(pts), 2), round(sum(p[1] for p in pts) / len(pts), 2))
        for key, pts in points.items()
    }


def centroid(city: str, country_code: str | None) -> tuple[float, float] | None:
    key = norm(city)
    table = _centroids()
    if country_code:
        hit = table.get((key, country_code.upper()))
        if hit:
            return hit
    matches = [pos for (name, _), pos in table.items() if name == key]
    return matches[0] if len(matches) == 1 else None


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * EARTH_KM * math.asin(math.sqrt(h))


def route_km(stops: list[dict]) -> int:
    total = 0.0
    for a, b in zip(stops, stops[1:], strict=False):
        if a.get("lat") is not None and b.get("lat") is not None:
            total += haversine_km((a["lat"], a["lon"]), (b["lat"], b["lon"]))
    return round(total)


def _stops(session: Session, space: TravelSpace) -> tuple[list[dict], tuple[date, date] | None]:
    cities = sync_trip_cities(session, space)
    span = _span(session, space, cities)
    nights: dict[int, int] = defaultdict(int)
    if span is not None:
        for city in lay_out(*span, cities).values():
            nights[id(city)] += 1
    stops: list[dict] = []
    for city in cities:
        name = (city.name or "").strip()
        if not name:
            continue
        code = (city.country_code or "").upper()
        count = nights.get(id(city), 0)
        if stops and norm(stops[-1]["city"]) == norm(name):
            stops[-1]["nights"] += count
            continue
        pos = centroid(name, code or None)
        stops.append({
            "city": name,
            "countryCode": code,
            "countryName": country_name(code),
            "lat": pos[0] if pos else None,
            "lon": pos[1] if pos else None,
            "nights": count,
        })
    return stops, span


def trip_card(session: Session, space: TravelSpace) -> dict:
    """The allowlisted trip card for one trip (section 5 of the share cards spec)."""
    stops, span = _stops(session, space)
    start, end = span if span else (space.start_date, space.end_date)
    days = (end - start).days + 1 if start and end else 0
    flights = len(list(session.scalars(
        select(Booking.id).where(
            Booking.travel_space_id == space.id,
            Booking.category == BookingCategory.flight,
            Booking.status != BookingStatus.cancelled,
        )
    )))
    return {
        "tripId": str(space.id),
        "title": str(space.title or "").strip()[:120],
        "startDate": start.isoformat() if start else None,
        "endDate": end.isoformat() if end else None,
        "days": days,
        "nights": max(days - 1, 0),
        "countries": len({s["countryCode"] for s in stops if s["countryCode"]}),
        "cities": len({norm(s["city"]) for s in stops}),
        "flights": flights,
        "distanceKm": route_km(stops),
        "stops": stops,
        # Draft until the trip has confirmed dates (imported trips can be shared before that).
        "status": "verified" if space.start_date and space.end_date else "draft",
    }


def map_card(session: Session, space: TravelSpace) -> dict:
    """The allowlisted Map Sticker data for one trip. Cities carry public centres for drawing only."""
    trip = trip_card(session, space)
    cities = [
        {"name": s["city"], "countryCode": s["countryCode"], "lat": s["lat"], "lon": s["lon"]}
        for s in trip["stops"]
    ]
    countries: list[dict] = []
    for s in trip["stops"]:
        code = s["countryCode"]
        if code and code not in {c["code"] for c in countries}:
            countries.append({"code": code, "name": s["countryName"]})
    return {
        "tripId": trip["tripId"],
        "title": trip["title"],
        "startDate": trip["startDate"],
        "endDate": trip["endDate"],
        "days": trip["days"],
        "distanceKm": trip["distanceKm"],
        "cities": cities,
        "countries": countries,
        "status": trip["status"],
    }


# ---------- country outlines (GET /geo/countries) ----------

MAX_GEO_CODES = 60
_GEO_FILE = Path(__file__).resolve().parent.parent / "data" / "geo" / "countries-50m.geojson"


@lru_cache(maxsize=1)
def _outlines() -> dict[str, dict]:
    data = json.loads(_GEO_FILE.read_text("utf-8"))
    return {f["id"]: f for f in data["features"]}


def parse_country_codes(raw: str) -> list[str]:
    """Split, upper-case, de-duplicate and sort. Raises ValueError on anything not in countries.json."""
    codes = sorted({part.strip().upper() for part in raw.split(",") if part.strip()})
    if not codes:
        raise ValueError("Give at least one country code.")
    if len(codes) > MAX_GEO_CODES:
        raise ValueError(f"At most {MAX_GEO_CODES} country codes.")
    known = country_names()
    bad = [c for c in codes if len(c) != 2 or c not in known]
    if bad:
        raise ValueError(f"Unknown country codes: {', '.join(bad[:10])}")
    return codes


@lru_cache(maxsize=512)
def country_outlines_json(codes: tuple[str, ...]) -> bytes:
    """Serialised FeatureCollection for a sorted code set. Codes without an outline are left out."""
    table = _outlines()
    features = [
        {
            "type": "Feature",
            "id": code,
            "properties": {"code": code, "name": country_name(code)},
            "geometry": table[code]["geometry"],
        }
        for code in codes
        if code in table
    ]
    return json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")).encode()
