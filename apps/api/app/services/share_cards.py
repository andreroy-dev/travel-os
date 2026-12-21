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


# ---------- Milestone badges (GET /share-cards/milestone/{kind}) ----------

# Tier targets, inclusive (spec 5.3). Continents include the home continent, so bronze (2) is the first new one.
TIERS: dict[str, tuple[int, int, int]] = {
    "countries": (10, 25, 50),
    "daysAbroad": (100, 250, 500),
    "continents": (2, 4, 6),
}
TIER_NAMES = ("bronze", "silver", "gold")

# ISO alpha-2 -> continent (GeoNames convention: Türkiye, the Caucasus and Cyprus as in GeoNames; Antarctica counts).
_CONTINENT_CODES = {
    "Africa": "AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW "
    "MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW",
    "Antarctica": "AQ BV GS HM TF",
    "Asia": "AE AF AM AZ BD BH BN BT CC CN CX GE HK ID IL IN IO IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY "
    "NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE",
    "Europe": "AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD "
    "ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA",
    "North America": "AG AI AW BB BL BM BQ BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA PM PR "
    "SV SX TC TT US VC VG VI",
    "Oceania": "AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS",
    "South America": "AR BO BR CL CO EC FK GF GY PE PY SR UY VE",
}
CONTINENTS: dict[str, str] = {code: name for name, codes in _CONTINENT_CODES.items() for code in codes.split()}


def tier_progress(kind: str, value: int) -> dict:
    """Earned tiers for a value, the highest one (or None) and the next target (None after gold)."""
    targets = TIERS[kind]
    earned = [TIER_NAMES[i] for i, t in enumerate(targets) if value >= t]
    return {
        "tier": earned[-1] if earned else None,
        "tiersEarned": earned,
        "nextTarget": targets[len(earned)] if len(earned) < len(targets) else None,
    }


def _verified_spaces(session: Session, user_id, today: date) -> dict:
    ids = member_space_ids(session, user_id)
    if not ids:
        return {}
    return {
        s.id: s
        for s in session.scalars(select(TravelSpace).where(TravelSpace.id.in_(ids)))
        if s.start_date and s.end_date and s.start_date <= today and s.end_date >= s.start_date
    }


def days_abroad(session: Session, user_id, today: date | None = None) -> list[dict]:
    """Every day spent outside the home country on a verified trip up to today, oldest first: date, city, trip.

    A day is placed in the city of that night (the trip's last day in its last night's city). Overlapping
    trips count each calendar day once. Without a home country set, every day in a known country counts.
    """
    today = today or date.today()
    home = _home_country(session, user_id)
    spaces = _verified_spaces(session, user_id, today)
    if not spaces:
        return []
    by_space: dict = defaultdict(list)
    for city in session.scalars(
        select(TripCity).where(TripCity.travel_space_id.in_(list(spaces))).order_by(TripCity.position)
    ):
        by_space[city.travel_space_id].append(city)
    days: dict[date, dict] = {}
    for space in sorted(spaces.values(), key=lambda s: (s.start_date, str(s.id))):
        cities = [c for c in by_space.get(space.id, []) if (c.name or "").strip()]
        if not cities:
            continue
        layout = lay_out(space.start_date, space.end_date, cities)
        current = cities[0]
        day = space.start_date
        while day <= min(space.end_date, today):
            current = layout.get(day, current)
            code = (current.country_code or "").upper()
            if code and code != home and day not in days:
                days[day] = {"date": day, "city": current.name.strip(), "space_id": space.id}
            day += timedelta(days=1)
    return [days[d] for d in sorted(days)]


def continent_visits(session: Session, user_id, today: date | None = None) -> list[dict]:
    """Continents in first-visit order. The home continent comes first (it is where the person starts)."""
    home = _home_country(session, user_id)
    out: list[dict] = []
    seen: set[str] = set()
    if CONTINENTS.get(home):
        seen.add(CONTINENTS[home])
        out.append({"name": CONTINENTS[home], "date": None, "space_id": None})
    for visit in country_visits(session, user_id, today):
        name = CONTINENTS.get(visit["code"])
        if name and name not in seen:
            seen.add(name)
            out.append({"name": name, "date": visit["date"], "space_id": visit["space_id"]})
    return out


def _milestone_events(session: Session, user_id, kind: str, today: date | None) -> list[dict]:
    """Ordered events for a badge kind; the nth event is where the count reached n. Each has date, place, space_id."""
    if kind == "countries":
        return [
            {"date": v["date"], "place": country_name(v["code"]), "space_id": v["space_id"]}
            for v in country_visits(session, user_id, today)
        ]
    if kind == "continents":
        return [{"date": v["date"], "place": v["name"], "space_id": v["space_id"]} for v in continent_visits(session, user_id, today)]
    return [{"date": d["date"], "place": d["city"], "space_id": d["space_id"]} for d in days_abroad(session, user_id, today)]


def milestone_card(session: Session, user_id, kind: str, today: date | None = None) -> dict | None:
    """The allowlisted milestone badge card for the highest tier earned, or None when no tier is earned yet.

    earnedMonth and earnedPlace say when and where the highest tier was crossed: a country name (countries),
    a continent name (continents) or a city name (days abroad). Never anything finer than a city.
    """
    if kind not in TIERS:
        return None
    events = _milestone_events(session, user_id, kind, today)
    value = len(events)
    progress = tier_progress(kind, value)
    if progress["tier"] is None:
        return None
    crossed = events[TIERS[kind][len(progress["tiersEarned"]) - 1] - 1]
    when = crossed["date"]
    return {
        "kind": kind,
        "tier": progress["tier"],
        "value": value,
        "nextTarget": progress["nextTarget"],
        "earnedMonth": f"{MONTHS[when.month - 1]} {when.year}" if when else "",
        "earnedPlace": str(crossed["place"])[:80],
        "tiersEarned": list(progress["tiersEarned"]),
    }


def trip_milestones(session: Session, user_id, space_id, today: date | None = None) -> list[str]:
    """Badge kinds whose highest earned tier was crossed on this trip (powers the Badge entry point)."""
    kinds: list[str] = []
    for kind, targets in TIERS.items():
        events = _milestone_events(session, user_id, kind, today)
        earned = [t for t in targets if len(events) >= t]
        if earned and events[earned[-1] - 1]["space_id"] == space_id:
            kinds.append(kind)
    return kinds


def share_overview(session: Session, user_id, today: date | None = None) -> dict:
    """What Profile > Share lists: countries the person can make a New Country card for (first-visit
    order, home left out) and each badge with its earned tier, or null with the first tier to reach."""
    countries = [{"code": v["code"], "name": country_name(v["code"])} for v in country_visits(session, user_id, today)]
    badges = []
    for kind, targets in TIERS.items():
        value = len(_milestone_events(session, user_id, kind, today))
        progress = tier_progress(kind, value)
        badges.append({"kind": kind, "tier": progress["tier"], "value": value, "firstTarget": targets[0]})
    return {"countries": countries, "badges": badges}


# ---------- Travel Wrapped (GET /share-cards/wrapped/{year}) ----------

WRAPPED_FIRST_YEAR = 2000
# The current year's Wrapped opens on this day (month, day); past years are open all year.
WRAPPED_OPENS = (12, 1)
TRANSPORT = (BookingCategory.flight, BookingCategory.train, BookingCategory.bus, BookingCategory.ferry)
DAY_STARTS = (
    BookingCategory.flight, BookingCategory.train, BookingCategory.bus, BookingCategory.ferry,
    BookingCategory.activity, BookingCategory.transfer, BookingCategory.car_rental, BookingCategory.cruise,
)
EARLY_HOUR = 10


def wrapped_available(year: int, today: date) -> bool:
    """Past years are open all year; the current year from 1 December; never the future."""
    if year < WRAPPED_FIRST_YEAR or year > today.year:
        return False
    return year < today.year or (today.month, today.day) >= WRAPPED_OPENS


def _band(position: float, low: str, mid: str, high: str) -> str:
    return high if position >= 0.6 else low if position <= 0.4 else mid


def personality(stats: dict) -> dict:
    """The first matching personality (spec 5.3), a line of two facts, and three trait positions (0-1).

    `stats`: nightsPerCity (float), cities, countries, trips, shortTrips (trips of 3 days or less),
    avgTripKm, rail, flights, segments (transport legs), earlyShare (share of day starts before 10:00, or None).
    Nothing here reads anything finer than a city, a count or a category.
    """
    npc, cities, rail, flights = stats["nightsPerCity"], stats["cities"], stats["rail"], stats["flights"]
    segments = stats["segments"]
    rail_share = rail / segments if segments else 0.0
    if rail and rail > flights:
        transport = f"trains over flights {rail} to {flights}"
    elif flights and flights > rail:
        transport = f"{flights} flight{'s' if flights != 1 else ''}"
    else:
        transport = f"{cities} cit{'ies' if cities != 1 else 'y'}"
    per_city = f"{npc:.1f} nights per city"
    if npc >= 3:
        name, line = "The Slow Explorer", f"{per_city} · {transport}"
    elif npc < 1.8 and cities >= 6:
        name, line = "The City Hopper", f"{cities} cities · {per_city}"
    elif stats["shortTrips"] >= 3:
        name, line = "The Weekender", f"{stats['shortTrips']} trips of 3 days or less · {stats['trips']} trips in all"
    elif stats["avgTripKm"] >= 8000:
        name, line = "The Long Hauler", f"{stats['avgTripKm']:,} km per trip · {stats['countries']} countries"
    elif segments and rail_share >= 0.6:
        name, line = "The Rail Romantic", f"{round(rail_share * 100)}% of journeys by rail · {transport}"
    else:
        name, line = "The Curious Traveller", f"{stats['countries']} countries · {cities} cities"

    # 1 night per city reads Fast (0), 4 or more read Slow (1), so every Slow Explorer (3+) sits on the Slow side.
    pace = round(min(max((npc - 1) / 3, 0.0), 1.0), 2)
    around = round(rail / (rail + flights), 2) if rail + flights else 0.5
    early = round(stats["earlyShare"], 2) if stats["earlyShare"] is not None else 0.5
    return {
        "name": name,
        "line": line,
        "traits": [
            {"label": "Pace", "value": _band(pace, "Fast", "Steady", "Slow"), "position": pace},
            {"label": "Getting around", "value": _band(around, "Fly-first", "Mixed", "Rail-first"), "position": around},
            {"label": "Days out", "value": _band(early, "Late starts", "Mixed", "Early starts"), "position": early},
        ],
    }


def _local_hour(when, zone: str | None) -> int:
    from zoneinfo import ZoneInfo

    if when.tzinfo is None:
        return when.hour
    try:
        return when.astimezone(ZoneInfo(zone)).hour if zone else when.hour
    except (KeyError, ValueError):
        return when.hour


def wrapped_card(session: Session, user_id, year: int, today: date | None = None) -> dict | None:
    """The allowlisted Wrapped data for one calendar year, or None when it is not open or there is nothing to show.

    Only verified trips (both dates set) that have started count; drafts and future trips never do. Days are
    split by date, so a trip over New Year counts only its days in this year, and days in the home country
    are left out. Photo ids are the person's own Memories photos from that year's trips.
    """
    from app.models.memories import MemoryPhoto

    today = today or date.today()
    if not wrapped_available(year, today):
        return None
    first, last = date(year, 1, 1), min(date(year, 12, 31), today)
    home = _home_country(session, user_id)
    spaces = {
        sid: s for sid, s in _verified_spaces(session, user_id, today).items()
        if s.start_date <= last and s.end_date >= first
    }
    if not spaces:
        return None
    by_space: dict = defaultdict(list)
    for city in session.scalars(
        select(TripCity).where(TripCity.travel_space_id.in_(list(spaces))).order_by(TripCity.position)
    ):
        by_space[city.travel_space_id].append(city)

    days: dict[date, tuple] = {}  # day -> (space id, city row)
    nights = 0
    stays: set = set()
    trip_days: dict = defaultdict(int)
    trip_km: dict = {}
    short_trips = 0
    for space in sorted(spaces.values(), key=lambda s: (s.start_date, str(s.id))):
        cities = [c for c in by_space.get(space.id, []) if (c.name or "").strip()]
        if not cities:
            continue
        layout = lay_out(space.start_date, space.end_date, cities)
        current = cities[0]
        day = space.start_date
        counted = False
        while day <= min(space.end_date, last):
            current = layout.get(day, current)
            code = (current.country_code or "").upper()
            if day >= first and code and code != home and day not in days:
                days[day] = (space.id, current)
                trip_days[space.id] += 1
                stays.add(id(current))
                counted = True
                if day < space.end_date:
                    nights += 1
            day += timedelta(days=1)
        if counted:
            if (space.end_date - space.start_date).days + 1 <= 3:
                short_trips += 1
            points = [centroid(c.name.strip(), c.country_code) for c in cities]
            trip_km[space.id] = route_km([{"lat": p[0], "lon": p[1]} if p else {"lat": None} for p in points])
    if not days:
        return None

    per_month = [0] * 12
    country_days: dict[str, list] = defaultdict(lambda: [0, first])
    city_keys: set = set()
    for day, (_, city) in days.items():
        per_month[day.month - 1] += 1
        code = city.country_code.upper()
        entry = country_days[code]
        entry[0] += 1
        entry[1] = max(entry[1], day)
        city_keys.add((norm(city.name), code))
    ranked = sorted(country_days.items(), key=lambda kv: (-kv[1][0], -kv[1][1].toordinal(), kv[0]))
    counted_ids = list(trip_days)

    rail = flights = segments = early = starts = 0
    for booking in session.scalars(
        select(Booking).where(
            Booking.travel_space_id.in_(counted_ids),
            Booking.status != BookingStatus.cancelled,
            Booking.category.in_(DAY_STARTS),
        )
    ):
        if booking.starts_at is not None and booking.starts_at.year != year:
            continue
        if booking.category in TRANSPORT:
            segments += 1
            rail += booking.category == BookingCategory.train
            flights += booking.category == BookingCategory.flight
        if booking.starts_at is not None:
            starts += 1
            early += _local_hour(booking.starts_at, booking.timezone) < EARLY_HOUR

    stats = {
        "nightsPerCity": nights / len(stays) if stays else 0.0,
        "cities": len(city_keys),
        "countries": len(country_days),
        "trips": len(counted_ids),
        "shortTrips": short_trips,
        "avgTripKm": round(sum(trip_km.values()) / len(trip_km)) if trip_km else 0,
        "rail": rail,
        "flights": flights,
        "segments": segments,
        "earlyShare": early / starts if starts else None,
    }

    # Photos: the person's own Memories photos from this year's trips, oldest first.
    photos = [
        p for p in session.scalars(
            select(MemoryPhoto).where(MemoryPhoto.user_id == user_id, MemoryPhoto.travel_space_id.in_(counted_ids))
        )
        if p.taken_on is None or first <= p.taken_on <= last
    ]
    photos.sort(key=lambda p: (p.taken_on or first, str(p.id)))
    top_trip = max(counted_ids, key=lambda sid: (trip_days[sid], spaces[sid].start_date))
    top_code = ranked[0][0]
    busiest = max(range(12), key=lambda m: (per_month[m], -m))

    def pick(test) -> str | None:
        return next((str(p.id) for p in photos if test(p)), None)

    def in_country(p) -> bool:
        hit = days.get(p.taken_on) if p.taken_on else None
        return bool(hit) and hit[0] == p.travel_space_id and hit[1].country_code.upper() == top_code

    latest = str(photos[-1].id) if photos else None
    return {
        "year": year,
        "countries": stats["countries"],
        "cities": stats["cities"],
        "daysAway": len(days),
        "trips": stats["trips"],
        "topDestinations": [
            {"countryCode": code, "countryName": country_name(code), "days": entry[0]} for code, entry in ranked[:5]
        ],
        "daysPerMonth": per_month,
        "personality": personality(stats),
        "photos": {
            "totals": pick(lambda p: p.travel_space_id == top_trip),
            "topDestination": pick(in_country),
            "busiestMonth": pick(lambda p: p.taken_on is not None and p.taken_on.month == busiest + 1),
            # No view counts are kept, so the personality card uses the year's latest photo.
            "personality": latest,
        },
    }
