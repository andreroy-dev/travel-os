from datetime import date
from urllib.parse import urlparse
from uuid import UUID

from dataclasses import asdict

import httpx
from fastapi import APIRouter, BackgroundTasks
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.api.ownership import owned
from app.core.errors import AppError
from app.models.entities import ListingClick, SavedListing, TravelSpace, UserPreference
from app.schemas import InventoryOut, ListingOpenOut, SavedListingIn, SavedListingOut
from app.core.config import get_settings
from app.services import apple_maps, aviasales, google_places, liteapi, provider_links, viator  # noqa: F401  (register adapters)
from app.services import fx, place_media
from app.services import stay_details as stay_details_service
from app.services.price_watch import query_to_json
from app.services.providers import CATEGORIES, SORTS, ListingQuery, registry

router = APIRouter()


def _check_url(url: str) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise AppError(422, "A listing link must be an http or https address.")
    return url.strip()


@router.get("/inventory/search", response_model=InventoryOut)
def search_inventory(
    user: CurrentUser,
    session: DbSession,
    background: BackgroundTasks,
    q: str = "",
    category: str = "stay",
    country: str | None = None,
    start: date | None = None,
    end: date | None = None,
    guests: int = 1,
    rooms: int = 1,
    origin: str | None = None,
    sort: str = "best",
    currency: str | None = None,
    latitude: float | None = None,
    longitude: float | None = None,
    radius: int | None = None,
) -> InventoryOut:
    category = {"accommodation": "stay"}.get(category, category)
    if category not in CATEGORIES:
        raise AppError(422, "Unknown category.")
    if sort not in SORTS:
        raise AppError(422, "Unknown sort.")
    destination = q or None
    if category == "flight":
        # Airport codes, so every flight link names the right city ("Goa" alone opens Genoa).
        home = session.get(UserPreference, user.id)
        origin = _airport(origin, home.home_country if home else None)
        destination = _airport(destination, country)
    query = ListingQuery(
        category=category, query=q, country=country, destination=destination, origin=origin,
        start_date=start, end_date=end, guests=max(1, min(guests, 20)), rooms=max(1, min(rooms, 9)),
        preferences=_preferences(session, user.id, currency), **_area(latitude, longitude, radius),
    )
    registry.timeout = get_settings().provider_timeout_seconds
    to_home = fx.converter(session, query.preferences["currency"])
    listings = [listing_row(item) for item in registry.search(query, sort, convert=to_home)]
    _add_photos(session, background, listings, q)
    return InventoryOut(
        providers=registry.names(), listings=listings, cards=registry.cards(query),
        errors=dict(registry.last_errors), searched=list(registry.last_searched),
        query=query_to_json(query),
    )


@router.get("/stays/{hotel_id}")
def stay_details(
    hotel_id: str,
    user: CurrentUser,
    session: DbSession,
    start: date | None = None,
    end: date | None = None,
    guests: int = 1,
    rooms: int = 1,
    currency: str | None = None,
) -> dict:
    """B4 stay detail: room types with photos and prices, reviews, prices on other sites and booking links."""
    if not get_settings().liteapi_api_key:
        raise AppError(503, "Hotel details are not switched on.")
    if not hotel_id.strip() or len(hotel_id) > 64:
        raise AppError(422, "Unknown hotel.")
    prefs = _preferences(session, user.id, currency)
    try:
        return stay_details_service.details(
            session, hotel_id.strip(), start, end, max(1, min(guests, 20)), max(1, min(rooms, 9)),
            prefs["currency"], prefs.get("nationality") or "US",
        )
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code in (400, 404):
            raise AppError(404, "This hotel could not be found.") from exc
        raise AppError(502, "Hotel details are not available right now. Try again in a moment.") from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise AppError(502, "Hotel details are not available right now. Try again in a moment.") from exc


def _area(latitude: float | None, longitude: float | None, radius: int | None) -> dict:
    """A map area to search ("Search this area"): both coordinates, and a radius kept between 500 m and 50 km."""
    if latitude is None or longitude is None:
        return {}
    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        raise AppError(422, "That map area is not valid.")
    return {"latitude": latitude, "longitude": longitude, "radius": None if radius is None else max(500, min(radius, 50_000))}


def _airport(place: str | None, country: str | None) -> str | None:
    if not place:
        return place
    try:
        return aviasales.iata(place, country) or place
    except (httpx.HTTPError, ValueError):
        return place  # the lookup is down: links fall back to the name


def _preferences(session, user_id, currency: str | None) -> dict:
    pref = session.get(UserPreference, user_id)
    out = {"currency": (currency or (pref.home_currency if pref else None) or "USD").upper()[:3]}
    nationality = pref and (pref.passport_nationality or pref.home_country)
    if nationality:
        out["nationality"] = nationality.upper()
    return out


PHOTO_CATEGORIES = {"place", "activity", "restaurant", "event"}


def _add_photos(session, background, listings: list[dict], city: str) -> None:
    """Give places without provider images a stored free photo; look up missing ones after responding."""
    if not place_media.enabled():
        return
    wanted = [row for row in listings if row.get("category") in PHOTO_CATEGORIES and not row.get("images")]
    keys = {id(row): place_media.place_key(row["name"], city) for row in wanted}
    stored = place_media.photos_for(session, list(set(keys.values())))
    missing = []
    for row in wanted:
        row["photo"] = stored.get(keys[id(row)])
        if row["photo"] is None:
            missing.append({"name": row["name"], "city": city, "lat": row.get("latitude"), "lng": row.get("longitude")})
    place_media.schedule(session, background, missing)


def listing_row(item) -> dict:
    row = asdict(item)
    row["price_amount"] = None if item.price_amount is None else str(item.price_amount)
    for key in ("last_updated", "expires_at", "start_at", "end_at"):
        value = getattr(item, key, None)
        row[key] = value.isoformat() if value else None
    return row


@router.get("/saved-listings", response_model=list[SavedListingOut])
def list_saved_listings(user: CurrentUser, session: DbSession) -> list[SavedListing]:
    return list(
        session.scalars(select(SavedListing).where(SavedListing.user_id == user.id).order_by(SavedListing.created_at.desc())).all()
    )


@router.post("/saved-listings", response_model=SavedListingOut, status_code=201)
def create_saved_listing(payload: SavedListingIn, user: CurrentUser, session: DbSession) -> SavedListing:
    if payload.travel_space_id is not None:
        owned(session, TravelSpace, payload.travel_space_id, user.id)
    listing = SavedListing(
        user_id=user.id,
        travel_space_id=payload.travel_space_id,
        name=payload.name.strip(),
        category=payload.category,
        url=_check_url(payload.url),
        notes=payload.notes,
        city=(payload.city or "").strip() or None,
    )
    session.add(listing)
    session.commit()
    session.refresh(listing)
    return listing


@router.post("/saved-listings/{listing_id}/open", response_model=ListingOpenOut)
def open_saved_listing(listing_id: UUID, user: CurrentUser, session: DbSession) -> ListingOpenOut:
    listing = owned(session, SavedListing, listing_id, user.id)
    session.add(ListingClick(user_id=user.id, saved_listing_id=listing.id))
    session.commit()
    return ListingOpenOut(url=listing.url)


@router.delete("/saved-listings/{listing_id}", status_code=204)
def delete_saved_listing(listing_id: UUID, user: CurrentUser, session: DbSession) -> None:
    listing = owned(session, SavedListing, listing_id, user.id)
    session.delete(listing)
    session.commit()
