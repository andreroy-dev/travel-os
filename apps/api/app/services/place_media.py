"""Free, credited place photos from Wikimedia, copied once into R2 as WebP and shared by everyone.

Lookup order for a place: the Wikidata item's image (P18), then the English Wikipedia page's lead
image, then Commons files taken within 500 m of the place. Only files that Commons lists as
Creative Commons or public domain are kept; the author, licence and file page go with the photo so
the app can credit it. Each photo is stored at 400 px and 1200 px wide.

Lookups never run inside a request: routes call `schedule()`, which hands missing places to
FastAPI's BackgroundTasks, and read back whatever is already stored with `photos_for()`. A place
with no usable photo gets a row with `source=None`, so it is not looked up again for MISS_DAYS.
Nothing runs unless R2 is configured. No user data is ever sent: requests carry only the place.
"""

import hashlib
import html
import io
import logging
import re
import threading
from datetime import UTC, datetime, timedelta
from urllib.parse import quote, unquote

import httpx
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.places import PlacePhoto
from app.services import object_store

log = logging.getLogger(__name__)

USER_AGENT = "Vyago/1.0 (https://vyago.app)"
WIKIDATA = "https://www.wikidata.org/w/api.php"
WIKIPEDIA_SUMMARY = "https://en.wikipedia.org/api/rest_v1/page/summary/{title}"
COMMONS = "https://commons.wikimedia.org/w/api.php"
SIZES = {"small": 400, "large": 1200}
MISS_DAYS = 30
MAX_PER_REQUEST = 6
_inflight: set[str] = set()
_lock = threading.Lock()


def place_key(name: str, city: str | None = None) -> str:
    def norm(text: str | None) -> str:
        return re.sub(r"\s+", " ", (text or "").strip().lower())

    key = norm(name)
    city_part = norm(city)
    if city_part and city_part != key:
        key = f"{key}|{city_part}"
    return key[:200]


def enabled() -> bool:
    return object_store.enabled()


# ----- reading what is stored -----------------------------------------------------------------

def payload(row: PlacePhoto) -> dict | None:
    """What the app shows: two sized URLs and the credit."""
    if not row.source or not row.r2_key_small or not object_store.enabled():
        return None
    return {
        "url_small": object_store.download_url(row.r2_key_small),
        "url_large": object_store.download_url(row.r2_key_large or row.r2_key_small),
        "author": row.author,
        "license": row.license,
        "license_url": row.license_url,
        "source_url": row.source_url,
        "width": row.width,
        "height": row.height,
    }


def _rows(session: Session, keys: list[str]) -> dict[str, PlacePhoto]:
    if not keys:
        return {}
    return {r.place_key: r for r in session.scalars(select(PlacePhoto).where(PlacePhoto.place_key.in_(keys)))}


def photos_for(session: Session, keys: list[str]) -> dict[str, dict]:
    """Stored photos by place key (places without one are left out)."""
    out = {}
    for key, row in _rows(session, keys).items():
        data = payload(row)
        if data:
            out[key] = data
    return out


def _due(row: PlacePhoto | None, now: datetime) -> bool:
    if row is None:
        return True
    if row.source:
        return False
    created = row.created_at if row.created_at.tzinfo else row.created_at.replace(tzinfo=UTC)
    return created < now - timedelta(days=MISS_DAYS)


def schedule(session: Session, background, places: list[dict]) -> int:
    """Queue lookups for places with no stored photo. Each place: name, city, lat, lng. Returns the count queued."""
    if not enabled() or background is None:
        return 0
    wanted = {}
    for p in places:
        if p.get("name"):
            wanted.setdefault(place_key(p["name"], p.get("city")), p)
    rows = _rows(session, list(wanted))
    now = datetime.now(UTC)
    queued = 0
    for key, p in wanted.items():
        if queued >= MAX_PER_REQUEST:
            break
        if not _due(rows.get(key), now):
            continue
        with _lock:
            if key in _inflight:
                continue
            _inflight.add(key)
        background.add_task(_run, key, p)
        queued += 1
    return queued


def _run(key: str, place: dict) -> None:
    from app.core import database

    database.get_engine()
    session = database._session_factory()  # type: ignore[misc]
    try:
        fetch_and_store(session, key, place.get("name") or "", place.get("lat"), place.get("lng"))
    except Exception:  # a background job must never take the worker down
        log.exception("place photo lookup failed for %s", key)
    finally:
        session.close()
        with _lock:
            _inflight.discard(key)


# ----- finding a photo ------------------------------------------------------------------------

def _client() -> httpx.Client:
    return httpx.Client(timeout=10, headers={"User-Agent": USER_AGENT}, follow_redirects=True)


def _wikidata_file(http: httpx.Client, name: str) -> str | None:
    found = http.get(WIKIDATA, params={
        "action": "wbsearchentities", "search": name, "language": "en", "limit": 1, "format": "json",
    }).json().get("search") or []
    if not found:
        return None
    claims = http.get(WIKIDATA, params={
        "action": "wbgetclaims", "entity": found[0]["id"], "property": "P18", "format": "json",
    }).json().get("claims", {}).get("P18") or []
    value = claims[0].get("mainsnak", {}).get("datavalue", {}).get("value") if claims else None
    return value if isinstance(value, str) else None


def _wikipedia_file(http: httpx.Client, name: str) -> str | None:
    resp = http.get(WIKIPEDIA_SUMMARY.format(title=quote(name.replace(" ", "_"), safe="")))
    if resp.status_code != 200:
        return None
    src = (resp.json().get("originalimage") or {}).get("source")
    return unquote(src.rsplit("/", 1)[-1]) if src else None


def _commons_nearby(http: httpx.Client, lat: float, lng: float) -> list[str]:
    hits = http.get(COMMONS, params={
        "action": "query", "list": "geosearch", "gscoord": f"{lat}|{lng}", "gsradius": 500,
        "gsnamespace": 6, "gslimit": 5, "format": "json",
    }).json().get("query", {}).get("geosearch") or []
    return [h["title"].removeprefix("File:") for h in hits if h.get("title")]


def _plain(text: str | None) -> str | None:
    if not text:
        return None
    clean = html.unescape(re.sub(r"<[^>]+>", "", text)).strip()
    return re.sub(r"\s+", " ", clean)[:200] or None


def free_licence(short: str | None) -> bool:
    s = (short or "").lower()
    return s.startswith("cc") or "public domain" in s or s in {"pd", "cc0"} or s.startswith("pd-")


def _file_info(http: httpx.Client, filename: str) -> dict | None:
    """Commons metadata for a file when it is freely licensed: a 1200 px URL, size and credit."""
    pages = http.get(COMMONS, params={
        "action": "query", "titles": f"File:{filename}", "prop": "imageinfo", "format": "json",
        "iiprop": "url|size|mime|extmetadata", "iiurlwidth": SIZES["large"],
    }).json().get("query", {}).get("pages") or {}
    for page in pages.values():
        info = (page.get("imageinfo") or [None])[0]
        if not info or not str(info.get("mime", "")).startswith("image/"):
            continue
        meta = info.get("extmetadata") or {}

        def field(name: str) -> str | None:
            return (meta.get(name) or {}).get("value")

        licence = _plain(field("LicenseShortName"))
        if str(field("NonFree") or "").lower() == "true" or not free_licence(licence):
            return None
        return {
            "url": info.get("thumburl") or info.get("url"),
            "source_url": info.get("descriptionurl"),
            "author": _plain(field("Artist")) or _plain(field("Credit")),
            "license": licence,
            "license_url": field("LicenseUrl"),
        }
    return None


def _candidates(http: httpx.Client, name: str, lat: float | None, lng: float | None):
    for source, finder in (("wikidata", _wikidata_file), ("wikipedia", _wikipedia_file)):
        try:
            filename = finder(http, name)
        except (httpx.HTTPError, ValueError, KeyError):
            filename = None
        if filename:
            yield source, filename
    if lat is not None and lng is not None:
        try:
            for filename in _commons_nearby(http, lat, lng):
                yield "commons", filename
        except (httpx.HTTPError, ValueError, KeyError):
            return


def to_webp(raw: bytes) -> dict[str, tuple[bytes, int, int]]:
    from PIL import Image

    out = {}
    with Image.open(io.BytesIO(raw)) as img:
        img = img.convert("RGB")
        for label, width in SIZES.items():
            copy = img.copy()
            if copy.width > width:
                copy.thumbnail((width, round(copy.height * width / copy.width)))
            buf = io.BytesIO()
            copy.save(buf, "WEBP", quality=80, method=4)
            out[label] = (buf.getvalue(), copy.width, copy.height)
    return out


def fetch_and_store(session: Session, key: str, name: str, lat: float | None, lng: float | None,
                    http: httpx.Client | None = None) -> PlacePhoto | None:
    """Find, convert and store one place's photo; records a miss so it isn't retried for a while."""
    client = http or _client()
    found = None
    try:
        tried = set()
        for source, filename in _candidates(client, name, lat, lng):
            if filename in tried:
                continue
            tried.add(filename)
            try:
                info = _file_info(client, filename)
                if not info or not info["url"]:
                    continue
                image = client.get(info["url"])
                image.raise_for_status()
                sized = to_webp(image.content)
            except (httpx.HTTPError, ValueError, KeyError, OSError):
                continue
            found = (source, info, sized)
            break
    finally:
        if http is None:
            client.close()

    row = session.scalar(select(PlacePhoto).where(PlacePhoto.place_key == key))
    if row is None:
        row = PlacePhoto(place_key=key)
        session.add(row)
    if found:
        source, info, sized = found
        stem = f"places/{hashlib.sha1(key.encode()).hexdigest()[:20]}"
        for label, (raw, _, _) in sized.items():
            object_store.put(f"{stem}/{SIZES[label]}.webp", raw, "image/webp")
        row.source, row.source_url = source, info["source_url"]
        row.author, row.license, row.license_url = info["author"], info["license"], info["license_url"]
        row.r2_key_small, row.r2_key_large = f"{stem}/{SIZES['small']}.webp", f"{stem}/{SIZES['large']}.webp"
        row.width, row.height = sized["large"][1], sized["large"][2]
    else:
        row.source = None
        row.created_at = datetime.now(UTC)
    try:
        session.commit()
    except IntegrityError:  # another worker stored it first
        session.rollback()
        return session.scalar(select(PlacePhoto).where(PlacePhoto.place_key == key))
    return row

