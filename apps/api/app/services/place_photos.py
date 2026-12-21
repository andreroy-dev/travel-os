"""Google's photos of a place, kept inside Google's free monthly allowance (docs/DISCOVER_COSTS.md 4.3).

The key never reaches the phone. The phone gets short-lived photo URLs on googleusercontent.com
with the author credits Google requires, a Google Maps link and a Street View link. Nothing is
stored except a monthly count of billable calls (`provider_usage`), which stops further calls
once a cap is reached so the bill stays at $0.
"""

from dataclasses import dataclass, field
from datetime import UTC, datetime
from urllib.parse import quote, urlencode

import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.usage import ProviderUsage

SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"
MEDIA_URL = "https://places.googleapis.com/v1/{name}/media"
FIELDS = "places.id,places.displayName,places.googleMapsUri,places.photos"
LOOKUP_METER = "google_text_search_pro"
PHOTO_METER = "google_place_photos"
ATTRIBUTION = "Photos from Google"
MAX_WIDTH = 1200


@dataclass
class PlacePhotos:
    name: str
    place_id: str | None = None
    google_maps_url: str = ""
    street_view_url: str = ""
    street_view_embed_url: str | None = None
    photos: list[dict] = field(default_factory=list)
    photos_total: int = 0
    # Why fewer photos than Google has, in words the phone can show: "no_key", "cap", "not_found", "error".
    limited: str | None = None
    attribution: str = ATTRIBUTION


def month_key(now: datetime | None = None) -> str:
    return (now or datetime.now(UTC)).strftime("%Y-%m")


def used(session: Session, meter: str, now: datetime | None = None) -> int:
    row = session.get(ProviderUsage, (meter, month_key(now)))
    return row.units if row else 0


def reserve(session: Session, meter: str, wanted: int, cap: int, now: datetime | None = None) -> int:
    """Count up to `wanted` billable calls this month without passing `cap`; returns how many may run."""
    key = (meter, month_key(now))
    row = session.get(ProviderUsage, key, with_for_update=True)
    if row is None:
        row = ProviderUsage(meter=key[0], month=key[1], units=0)
        session.add(row)
    allowed = max(0, min(wanted, cap - row.units))
    row.units += allowed
    session.commit()
    return allowed


def maps_links(name: str, lat: float, lng: float, place_id: str | None) -> tuple[str, str]:
    search = {"api": "1", "query": name or f"{lat},{lng}"}
    if place_id:
        search["query_place_id"] = place_id
    maps = "https://www.google.com/maps/search/?" + urlencode(search)
    pano = "https://www.google.com/maps/@?" + urlencode({"api": "1", "map_action": "pano", "viewpoint": f"{lat},{lng}"})
    return maps, pano


def embed_url(lat: float, lng: float) -> str | None:
    key = get_settings().google_maps_embed_key
    if not key:
        return None
    return "https://www.google.com/maps/embed/v1/streetview?" + urlencode({"key": key, "location": f"{lat},{lng}", "fov": "90"})


def _credits(photo: dict) -> list[dict]:
    return [
        {"name": a.get("displayName") or "Google user", "uri": a.get("uri")}
        for a in photo.get("authorAttributions") or []
    ]


def find(session: Session, name: str, lat: float, lng: float, client: httpx.Client | None = None) -> PlacePhotos:
    settings = get_settings()
    maps, pano = maps_links(name, lat, lng, None)
    out = PlacePhotos(name=name, google_maps_url=maps, street_view_url=pano, street_view_embed_url=embed_url(lat, lng))
    key = settings.google_places_api_key
    if not key or not settings.google_places_enabled:
        out.limited = "no_key"
        return out
    if reserve(session, LOOKUP_METER, 1, settings.google_photo_lookups_monthly_cap) == 0:
        out.limited = "cap"
        return out
    http = client or httpx.Client(timeout=8)
    headers = {"X-Goog-Api-Key": key}
    try:
        body = {
            "textQuery": name,
            "maxResultCount": 1,
            "locationBias": {"circle": {"center": {"latitude": lat, "longitude": lng}, "radius": 300.0}},
        }
        resp = http.post(SEARCH_URL, json=body, headers={**headers, "X-Goog-FieldMask": FIELDS})
        resp.raise_for_status()
        places = resp.json().get("places") or []
        if not places:
            out.limited = "not_found"
            return out
        place = places[0]
        out.place_id = place.get("id")
        out.name = (place.get("displayName") or {}).get("text") or name
        out.google_maps_url = place.get("googleMapsUri") or maps_links(out.name, lat, lng, out.place_id)[0]
        photos = place.get("photos") or []
        out.photos_total = len(photos)
        wanted = min(len(photos), max(0, settings.google_photos_per_place))
        allowed = reserve(session, PHOTO_METER, wanted, settings.google_photos_monthly_cap) if wanted else 0
        if allowed < wanted:
            out.limited = "cap"
        for photo in photos[:allowed]:
            media = http.get(
                MEDIA_URL.format(name=quote(photo["name"], safe="/")),
                params={"maxWidthPx": MAX_WIDTH, "skipHttpRedirect": "true"},
                headers=headers,
            )
            media.raise_for_status()
            uri = media.json().get("photoUri")
            if uri:
                out.photos.append({
                    "url": uri,
                    "width": photo.get("widthPx"),
                    "height": photo.get("heightPx"),
                    "authors": _credits(photo),
                })
    except (httpx.HTTPError, KeyError, ValueError):
        out.limited = out.limited or "error"
    finally:
        if client is None:
            http.close()
    return out
