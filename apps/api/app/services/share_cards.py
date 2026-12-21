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
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

from sqlalchemy import func, select, union
from sqlalchemy.orm import Session

from app.api.permissions import member_space_ids
from app.models.entities import (
    Booking,
    BookingCategory,
    BookingStatus,
    TravelSpace,
    TripCity,
    TripMember,
    UserPreference,
)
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


# ---------- New Country (GET /share-cards/new-country/{code}) ----------

# Rarity is hidden (null) until at least this many active travellers exist, so a small
# user base never prints a misleading or identifying percentage (spec 5.3).
RARITY_MIN_TRAVELLERS = 1000
# An active traveller visited at least one country (not their home) on a trip that started in this window.
ACTIVE_DAYS = 730
MONTHS = (
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)


def _home_country(session: Session, user_id) -> str:
    pref = session.get(UserPreference, user_id)
    return ((pref.home_country if pref else None) or "").upper()


def country_visits(session: Session, user_id, today: date | None = None) -> list[dict]:
    """Countries the person has been to, in first-visit order, home country left out.

    Only verified trips count (both dates set; drafts never unlock a country) and only
    trips that have started. Owned and joined trips both count. Reads the stored trip
    cities without rebuilding them.
    """
    today = today or date.today()
    home = _home_country(session, user_id)
    ids = member_space_ids(session, user_id)
    if not ids:
        return []
    spaces = {
        s.id: s
        for s in session.scalars(select(TravelSpace).where(TravelSpace.id.in_(ids)))
        if s.start_date and s.end_date and s.start_date <= today
    }
    if not spaces:
        return []
    rows = session.scalars(
        select(TripCity).where(TripCity.travel_space_id.in_(list(spaces))).order_by(TripCity.position)
    )
    first: dict[str, tuple[tuple, str, object]] = {}
    for city in rows:
        code = (city.country_code or "").upper()
        name = (city.name or "").strip()
        if not code or not name or code == home:
            continue
        space = spaces[city.travel_space_id]
        when = city.arrive_on if city.arrive_on and city.arrive_on >= space.start_date else space.start_date
        key = (when, space.start_date, city.position)
        if code not in first or key < first[code][0]:
            first[code] = (key, name, space.id)
    ordered = sorted(first.items(), key=lambda kv: (kv[1][0], kv[0]))
    return [{"code": code, "date": key[0], "city": city, "space_id": sid} for code, (key, city, sid) in ordered]


def trip_new_countries(session: Session, user_id, space_id, today: date | None = None) -> list[str]:
    """Countries this person first visited on this trip, in first-visit order (powers the New Country entry point)."""
    return [v["code"] for v in country_visits(session, user_id, today) if v["space_id"] == space_id]


def rarity_pct(have: int, active: int, minimum: int | None = None) -> int | None:
    """Whole percent of active travellers who have the country, rounded down, at least 1. None below the threshold."""
    floor_count = RARITY_MIN_TRAVELLERS if minimum is None else minimum
    if active < max(floor_count, 1):
        return None
    return max(1, min(100, (have * 100) // active))


def _travellers():
    """(user_id, space_id) for every owner and member of every trip."""
    return union(
        select(TravelSpace.user_id.label("user_id"), TravelSpace.id.label("space_id")),
        select(TripMember.user_id.label("user_id"), TripMember.travel_space_id.label("space_id")),
    ).subquery()


def _visitors(session: Session, today: date, since: date | None = None, code: str | None = None):
    t = _travellers()
    code_col = func.upper(TripCity.country_code)
    q = (
        select(t.c.user_id)
        .select_from(t)
        .join(TravelSpace, TravelSpace.id == t.c.space_id)
        .join(TripCity, TripCity.travel_space_id == TravelSpace.id)
        .outerjoin(UserPreference, UserPreference.user_id == t.c.user_id)
        .where(
            TravelSpace.start_date.is_not(None),
            TravelSpace.end_date.is_not(None),
            TravelSpace.start_date <= today,
            TripCity.country_code.is_not(None),
            code_col != func.upper(func.coalesce(UserPreference.home_country, "")),
        )
    )
    if since is not None:
        q = q.where(TravelSpace.start_date >= since)
    if code is not None:
        q = q.where(code_col == code)
    return q.distinct().subquery()


def country_rarity(session: Session, code: str, today: date | None = None) -> int | None:
    today = today or date.today()
    active = _visitors(session, today, since=today - timedelta(days=ACTIVE_DAYS))
    active_count = session.scalar(select(func.count()).select_from(active)) or 0
    if rarity_pct(0, active_count) is None:
        return None
    have = _visitors(session, today, code=code)
    have_count = session.scalar(
        select(func.count()).select_from(active).where(active.c.user_id.in_(select(have.c.user_id)))
    ) or 0
    return rarity_pct(have_count, active_count)


def new_country_card(session: Session, user_id, code: str, today: date | None = None) -> dict | None:
    """The allowlisted New Country card, or None when the person has not been there."""
    code = code.upper()
    visits = country_visits(session, user_id, today)
    index = next((i for i, v in enumerate(visits) if v["code"] == code), None)
    if index is None:
        return None
    visit = visits[index]
    return {
        "countryCode": code,
        "countryName": country_name(code),
        "ordinal": index + 1,
        "month": MONTHS[visit["date"].month - 1],
        "year": visit["date"].year,
        "firstCity": str(visit["city"])[:80],
        "rarityPct": country_rarity(session, code, today),
        "visitedCodes": [v["code"] for v in visits],
        "status": "verified",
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
