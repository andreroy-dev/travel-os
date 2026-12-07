"""LiteAPI live provider for stays (PRD v4 6.6, live phase).

Searches live room rates for a city and dates, and hands the booking off to LiteAPI's
hosted white-label page (`liteapi_booking_domain`); Travel OS never takes payment. Off
while `liteapi_api_key` is empty. Parsing is defensive: a field that is missing becomes
None, never a made-up value. Field names follow LiteAPI v3 documentation and should be
checked against a real sandbox response once a key exists.
"""

from decimal import Decimal, InvalidOperation
from urllib.parse import urlencode

import httpx

from app.core.config import get_settings
from app.services.providers import ListingQuery, NormalizedListing, ProviderRecord, registry

ATTRIBUTION = "Live rate. The final price is confirmed on the booking page."


def _money(value) -> Decimal | None:
    try:
        return Decimal(str(value)) if value is not None else None
    except InvalidOperation:
        return None


def _cheapest(entry: dict) -> tuple[Decimal | None, str | None, bool | None, str | None]:
    """Lowest total across the hotel's room offers: (amount, currency, refundable, room name)."""
    best: tuple[Decimal | None, str | None, bool | None, str | None] = (None, None, None, None)
    for room in entry.get("roomTypes") or []:
        offer = room.get("offerRetailRate") or {}
        amount, currency = _money(offer.get("amount")), offer.get("currency")
        rates = room.get("rates") or []
        first = rates[0] if rates else {}
        if amount is None:
            total = ((first.get("retailRate") or {}).get("total") or [{}])[0]
            amount, currency = _money(total.get("amount")), total.get("currency")
        if amount is None:
            continue
        tag = (first.get("cancellationPolicies") or {}).get("refundableTag")
        refundable = True if tag == "RFN" else False if tag == "NRFN" else None
        if best[0] is None or amount < best[0]:
            best = (amount, currency, refundable, first.get("name"))
    return best


def _rooms(entry: dict, limit: int = 5) -> list[dict]:
    """Each room offer as name, total, currency and refundable, cheapest first (B6 room types)."""
    rooms: list[dict] = []
    for room in entry.get("roomTypes") or []:
        rates = room.get("rates") or []
        first = rates[0] if rates else {}
        offer = room.get("offerRetailRate") or {}
        amount, currency = _money(offer.get("amount")), offer.get("currency")
        if amount is None:
            total = ((first.get("retailRate") or {}).get("total") or [{}])[0]
            amount, currency = _money(total.get("amount")), total.get("currency")
        if amount is None:
            continue
        tag = (first.get("cancellationPolicies") or {}).get("refundableTag")
        rooms.append({
            "name": first.get("name") or room.get("name") or "Room",
            "amount": str(amount), "currency": currency,
            "refundable": True if tag == "RFN" else False if tag == "NRFN" else None,
            "board": first.get("boardName"),
        })
    rooms.sort(key=lambda r: Decimal(r["amount"]))
    return rooms[:limit]


def _booking_com(name: str, city: str | None, query: ListingQuery) -> str:
    """Without a white-label site, the hotel opens on Booking.com with the dates filled in."""
    from app.services.provider_links import affiliate

    params: dict = {"ss": ", ".join(x for x in (name, city) if x), "group_adults": max(1, query.guests), "no_rooms": max(1, query.rooms)}
    if query.start_date and query.end_date:
        params.update({"checkin": query.start_date.isoformat(), "checkout": query.end_date.isoformat()})
    if get_settings().booking_affiliate_id:
        params["aid"] = get_settings().booking_affiliate_id
    return affiliate("booking", "https://www.booking.com/searchresults.html?" + urlencode(params))[0]


def booking_url(hotel_id: str, query: ListingQuery) -> str | None:
    domain = get_settings().liteapi_booking_domain
    if not domain or not query.start_date or not query.end_date:
        return None
    params = {
        "checkin": query.start_date.isoformat(), "checkout": query.end_date.isoformat(),
        "adults": max(1, query.guests), "rooms": max(1, query.rooms),
    }
    return f"https://{domain.strip('/')}/hotels/{hotel_id}?{urlencode(params)}"


def normalize(entry: dict, hotel: dict, query: ListingQuery) -> NormalizedListing | None:
    hotel_id = entry.get("hotelId") or hotel.get("id")
    name = hotel.get("name") or entry.get("name")
    if not hotel_id or not name:
        return None
    amount, currency, refundable, room = _cheapest(entry)
    photo = hotel.get("main_photo") or hotel.get("thumbnail")
    nights = (query.end_date - query.start_date).days if query.start_date and query.end_date else None
    return NormalizedListing(
        provider="liteapi", external_id=str(hotel_id), name=name, category="stay",
        description=hotel.get("hotelDescription"),
        latitude=hotel.get("latitude"), longitude=hotel.get("longitude"),
        price_amount=amount, price_currency=currency, price_basis="total",
        rating=hotel.get("rating"), review_count=hotel.get("reviewCount") or hotel.get("review_count"), rating_source="Guest reviews",
        images=(photo,) if photo else (), attribution=ATTRIBUTION, refundable=refundable,
        address=hotel.get("address"), booking_url=booking_url(str(hotel_id), query) or _booking_com(name, hotel.get("city_name") or hotel.get("city"), query),
        availability="available" if amount is not None else "unverified",
        details={k: v for k, v in {"room": room, "nights": nights, "stars": hotel.get("stars"), "rooms": _rooms(entry) or None}.items() if v is not None},
    )


_place_cache: dict[str, str | None] = {}


def place_id(text: str) -> str | None:
    """Free text ("Lisbon") to a LiteAPI place id, so a city needs no country code."""
    key = text.strip().lower()
    if not key:
        return None
    if key not in _place_cache:
        settings = get_settings()
        try:
            resp = httpx.get(
                f"{settings.liteapi_base_url}/data/places", params={"textQuery": text.strip()},
                headers={"X-API-Key": settings.liteapi_api_key or "", "accept": "application/json"}, timeout=6,
            )
            resp.raise_for_status()
            rows = resp.json().get("data") or []
        except (httpx.HTTPError, ValueError):
            return None  # not cached: the next search tries again; the caller falls back to city + country
        _place_cache[key] = rows[0].get("placeId") if rows else None
    return _place_cache[key]


class LiteApiLive:
    record = ProviderRecord(
        id="liteapi", name="Live hotel rates", category="stay", kind="live", needs_key="liteapi_api_key",
        cache_ttl=900, attribution=ATTRIBUTION, booking_mode="handoff",
    )

    def _rates(self, query: ListingQuery, extra: dict) -> list[NormalizedListing]:
        if not query.start_date or not query.end_date:
            return []  # live rates need dates; the link cards cover open searches
        settings = get_settings()
        currency = str(query.preferences.get("currency") or "USD").upper()
        body = {
            "checkin": query.start_date.isoformat(), "checkout": query.end_date.isoformat(),
            "currency": currency, "guestNationality": str(query.preferences.get("nationality") or "US").upper(),
            "occupancies": [{"adults": max(1, query.guests)} for _ in range(max(1, query.rooms))],
            "includeHotelData": True, "limit": 20, "timeout": 8, **extra,
        }
        resp = httpx.post(
            f"{settings.liteapi_base_url}/hotels/rates", json=body,
            headers={"X-API-Key": settings.liteapi_api_key or "", "accept": "application/json"}, timeout=12,
        )
        resp.raise_for_status()
        payload = resp.json()
        hotels = {h.get("id"): h for h in payload.get("hotels") or []}
        out = []
        for entry in payload.get("data") or []:
            item = normalize(entry, hotels.get(entry.get("hotelId")) or {}, query)
            if item:
                out.append(item)
        return out

    def search(self, query: ListingQuery) -> list[NormalizedListing]:
        city = (query.destination or query.query).strip()
        if query.latitude is not None and query.longitude is not None:
            return self._rates(query, {"latitude": query.latitude, "longitude": query.longitude, "radius": 10000})
        if not city or not query.start_date or not query.end_date:
            return []
        found = place_id(city)
        if found:
            return self._rates(query, {"placeId": found})
        if not query.country:
            return []
        return self._rates(query, {"cityName": city, "countryCode": query.country.upper()})

    def lookup(self, external_id: str, query: ListingQuery) -> NormalizedListing | None:
        found = self._rates(query, {"hotelIds": [external_id]})
        return next((x for x in found if x.external_id == external_id), None)


registry.register(LiteApiLive())
