"""Find the IANA time zone of a place from what a booking email gives us.

Everything here works offline: zones come from the airportsdata package
(IATA code, city and coordinates of ~8,000 airports).

Convention used across the app: a booking stores UTC instants plus the zone of
each end. When no zone is known the instant holds the email's wall-clock time
labelled as UTC, so showing it in UTC reproduces what the email said.
"""

import math
import re
from collections import Counter, defaultdict
from datetime import UTC, date, datetime
from functools import lru_cache
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import airportsdata


@lru_cache(maxsize=1)
def _airports() -> dict[str, dict]:
    return airportsdata.load("IATA")


@lru_cache(maxsize=1)
def _cities() -> tuple[dict[str, str], frozenset[str]]:
    """City name → most common zone among its airports, plus the cities with 2+ airports."""
    zones: dict[str, Counter] = defaultdict(Counter)
    for airport in _airports().values():
        city = _norm(airport.get("city") or "")
        if city and airport.get("tz"):
            zones[city][airport["tz"]] += 1
    best = {city: counts.most_common(1)[0][0] for city, counts in zones.items()}
    big = frozenset(city for city, counts in zones.items() if sum(counts.values()) >= 2)
    return best, big


# Places travellers name that the airport list spells differently or lacks.
_ALIASES = {
    "new york city": "America/New_York",
    "nyc": "America/New_York",
    "bengaluru": "Asia/Kolkata",
    "bangalore": "Asia/Kolkata",
    "mumbai": "Asia/Kolkata",
    "bombay": "Asia/Kolkata",
    "new delhi": "Asia/Kolkata",
    "delhi": "Asia/Kolkata",
    "goa": "Asia/Kolkata",
    "kathmandu": "Asia/Kathmandu",
    "pokhara": "Asia/Kathmandu",
    "bali": "Asia/Makassar",
    "ubud": "Asia/Makassar",
    "seminyak": "Asia/Makassar",
    "canggu": "Asia/Makassar",
    "phuket": "Asia/Bangkok",
    "chiang mai": "Asia/Bangkok",
    "ho chi minh city": "Asia/Ho_Chi_Minh",
    "saigon": "Asia/Ho_Chi_Minh",
    "hanoi": "Asia/Ho_Chi_Minh",
    "lisbon": "Europe/Lisbon",
    "lisboa": "Europe/Lisbon",
    "porto": "Europe/Lisbon",
    "madeira": "Atlantic/Madeira",
    "tenerife": "Atlantic/Canary",
    "gran canaria": "Atlantic/Canary",
    "munich": "Europe/Berlin",
    "münchen": "Europe/Berlin",
    "cologne": "Europe/Berlin",
    "köln": "Europe/Berlin",
    "vienna": "Europe/Vienna",
    "wien": "Europe/Vienna",
    "prague": "Europe/Prague",
    "praha": "Europe/Prague",
    "florence": "Europe/Rome",
    "firenze": "Europe/Rome",
    "venice": "Europe/Rome",
    "venezia": "Europe/Rome",
    "milan": "Europe/Rome",
    "milano": "Europe/Rome",
    "rome": "Europe/Rome",
    "roma": "Europe/Rome",
    "naples": "Europe/Rome",
    "napoli": "Europe/Rome",
    "barcelona": "Europe/Madrid",
    "seville": "Europe/Madrid",
    "sevilla": "Europe/Madrid",
    "mexico city": "America/Mexico_City",
    "cdmx": "America/Mexico_City",
    "tulum": "America/Cancun",
    "playa del carmen": "America/Cancun",
    "medellín": "America/Bogota",
    "medellin": "America/Bogota",
    "cape town": "Africa/Johannesburg",
    "dubai": "Asia/Dubai",
    "abu dhabi": "Asia/Dubai",
    "tokyo": "Asia/Tokyo",
    "kyoto": "Asia/Tokyo",
    "osaka": "Asia/Tokyo",
    "seoul": "Asia/Seoul",
    "singapore": "Asia/Singapore",
    "hong kong": "Asia/Hong_Kong",
    "london": "Europe/London",
    "edinburgh": "Europe/London",
    "paris": "Europe/Paris",
    "amsterdam": "Europe/Amsterdam",
    "berlin": "Europe/Berlin",
    "istanbul": "Europe/Istanbul",
    "athens": "Europe/Athens",
    "sydney": "Australia/Sydney",
    "melbourne": "Australia/Melbourne",
    "auckland": "Pacific/Auckland",
    "san francisco": "America/Los_Angeles",
    "los angeles": "America/Los_Angeles",
    "chicago": "America/Chicago",
    "toronto": "America/Toronto",
    "vancouver": "America/Vancouver",
}


def is_valid_zone(name: str | None) -> bool:
    if not name:
        return False
    try:
        ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return False
    return True


def zone_for_iata(code: str | None) -> str | None:
    if not code:
        return None
    airport = _airports().get(code.strip().upper())
    tz = airport.get("tz") if airport else None
    return tz if is_valid_zone(tz) else None


def zone_for_place(label: str | None) -> str | None:
    """Best guess at the zone of a free-text place: a city, an address or a hotel name."""
    if not label:
        return None
    text = _norm(label)
    if not text:
        return None
    code = re.search(r"\(([a-z]{3})\)", text)
    if code:
        found = zone_for_iata(code.group(1))
        if found:
            return found
    cities, big = _cities()
    parts = [_norm(re.sub(r"\d", " ", part)) for part in re.split(r"[,\n/|·]", text)]
    parts = [part for part in parts if part]
    # Whole comma-separated parts first, last part first ("…, Paris, France").
    for part in reversed(parts):
        if part in _ALIASES:
            return _ALIASES[part]
        if part in cities:
            return cities[part]
    # Then known cities inside a longer phrase ("Hotel Lisboa Plaza").
    words = text.replace(",", " ").split()
    for size in (3, 2, 1):
        for start in range(len(words) - size + 1):
            phrase = " ".join(words[start : start + size])
            if phrase in _ALIASES:
                return _ALIASES[phrase]
            if phrase in big and len(phrase) >= 4:
                return cities[phrase]
    return None


def zone_for_coordinates(latitude: float | None, longitude: float | None) -> str | None:
    """Zone of the nearest airport. Good enough for picking a zone; not for borders."""
    if latitude is None or longitude is None:
        return None
    best_tz = None
    best_distance = math.inf
    lat1 = math.radians(latitude)
    for airport in _airports().values():
        tz = airport.get("tz")
        if not tz:
            continue
        lat2 = math.radians(float(airport["lat"]))
        dlat = lat2 - lat1
        dlon = math.radians(float(airport["lon"]) - longitude)
        h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
        if h < best_distance:
            best_distance = h
            best_tz = tz
    return best_tz if is_valid_zone(best_tz) else None


def localize(moment: datetime | None, zone: str | None) -> datetime | None:
    """Read a wall-clock time (stored naive or labelled UTC) as local to `zone`, return UTC."""
    if moment is None or not is_valid_zone(zone):
        return moment
    wall = moment.replace(tzinfo=None)
    return wall.replace(tzinfo=ZoneInfo(zone)).astimezone(UTC)


def _norm(value: str) -> str:
    return re.sub(r"\s+", " ", value.strip().lower()).strip(" .,-")


def local_date(moment: datetime | None, zone: str | None) -> date | None:
    """Calendar day of an instant at the place it happens (UTC when the zone is unknown)."""
    if moment is None:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    if is_valid_zone(zone):
        return moment.astimezone(ZoneInfo(zone)).date()
    return moment.astimezone(UTC).date()


def zones_for_booking(
    category: str, details: dict | None, location_label: str | None
) -> tuple[str | None, str | None]:
    """(start zone, end zone) for a booking, from its parsed details. Both None when unknown."""
    details = details or {}
    segments = details.get("segments") or []
    first = segments[0] if segments and isinstance(segments[0], dict) else {}
    last = segments[-1] if segments and isinstance(segments[-1], dict) else {}

    def place(*keys: str) -> str | None:
        for key in keys:
            found = zone_for_place(details.get(key))
            if found:
                return found
        return None

    if category == "flight":
        start = (
            zone_for_iata(details.get("origin_code"))
            or zone_for_iata(first.get("origin_code"))
            or place("origin")
        )
        end = (
            zone_for_iata(details.get("destination_code"))
            or zone_for_iata(last.get("destination_code"))
            or place("destination")
        )
    elif category in ("train", "bus", "ferry", "transfer"):
        start = place("origin", "pickup_location")
        end = place("destination", "dropoff_location")
    elif category == "car_rental":
        start = place("pickup_location")
        end = place("dropoff_location")
    elif category == "cruise":
        start = place("embarkation")
        end = place("disembarkation")
    else:
        start = place("address", "meeting_point", "venue", "property_name", "experience_name")
        end = None
    if start is None and end is None:
        start = zone_for_place(location_label)
    start = start or end
    end = end or start
    return start, end
