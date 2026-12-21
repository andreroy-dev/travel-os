"""Share cards: allowlisted data for the images people post of their trips."""

from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Response

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import require_space
from app.services import share_cards

router = APIRouter()

# Country outlines never change for a given code set, so clients and CDNs may keep them forever.
FOREVER = "public, max-age=31536000, immutable"


@router.get("/share-cards/trip/{space_id}")
def trip_card(space_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id)
    return share_cards.trip_card(session, space)


@router.get("/share-cards/map/{space_id}")
def map_card(space_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id)
    return share_cards.map_card(session, space)


@router.get("/geo/countries")
def country_outlines(user: CurrentUser, codes: str = Query(min_length=2, max_length=400)) -> Response:
    """Simplified Natural Earth 50m outlines for the given ISO alpha-2 codes, e.g. `?codes=PT,JP`."""
    try:
        parsed = share_cards.parse_country_codes(codes)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    body = share_cards.country_outlines_json(tuple(parsed))
    return Response(content=body, media_type="application/geo+json", headers={"Cache-Control": FOREVER})
