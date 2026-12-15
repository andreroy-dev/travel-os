"""Viator live provider for activities (PRD v4 A7).

Uses the Partner API free-text search with the affiliate key (`exp-api-key`). Off while
`viator_api_key` is empty. Response parsing is defensive: a missing field becomes None,
never a made-up value. Field names follow Viator's v2 documentation as recalled and must
be checked against a real response once a key exists.
"""

from decimal import Decimal, InvalidOperation

import httpx

from app.core.config import get_settings
from app.services.providers import ListingQuery, NormalizedListing, ProviderRecord, registry

ATTRIBUTION = "Tours and prices from Viator. Prices are indicative and confirmed on Viator."


def _images(item: dict, limit: int = 8) -> tuple[str, ...]:
    """One URL per product photo: the smallest variant at least 400px wide, else the largest."""
    out: list[str] = []
    for img in item.get("images") or []:
        variants = sorted(img.get("variants") or [], key=lambda v: v.get("width") or 0)
        url = next((v["url"] for v in variants if (v.get("width") or 0) >= 400 and v.get("url")), None)
        url = url or (variants[-1].get("url") if variants else None)
        if url and url not in out:
            out.append(url)
        if len(out) >= limit:
            break
    return tuple(out)


def _price(item: dict) -> Decimal | None:
    value = ((item.get("pricing") or {}).get("summary") or {}).get("fromPrice")
    try:
        return Decimal(str(value)) if value is not None else None
    except InvalidOperation:
        return None


def normalize(item: dict, currency: str) -> NormalizedListing | None:
    code, title = item.get("productCode"), item.get("title")
    if not code or not title:
        return None
    reviews = item.get("reviews") or {}
    # Viator states the currency it priced in (`pricing.currency`); trust it over the one we asked for.
    currency = str((item.get("pricing") or {}).get("currency") or currency).upper()
    return NormalizedListing(
        provider="viator", external_id=str(code), name=title, category="activity",
        description=item.get("description"),
        price_amount=_price(item), price_currency=currency if _price(item) is not None else None,
        price_basis="per_person",
        rating=reviews.get("combinedAverageRating"), review_count=reviews.get("totalReviews"),
        rating_source="Viator", images=_images(item), attribution=ATTRIBUTION,
        booking_url=item.get("productUrl"),
    )


class ViatorLive:
    record = ProviderRecord(
        id="viator_live", name="Viator", category="activity", kind="live",
        needs_key="viator_api_key", cache_ttl=1800, attribution=ATTRIBUTION,
    )

    def search(self, query: ListingQuery) -> list[NormalizedListing]:
        term = (query.destination or query.query).strip()
        if not term:
            return []
        settings = get_settings()
        currency = str(query.preferences.get("currency") or "USD").upper()
        body = {
            "searchTerm": term,
            "searchTypes": [{"searchType": "PRODUCTS", "pagination": {"start": 1, "count": 30}}],
            "currency": currency,
        }
        headers = {
            "exp-api-key": settings.viator_api_key or "",
            "Accept": "application/json;version=2.0",
            "Accept-Language": "en-US",
            "Content-Type": "application/json",
        }
        resp = httpx.post(f"{settings.viator_base_url}/search/freetext", json=body, headers=headers, timeout=8)
        resp.raise_for_status()
        results = ((resp.json().get("products") or {}).get("results")) or []
        return [x for x in (normalize(r, currency) for r in results) if x]


registry.register(ViatorLive())
