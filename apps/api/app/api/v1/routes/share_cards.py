"""Share cards: allowlisted data for the images people post of their trips."""

from uuid import UUID

from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import require_space
from app.services import share_cards

router = APIRouter()


@router.get("/share-cards/trip/{space_id}")
def trip_card(space_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id)
    return share_cards.trip_card(session, space)
