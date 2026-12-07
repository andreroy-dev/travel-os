"""Google photos of a place at $0: capped inside Google's free monthly allowance."""

from dataclasses import asdict

from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, DbSession
from app.core.errors import AppError
from app.services import city_search, place_photos

router = APIRouter()


@router.get("/places/photos")
def photos(
    user: CurrentUser,
    session: DbSession,
    name: str = Query(min_length=1, max_length=200),
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
) -> dict:
    if not name.strip():
        raise AppError(422, "A place name is needed.")
    return asdict(place_photos.find(session, name.strip(), lat, lng))


@router.get("/places/cities")
def cities(user: CurrentUser, q: str = Query(max_length=60)) -> list[dict]:
    """Cities starting with what was typed. Nothing under two letters."""
    return city_search.search(q)
