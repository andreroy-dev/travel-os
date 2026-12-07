from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import Role, require_space
from app.schemas import ChatIn, ChatOut
from app.services import gateway, itinerary_draft, planner
from app.services.assistant import reply

router = APIRouter()


@router.post("/ai/chat", response_model=ChatOut)
def chat(payload: ChatIn, user: CurrentUser, session: DbSession) -> dict:
    return reply(
        session,
        user,
        payload.message.strip(),
        payload.travel_space_id,
        payload.conversation_id,
    )


@router.get("/ai/usage")
def usage(user: CurrentUser, session: DbSession) -> dict:
    """The caller's own AI use this day and month against the caps. No prompts are shown."""
    return gateway.usage_summary(session, user.id)


class BriefIn(BaseModel):
    request: str = Field(min_length=3, max_length=1000)
    travel_space_id: UUID | None = None


class DraftIn(BaseModel):
    brief: dict


@router.post("/planner/brief")
def planner_brief(payload: BriefIn, user: CurrentUser, session: DbSession) -> dict:
    """Turn a typed (or dictated) request into a brief the traveller confirms. Writes nothing."""
    space = require_space(session, payload.travel_space_id, user.id, Role.contributor) if payload.travel_space_id else None
    return planner.make_brief(session, user, payload.request.strip(), space)


@router.post("/travel-spaces/{space_id}/planner/draft", status_code=201)
def planner_draft(space_id: UUID, payload: DraftIn, user: CurrentUser, session: DbSession) -> dict:
    """Save the confirmed brief as open decisions with sourced options. Nothing is booked."""
    space = require_space(session, space_id, user.id, Role.contributor)
    return planner.build_draft(session, user, space, payload.brief)


class PushIn(BaseModel):
    tiles: list[dict] = Field(min_length=1, max_length=itinerary_draft.MAX_TILES)


@router.post("/travel-spaces/{space_id}/planner/push")
def planner_push(space_id: UUID, payload: PushIn, user: CurrentUser, session: DbSession) -> dict:
    """The owner said yes to the companion's draft: each tile goes on its itinerary day. Nothing is booked."""
    space = require_space(session, space_id, user.id, Role.owner)
    return itinerary_draft.push(session, user, space, payload.tiles)
