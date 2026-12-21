"""Apple Maps Server API place search (free up to 25,000 calls a day).

Off until `apple_maps_team_id`, `apple_maps_key_id` and `apple_maps_private_key` are all set. The
server signs a short JWT with the Maps private key (ES256), swaps it at /v1/token for an access
token, caches that until shortly before it expires, and calls /v1/search. Apple returns no photos,
so listings carry `images=()`; free photos come from place_media.py. Results link to Apple Maps.
"""

import hashlib
import threading
import time
from urllib.parse import urlencode

import httpx
import jwt

from app.core.config import get_settings
from app.services.providers import ListingQuery, NormalizedListing, ProviderRecord, registry

ATTRIBUTION = "Places from Apple Maps."
BASE = "https://maps-api.apple.com/v1"
_token: dict = {"value": None, "until": 0.0}
_lock = threading.Lock()


def configured() -> bool:
    s = get_settings()
    return bool(s.apple_maps_team_id and s.apple_maps_key_id and s.apple_maps_private_key)


def _auth_jwt(now: float | None = None) -> str:
    s = get_settings()
    now = int(now or time.time())
    key = (s.apple_maps_private_key or "").replace("\\n", "\n")
    return jwt.encode({"iss": s.apple_maps_team_id, "iat": now, "exp": now + 1800}, key, algorithm="ES256",
                      headers={"kid": s.apple_maps_key_id, "typ": "JWT"})


def access_token(client: httpx.Client | None = None) -> str:
    """A Maps access token, reused until a minute before it expires."""
    with _lock:
        if _token["value"] and _token["until"] > time.time():
            return _token["value"]
        http = client or httpx
        resp = http.get(f"{BASE}/token", headers={"Authorization": f"Bearer {_auth_jwt()}"}, timeout=8)
        resp.raise_for_status()
        body = resp.json()
        _token["value"] = body["accessToken"]
        _token["until"] = time.time() + max(60, int(body.get("expiresInSeconds") or 1800) - 60)
        return _token["value"]


def reset_token() -> None:
    _token["value"], _token["until"] = None, 0.0


def maps_url(name: str, lat: float | None, lng: float | None) -> str:
    params = {"q": name}
    if lat is not None and lng is not None:
        params["ll"] = f"{lat},{lng}"
    return "https://maps.apple.com/?" + urlencode(params)


def normalize(place: dict) -> NormalizedListing | None:
    name = place.get("name")
    coord = place.get("coordinate") or {}
    lat, lng = coord.get("latitude"), coord.get("longitude")
    if not name:
        return None
    pid = place.get("id") or hashlib.sha1(f"{name}|{lat}|{lng}".encode()).hexdigest()[:20]
    kind = place.get("poiCategory")
    return NormalizedListing(
        provider="apple_maps", external_id=str(pid), name=name, category="place",
        latitude=lat, longitude=lng, attribution=ATTRIBUTION,
        address=", ".join(place.get("formattedAddressLines") or []) or None,
        booking_url=maps_url(name, lat, lng), images=(),
        details={"type": kind} if kind else {},
    )


def geocode(text: str, near: tuple[float, float] | None = None) -> tuple[float, float] | None:
    """Coordinates for an address or place name from Apple's free Server API search, or None.

    Returns None (never raises) when Apple Maps isn't configured, the call fails or nothing matches.
    """
    text = (text or "").strip()
    if not text or not configured():
        return None
    params: dict = {"q": text, "limit": "1"}
    if near is not None:
        params["searchLocation"] = f"{near[0]},{near[1]}"
    try:
        resp = httpx.get(f"{BASE}/search", params=params, timeout=6,
                         headers={"Authorization": f"Bearer {access_token()}"})
        if resp.status_code == 401:
            reset_token()
            resp = httpx.get(f"{BASE}/search", params=params, timeout=6,
                             headers={"Authorization": f"Bearer {access_token()}"})
        resp.raise_for_status()
        for place in resp.json().get("results") or []:
            coord = place.get("coordinate") or {}
            if coord.get("latitude") is not None and coord.get("longitude") is not None:
                return float(coord["latitude"]), float(coord["longitude"])
    except (httpx.HTTPError, ValueError, KeyError, jwt.PyJWTError):
        return None
    return None


class AppleMapsLive:
    record = ProviderRecord(
        id="apple_maps", name="Apple Maps", category="place", kind="live", needs_key="apple_maps_private_key",
        cache_ttl=86400, attribution=ATTRIBUTION, image_policy="none",
    )

    def search(self, query: ListingQuery) -> list[NormalizedListing]:
        if not configured():
            return []
        place = (query.destination or "").strip()
        term = query.query.strip()
        if query.category == "activity" and place and (not term or term.lower() == place.lower()):
            text = f"tourist attractions {place}"
        elif term and place and term.lower() != place.lower():
            text = f"{term} {place}"
        else:
            text = term or place
        if not text:
            return []
        params: dict = {"q": text, "lang": str(query.preferences.get("language") or "en-US")}
        if query.latitude is not None and query.longitude is not None:
            params["searchLocation"] = f"{query.latitude},{query.longitude}"
        resp = httpx.get(f"{BASE}/search", params=params, timeout=8,
                         headers={"Authorization": f"Bearer {access_token()}"})
        if resp.status_code == 401:  # token revoked or expired early: fetch a new one once
            reset_token()
            resp = httpx.get(f"{BASE}/search", params=params, timeout=8,
                             headers={"Authorization": f"Bearer {access_token()}"})
        resp.raise_for_status()
        return [x for x in (normalize(p) for p in resp.json().get("results") or []) if x][:15]


registry.register(AppleMapsLive())
