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


@router.get("/share-cards/trip/{space_id}/new-countries")
def trip_new_countries(space_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    """Country codes this person first visited on this trip (empty for drafts, future trips and the home country)."""
    space = require_space(session, space_id, user.id)
    return {"countryCodes": share_cards.trip_new_countries(session, user.id, space.id)}


@router.get("/share-cards/new-country/{country_code}")
def new_country_card(country_code: str, user: CurrentUser, session: DbSession) -> dict:
    """The person's New Country card for a country they have been to; 404 if they have not."""
    code = country_code.strip().upper()
    if len(code) != 2 or not code.isalpha():
        raise HTTPException(status_code=404, detail="Not found.")
    card = share_cards.new_country_card(session, user.id, code)
    if card is None:
        raise HTTPException(status_code=404, detail="Not found.")
    return card


@router.get("/share-cards/trip/{space_id}/milestones")
def trip_milestones(space_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    """Badge kinds whose highest earned tier was crossed on this trip (empty for drafts and future trips)."""
    space = require_space(session, space_id, user.id)
    return {"kinds": share_cards.trip_milestones(session, user.id, space.id)}


@router.get("/share-cards/milestone/{kind}")
def milestone_card(kind: str, user: CurrentUser, session: DbSession) -> dict:
    """The person's badge card for `countries`, `daysAbroad` or `continents`; 404 until a tier is earned."""
    card = share_cards.milestone_card(session, user.id, kind)
    if card is None:
        raise HTTPException(status_code=404, detail="Not found.")
    return card


@router.get("/share-cards/wrapped/{year}")
def wrapped_card(year: int, user: CurrentUser, session: DbSession) -> dict:
    """The person's Travel Wrapped for a calendar year. 404 before 1 December for the current year,
    for future years, and for a year without a verified trip away from home."""
    card = share_cards.wrapped_card(session, user.id, year)
    if card is None:
        raise HTTPException(status_code=404, detail="Not found.")
    return card


@router.get("/geo/countries")
def country_outlines(user: CurrentUser, codes: str = Query(min_length=2, max_length=400)) -> Response:
    """Simplified Natural Earth 50m outlines for the given ISO alpha-2 codes, e.g. `?codes=PT,JP`."""
    try:
        parsed = share_cards.parse_country_codes(codes)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    body = share_cards.country_outlines_json(tuple(parsed))
    return Response(content=body, media_type="application/geo+json", headers={"Cache-Control": FOREVER})
