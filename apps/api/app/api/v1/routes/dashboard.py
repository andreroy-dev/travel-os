import uuid


from fastapi import APIRouter, BackgroundTasks
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.deps import CurrentUser, DbSession, Today
from app.models.entities import ItineraryItem, TravelSpace
from app.schemas import DashboardOut, FocusOut, ItineraryOut, TravelSpaceOut
from app.services.dashboard import determine_dashboard
from app.services import place_media
from app.services.dashboard_situation import build_situation
from app.services.space_status import roll_statuses
from app.services.trip_phase import trip_phases

router = APIRouter()


@router.get("/dashboard", response_model=DashboardOut)
def dashboard(
    user: CurrentUser, session: DbSession, today: Today, background: BackgroundTasks,
    travel_space_id: uuid.UUID | None = None,
) -> DashboardOut:
    """Home for the current trip, or for `travel_space_id` when the person switched to another one."""
    spaces = list(
        session.scalars(
            select(TravelSpace)
            .where(TravelSpace.user_id == user.id)
            .options(selectinload(TravelSpace.destination))
        ).all()
    )
    if roll_statuses(spaces, today):
        session.commit()
    chosen = next((s for s in spaces if s.id == travel_space_id), None) if travel_space_id else None
    mode = determine_dashboard(spaces, today, chosen)
    space = mode.travel_space
    today_items: list[ItineraryItem] = []
    if space is not None:
        today_items = list(
            session.scalars(
                select(ItineraryItem).where(
                    ItineraryItem.user_id == user.id,
                    ItineraryItem.travel_space_id == space.id,
                    ItineraryItem.starts_on == today,
                )
            ).all()
        )
    travel_space = None
    if space is not None:
        travel_space = TravelSpaceOut(
            id=space.id,
            title=space.title,
            kind=space.kind,
            status=space.status,
            start_date=space.start_date,
            end_date=space.end_date,
            destination_name=space.destination.name if space.destination is not None else None,
            country_code=space.destination.country_code if space.destination is not None else None,
            summary=space.summary,
            trip_phase=trip_phases(session, [space])[space.id],
        )
    situation = build_situation(session, user.id, space, spaces, today)
    return DashboardOut(
        mode=mode.mode,
        headline=mode.headline,
        travel_space=travel_space,
        focus=[FocusOut(key=item.key, label=item.label, available=item.available) for item in mode.focus],
        today=[ItineraryOut.model_validate(item, from_attributes=True) for item in today_items],
        situation=situation,
        photo=_place_photo(session, background, space, situation),
    )


def _place_photo(session, background, space, situation: dict) -> dict | None:
    """The stored photo of where the trip is (or is going); a missing one is fetched after the response."""
    if space is None or not place_media.enabled():
        return None
    dest = space.destination
    name = situation.get("current_place") or (dest.name if dest is not None else None)
    if not name:
        return None
    key = place_media.place_key(name)
    found = place_media.photos_for(session, [key]).get(key)
    if found is None:
        same = dest is not None and dest.name == name
        place_media.schedule(session, background, [{
            "name": name, "lat": dest.latitude if same else None, "lng": dest.longitude if same else None,
        }])
    return found
