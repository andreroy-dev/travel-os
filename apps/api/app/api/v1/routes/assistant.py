from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession
from app.schemas import ChatIn, ChatOut
from app.services import gateway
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
