"""Google Places (New) text search for places to see and eat (PRD v4 6.6).

Off unless `google_places_enabled` is true and `google_places_api_key` is set (no Google bill by
default; Apple Maps is the place search, see apple_maps.py). Photos are not fetched: a photo URL needs the
key, which must never reach the phone (image_policy "none"). Results link to Google Maps.
"""

import httpx

from app.core.config import get_settings
from app.services.providers import ListingQuery, NormalizedListing, ProviderRecord, registry

ATTRIBUTION = "Places from Google Maps."
URL = "https://places.googleapis.com/v1/places:searchText"
FIELDS = ",".join(
    f"places.{f}" for f in (
        "id", "displayName", "formattedAddress", "location", "rating", "userRatingCount",
        "priceLevel", "googleMapsUri", "primaryTypeDisplayName", "editorialSummary",
    )
)
PRICE_LEVEL = {
    "PRICE_LEVEL_FREE": 0, "PRICE_LEVEL_INEXPENSIVE": 1, "PRICE_LEVEL_MODERATE": 2,
    "PRICE_LEVEL_EXPENSIVE": 3, "PRICE_LEVEL_VERY_EXPENSIVE": 4,
}


def normalize(place: dict) -> NormalizedListing | None:
    pid, name = place.get("id"), (place.get("displayName") or {}).get("text")
    if not pid or not name:
        return None
    loc = place.get("location") or {}
    kind = (place.get("primaryTypeDisplayName") or {}).get("text")
    return NormalizedListing(
        provider="google_places", external_id=pid, name=name, category="place",
        description=(place.get("editorialSummary") or {}).get("text"),
        latitude=loc.get("latitude"), longitude=loc.get("longitude"),
        rating=place.get("rating"), review_count=place.get("userRatingCount"), rating_source="Google",
        attribution=ATTRIBUTION, address=place.get("formattedAddress"), booking_url=place.get("googleMapsUri"),
        price_level=PRICE_LEVEL.get(place.get("priceLevel") or ""),
        details={"type": kind} if kind else {},
    )


class GooglePlacesLive:
    record = ProviderRecord(
        id="google_places", name="Google Maps", category="place", kind="live", needs_key="google_places_api_key",
        needs_flag="google_places_enabled", cache_ttl=86400, attribution=ATTRIBUTION, image_policy="none",
    )

    def search(self, query: ListingQuery) -> list[NormalizedListing]:
        place = (query.destination or "").strip()
        term = query.query.strip()
        if query.category == "activity" and place and (not term or term.lower() == place.lower()):
            text = f"things to do in {place}"
        elif term and place and term.lower() != place.lower():
            text = f"{term} in {place}"
        else:
            text = term or place
        if not text:
            return []
        body: dict = {"textQuery": text, "maxResultCount": 15}
        if query.latitude is not None and query.longitude is not None:
            body["locationBias"] = {"circle": {"center": {"latitude": query.latitude, "longitude": query.longitude}, "radius": 15000.0}}
        resp = httpx.post(
            URL, json=body, timeout=8,
            headers={"X-Goog-Api-Key": get_settings().google_places_api_key or "", "X-Goog-FieldMask": FIELDS},
        )
        resp.raise_for_status()
        return [x for x in (normalize(p) for p in resp.json().get("places") or []) if x]


registry.register(GooglePlacesLive())
