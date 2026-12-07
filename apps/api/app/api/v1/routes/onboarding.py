from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession
from app.core.config import get_settings
from app.core.errors import AppError
from app.services import aviasales, google_places, liteapi, provider_links, viator  # noqa: F401  (register adapters)
from app.services import onboarding_preview
from app.services.providers import registry

router = APIRouter()


@router.get("/onboarding/preview")
def onboarding_preview_route(user: CurrentUser, session: DbSession, destination: str = "", country: str | None = None) -> dict:
    """Best months, flights from home and a three-day sample itinerary for the dream destination. Writes nothing."""
    place = " ".join(destination.split())
    if not place:
        raise AppError(422, "Tell me the destination first.")
    if country is not None and len(country) != 2:
        raise AppError(422, "The country must be a two-letter code.")
    registry.timeout = get_settings().provider_timeout_seconds
    return onboarding_preview.build(session, user, place[:120], country.upper() if country else None)
