from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import Role, require_space
from app.schemas import ChatIn, ChatOut
from app.services import companion_extras, gateway, itinerary_draft, planner
from app.services.assistant import conversation_detail, conversation_list, delete_conversation, reply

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


@router.get("/ai/conversations")
def list_conversations(user: CurrentUser, session: DbSession, travel_space_id: UUID | None = None) -> list[dict]:
    """The caller's own chats for one trip (or, with no trip, the general ones), newest first."""
    if travel_space_id:
        require_space(session, travel_space_id, user.id, Role.viewer)
    return conversation_list(session, user.id, travel_space_id)


@router.get("/ai/conversations/{conversation_id}")
def read_conversation(conversation_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    return conversation_detail(session, user.id, conversation_id)


@router.delete("/ai/conversations/{conversation_id}", status_code=204)
def remove_conversation(conversation_id: UUID, user: CurrentUser, session: DbSession) -> None:
    delete_conversation(session, user.id, conversation_id)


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


@router.post("/ai/changes/{change_id}/undo")
def undo_change(change_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    """Take back an AI push from its change receipt. Booked items are never removed."""
    return companion_extras.undo_change(session, user, change_id)


@router.get("/ai/greeting")
def greeting(user: CurrentUser, session: DbSession, travel_space_id: UUID | None = None) -> dict:
    """The companion's opening: one sentence, up to three cards and three chips, from the trip's own data."""
    space = require_space(session, travel_space_id, user.id) if travel_space_id else None
    return companion_extras.greeting(session, user, space)


class FeedbackIn(BaseModel):
    card_id: str = Field(min_length=1, max_length=200)
    signal: str = Field(min_length=1, max_length=20)
    travel_space_id: UUID | None = None


@router.post("/ai/feedback")
def card_feedback(payload: FeedbackIn, user: CurrentUser, session: DbSession) -> dict:
    """"Not for me" on a suggestion card."""
    if payload.travel_space_id:
        require_space(session, payload.travel_space_id, user.id, Role.viewer)
    return companion_extras.feedback(session, user, payload.card_id, payload.signal, payload.travel_space_id)
