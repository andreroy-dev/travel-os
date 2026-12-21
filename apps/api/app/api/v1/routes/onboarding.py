from datetime import date
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession
from app.core.config import get_settings
from app.core.errors import AppError
from app.models.entities import OnboardingEvent
from app.services import apple_maps, aviasales, google_places, liteapi, provider_links, viator  # noqa: F401  (register adapters)
from app.services import onboarding_preview
from app.services.providers import registry

router = APIRouter()


@router.get("/onboarding/preview")
def onboarding_preview_route(user: CurrentUser, session: DbSession, destination: str = "", country: str | None = None, start: date | None = None) -> dict:
    """Best months, flights from home and a three-day sample itinerary for the dream destination. Writes nothing."""
    place = " ".join(destination.split())
    if not place:
        raise AppError(422, "Tell me the destination first.")
    if country is not None and len(country) != 2:
        raise AppError(422, "The country must be a two-letter code.")
    registry.timeout = get_settings().provider_timeout_seconds
    return onboarding_preview.build(session, user, place[:120], country.upper() if country else None, start)


class OnboardingEventIn(BaseModel):
    step: str = Field(min_length=1, max_length=32, pattern=r"^[a-z0-9_-]+$")
    action: Literal["reached", "skipped", "finished"]


@router.post("/onboarding/events", status_code=204)
def record_onboarding_event(payload: OnboardingEventIn, user: CurrentUser, session: DbSession) -> None:
    """Note that a person reached, skipped or finished a step, so we can see where the flow loses people."""
    session.add(OnboardingEvent(user_id=user.id, step=payload.step, action=payload.action))
    session.commit()
