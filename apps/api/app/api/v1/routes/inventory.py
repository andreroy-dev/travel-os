from datetime import date
from urllib.parse import urlparse
from uuid import UUID

from dataclasses import asdict

from fastapi import APIRouter
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.api.ownership import owned
from app.core.errors import AppError
from app.models.entities import ListingClick, SavedListing, TravelSpace
from app.schemas import InventoryOut, ListingOpenOut, SavedListingIn, SavedListingOut
from app.services import provider_links, viator  # noqa: F401  (register link and live adapters)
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
    q: str = "",
    category: str = "stay",
    country: str | None = None,
    start: date | None = None,
    end: date | None = None,
    guests: int = 1,
    origin: str | None = None,
    sort: str = "best",
) -> InventoryOut:
    _ = user
    category = {"accommodation": "stay"}.get(category, category)
    if category not in CATEGORIES:
        raise AppError(422, "Unknown category.")
    if sort not in SORTS:
        raise AppError(422, "Unknown sort.")
    query = ListingQuery(
        category=category, query=q, country=country, destination=q or None, origin=origin,
        start_date=start, end_date=end, guests=max(1, min(guests, 20)),
    )
    listings = []
    for item in registry.search(query, sort):
        row = asdict(item)
        row["price_amount"] = None if item.price_amount is None else str(item.price_amount)
        row["last_updated"] = item.last_updated.isoformat()
        row["expires_at"] = item.expires_at.isoformat() if item.expires_at else None
        listings.append(row)
    return InventoryOut(providers=registry.names(), listings=listings, cards=registry.cards(query))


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
