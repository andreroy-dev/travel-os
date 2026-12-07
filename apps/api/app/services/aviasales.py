"""Aviasales flight prices through the Travelpayouts Data API (PRD v4 6.6).

These are fares other travellers found recently, cached by Aviasales, not a live quote.
Every listing says so ("Recent price, check live") and links to Aviasales with the
affiliate marker, where the live fare is shown. Off while `travelpayouts_token` is empty.
"""

from datetime import datetime
from decimal import Decimal, InvalidOperation
from urllib.parse import urlencode

import httpx

from app.core.config import get_settings
from app.services.providers import ListingQuery, NormalizedListing, ProviderRecord, registry

ATTRIBUTION = "Fares from Aviasales, found by other travellers recently. Check the live price before booking."
PRICE_LABEL = "Recent price, check live"
API = "https://api.travelpayouts.com/aviasales/v3/prices_for_dates"
PLACES = "https://autocomplete.travelpayouts.com/places2"

_places_cache: dict[str, list[dict]] = {}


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
    return NormalizedListing(
        provider="aviasales", external_id=external_id(row), name=name, category="flight",
        price_amount=price, price_currency=currency.upper(), price_basis="per_person",
        attribution=ATTRIBUTION, booking_url=url, availability="unverified",
        start_at=_when(row.get("departure_at")), end_at=_when(row.get("return_at")),
        duration_minutes=row.get("duration_to") or row.get("duration"), stops=stops,
        price_label=PRICE_LABEL,
        details={k: v for k, v in {"airline": airline or None, "flight_number": row.get("flight_number"), "return_stops": row.get("return_transfers"), "origin": origin, "destination": dest}.items() if v is not None},
    )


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
        payload = self._get(params)
        if not payload.get("data") and "return_at" in params:
            # Few travellers searched this exact pair of months: any return date still beats nothing.
            payload = self._get({k: v for k, v in params.items() if k != "return_at"})
        cur = payload.get("currency") or currency
        return [x for x in (normalize(r, cur) for r in payload.get("data") or []) if x]

    @staticmethod
    def _get(params: dict) -> dict:
        resp = httpx.get(API, params=params, timeout=8)
        resp.raise_for_status()
        return resp.json()


registry.register(AviasalesLive())
