"""Aviasales flight prices through the Travelpayouts Data API (PRD v4 6.6).

These are fares other travellers found recently, cached by Aviasales, not a live quote.
Every listing says so ("Recent price, check live") and links to Aviasales with the
affiliate marker, where the live fare is shown. Off while `travelpayouts_token` is empty.
"""

import logging
import threading
import time
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

import httpx

from app.core.config import get_settings
from app.services.providers import ListingQuery, NormalizedListing, ProviderRecord, registry

ATTRIBUTION = "Fares from Aviasales, found by other travellers recently. Check the live price before booking."
PRICE_LABEL = "Recent price, check live"
OTHER_DATES_LABEL = "Nearest date found, check live"
API = "https://api.travelpayouts.com/aviasales/v3/prices_for_dates"
PLACES = "https://autocomplete.travelpayouts.com/places2"
# Free reference lists (no token): airline names, airport names, cities and time zones.
DATA = "https://api.travelpayouts.com/data/en/{}.json"
LOGO = "https://pics.avs.io/120/120/{}@2x.png"

_places_cache: dict[str, list[dict]] = {}
log = logging.getLogger(__name__)


def iata(place: str | None, country: str | None = None) -> str | None:
    """City or airport name to an IATA code. Three capital letters pass through.

    Names are matched with care, because a name can also be another city's code: "Goa" is
    the code for Genoa, Italy. A row in the trip's country wins, then a row whose name is
    exactly the text typed, and only then the first suggestion.
    """
    if not place:
        return None
    text = place.strip()
    if len(text) == 3 and text.isalpha() and text.isupper():
        return text
    key = text.lower()
    if key not in _places_cache:
        resp = httpx.get(PLACES, params={"term": text, "locale": "en", "types[]": ["city", "airport"]}, timeout=6)
        resp.raise_for_status()
        _places_cache[key] = [r for r in (resp.json() or []) if r.get("code")]
    rows = _places_cache[key]
    if not rows:
        return None
    named = lambda r: str(r.get("name") or "").strip().lower() == key  # noqa: E731
    if country:
        local = [r for r in rows if str(r.get("country_code") or "").upper() == country.upper()]
        if local:
            return (next((r for r in local if named(r)), None) or local[0])["code"]
    return (next((r for r in rows if named(r) and r.get("type") == "city"), None) or next((r for r in rows if named(r)), None) or rows[0])["code"]


class _Reference:
    """Airline, airport and city names, loaded once per process in the background.

    A search never waits long for them: until they arrive, flights show codes only.
    """

    def __init__(self) -> None:
        self.airlines: dict[str, dict] = {}
        self.airports: dict[str, dict] = {}
        self.cities: dict[str, dict] = {}
        self._ready = threading.Event()
        self._started = False
        self._failed_at = 0.0
        self._lock = threading.Lock()

    def ensure(self, wait: float = 2.5) -> None:
        with self._lock:
            if not self._started and time.monotonic() - self._failed_at > 600:
                self._started = True
                threading.Thread(target=self._load, daemon=True).start()
        self._ready.wait(wait)

    def _load(self) -> None:
        try:
            for name, target in (("airlines", self.airlines), ("airports", self.airports), ("cities", self.cities)):
                resp = httpx.get(DATA.format(name), timeout=15)
                resp.raise_for_status()
                target.update({str(r["code"]).upper(): r for r in resp.json() or [] if r.get("code")})
        except Exception:  # noqa: BLE001 - names are a nicety; codes still work without them
            with self._lock:
                self._started = False  # try again after ten minutes
                self._failed_at = time.monotonic()
        finally:
            self._ready.set()

    def place(self, code: str | None) -> dict:
        """Name, city and time zone for an airport or city code; empty when unknown."""
        if not code:
            return {}
        airport = self.airports.get(code.upper()) or {}
        city = self.cities.get(str(airport.get("city_code") or code).upper()) or {}
        out = {
            "name": airport.get("name") or city.get("name"),
            "city": city.get("name"),
            "tz": airport.get("time_zone") or city.get("time_zone"),
            "is_airport": bool(airport),
        }
        return {k: v for k, v in out.items() if v not in (None, "")}


reference = _Reference()


def city_code(code: str) -> str:
    """The city an airport belongs to (LHR to LON), so fares to any of its airports count."""
    airport = reference.airports.get(code.upper()) or {}
    return str(airport.get("city_code") or code).upper()


def _arrive(start: datetime | None, minutes, tz: str | None) -> str | None:
    """Arrival as an ISO time in the destination's zone (the departure carries its own offset)."""
    if not start or not minutes:
        return None
    try:
        end = start + timedelta(minutes=int(minutes))
        return (end.astimezone(ZoneInfo(tz)) if tz and start.tzinfo else end).isoformat()
    except (ValueError, TypeError, KeyError):
        return None


def _when(value: str | None) -> datetime | None:
    try:
        return datetime.fromisoformat(value) if value else None
    except ValueError:
        return None


def external_id(row: dict) -> str:
    return "-".join(str(row.get(k) or "") for k in ("origin_airport", "destination_airport", "departure_at", "airline", "flight_number"))


def normalize(row: dict, currency: str) -> NormalizedListing | None:
    try:
        price = Decimal(str(row["price"]))
    except (KeyError, InvalidOperation, TypeError):
        return None
    origin, dest = row.get("origin_airport") or row.get("origin"), row.get("destination_airport") or row.get("destination")
    airline = row.get("airline") or ""
    stops = row.get("transfers")
    name = f"{origin} → {dest}" + (f" · {airline}{row.get('flight_number') or ''}" if airline else "")
    url = None
    if row.get("link"):
        marker = get_settings().travelpayouts_marker
        url = "https://www.aviasales.com" + row["link"] + (("&" if "?" in row["link"] else "?") + urlencode({"marker": marker}) if marker else "")
    start, back = _when(row.get("departure_at")), _when(row.get("return_at"))
    out_minutes = row.get("duration_to") or (row.get("duration") if not back else None)
    back_minutes = row.get("duration_back")
    here, there = reference.place(origin), reference.place(dest)
    carrier = reference.airlines.get(airline.upper()) if airline else None
    details = {
        "airline": airline or None,
        "airline_name": (carrier or {}).get("name"),
        "airline_lowcost": (carrier or {}).get("is_lowcost"),
        "airline_logo": LOGO.format(airline.upper()) if airline else None,
        "flight_number": row.get("flight_number"),
        "origin": origin,
        "destination": dest,
        "origin_name": here.get("name"),
        "origin_city": here.get("city"),
        "origin_tz": here.get("tz"),
        "destination_name": there.get("name"),
        "destination_city": there.get("city"),
        "destination_tz": there.get("tz"),
        "depart_at": row.get("departure_at"),
        "arrive_at": _arrive(start, out_minutes, there.get("tz")),
        "duration_out": out_minutes,
        "return_stops": row.get("return_transfers"),
        "return_depart_at": row.get("return_at"),
        "return_arrive_at": _arrive(back, back_minutes, here.get("tz")),
        "duration_back": back_minutes,
        "duration_total": row.get("duration"),
    }
    return NormalizedListing(
        provider="aviasales", external_id=external_id(row), name=name, category="flight",
        price_amount=price, price_currency=currency.upper(), price_basis="per_person",
        attribution=ATTRIBUTION, booking_url=url, availability="unverified",
        start_at=start, end_at=back,
        duration_minutes=out_minutes or row.get("duration"), stops=stops,
        price_label=PRICE_LABEL,
        details={k: v for k, v in details.items() if v is not None},
    )


def _nearest(rows: list[dict], wanted: date) -> list[dict]:
    """Fares from today on, the ones closest to the wanted date first."""
    today = datetime.now(UTC).date().isoformat()
    ahead = [r for r in rows if str(r.get("departure_at") or "")[:10] >= today]
    return sorted(ahead, key=lambda r: abs((date.fromisoformat(str(r["departure_at"])[:10]) - wanted).days))


class AviasalesLive:
    record = ProviderRecord(
        id="aviasales_live", name="Aviasales", category="flight", kind="live", needs_key="travelpayouts_token",
        cache_ttl=1800, attribution=ATTRIBUTION, price_label=PRICE_LABEL, image_policy="none",
    )

    def search(self, query: ListingQuery) -> list[NormalizedListing]:
        origin, dest = iata(query.origin), iata(query.destination or query.query, query.country)
        if not origin or not dest:
            return []
        currency = str(query.preferences.get("currency") or "USD").lower()
        params = {
            "origin": origin, "destination": dest, "currency": currency, "sorting": "price",
            "limit": 30, "unique": "false", "token": get_settings().travelpayouts_token or "",
        }
        # Months, not days: these are cached fares, and an exact day rarely has one.
        if query.start_date:
            params["departure_at"] = query.start_date.strftime("%Y-%m")
        if query.end_date:
            params["return_at"] = query.end_date.strftime("%Y-%m")
            params["one_way"] = "false"
        else:
            params["one_way"] = "true"
        reference.ensure()
        # Cached fares are thin, so widen step by step and stop at the first answer:
        # the exact months, then any return date, then city codes (LON, not LHR), then any date.
        tries = [params]
        if "return_at" in params:
            tries.append({k: v for k, v in params.items() if k != "return_at"})
        wide = {**tries[-1], "origin": city_code(origin), "destination": city_code(dest)}
        if (wide["origin"], wide["destination"]) != (origin, dest):
            tries.append(wide)
        if "departure_at" in params:
            tries.append({k: v for k, v in wide.items() if k != "departure_at"})
        cur, rows, other_dates = currency, [], False
        failure: httpx.HTTPError | None = None
        answered = False
        for step in tries:
            try:
                payload = self._get(step)
            except httpx.HTTPError as exc:
                failure = exc
                continue
            answered = True
            rows = payload.get("data") or []
            if "departure_at" in params and "departure_at" not in step:
                rows = _nearest(rows, query.start_date)
            if rows:
                cur = payload.get("currency") or currency
                other_dates = "departure_at" in params and "departure_at" not in step
                break
        if failure is not None and not answered:
            raise failure
        if not rows:
            log.info("aviasales: no cached fares for %s-%s (%s)", origin, dest, params.get("departure_at") or "any date")
        out = [x for x in (normalize(r, cur) for r in rows) if x]
        if other_dates:
            out = [replace(x, price_label=OTHER_DATES_LABEL, details={**x.details, "other_dates": True}) for x in out]
        return out

    @staticmethod
    def _get(params: dict) -> dict:
        resp = httpx.get(API, params=params, timeout=4)
        resp.raise_for_status()
        return resp.json()


registry.register(AviasalesLive())
