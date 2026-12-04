"""Settings screens: per-trip notification switches, find-by-username, and the calendar export."""

from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import BaseModel
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import Role, member_space_ids, require_space
from app.core.errors import AppError
from app.models import User
from app.models.entities import SpaceNotificationPref
from app.schemas import SpaceNotificationSettings, SpaceNotificationSettingsOut
from app.services import usernames
from app.services.calendar_export import trip_calendar
from app.services.notification_prefs import TOPICS

router = APIRouter()


@router.get("/travel-spaces/{space_id}/notification-settings", response_model=SpaceNotificationSettingsOut)
def read_notification_settings(space_id: UUID, user: CurrentUser, session: DbSession) -> SpaceNotificationSettingsOut:
    require_space(session, space_id, user.id, Role.viewer)
    row = session.scalar(
        select(SpaceNotificationPref).where(
            SpaceNotificationPref.user_id == user.id, SpaceNotificationPref.travel_space_id == space_id
        )
    )
    if row is None:
        return SpaceNotificationSettingsOut()
    return SpaceNotificationSettingsOut(**{topic: getattr(row, topic) for topic in TOPICS})


@router.put("/travel-spaces/{space_id}/notification-settings", response_model=SpaceNotificationSettingsOut)
def save_notification_settings(
    space_id: UUID, payload: SpaceNotificationSettings, user: CurrentUser, session: DbSession
) -> SpaceNotificationSettingsOut:
    # Every member sets their own, whatever their role, so this only needs read access to the trip.
    require_space(session, space_id, user.id, Role.viewer)
    row = session.scalar(
        select(SpaceNotificationPref).where(
            SpaceNotificationPref.user_id == user.id, SpaceNotificationPref.travel_space_id == space_id
        )
    )
    if row is None:
        row = SpaceNotificationPref(user_id=user.id, travel_space_id=space_id)
        session.add(row)
    for topic in TOPICS:
        setattr(row, topic, getattr(payload, topic))
    session.commit()
    return SpaceNotificationSettingsOut(**payload.model_dump())


class FoundUser(BaseModel):
    id: UUID
    display_name: str
    username: str


@router.get("/users/find", response_model=FoundUser)
def find_user(username: str, user: CurrentUser, session: DbSession) -> FoundUser:
    """Look a person up by username (how friends are added to a trip). Honours their find-by setting."""
    name = usernames.normalise(username)
    other = session.scalar(select(User).where(User.username == name)) if name else None
    if other is None or other.id == user.id:
        raise AppError(404, "No one has that username.")
    if other.username_visibility == "nobody":
        raise AppError(404, "No one has that username.")
    if other.username_visibility == "invited":
        # Only people who already share a trip with them can find them.
        shared = set(member_space_ids(session, user.id)) & set(member_space_ids(session, other.id))
        if not shared:
            raise AppError(404, "No one has that username.")
    return FoundUser(id=other.id, display_name=other.display_name, username=other.username or name)


@router.get("/travel-spaces/{space_id}/calendar.ics")
def export_calendar(space_id: UUID, user: CurrentUser, session: DbSession) -> Response:
    space = require_space(session, space_id, user.id, Role.viewer)
    return Response(
        trip_calendar(session, space),
        media_type="text/calendar",
        headers={"Content-Disposition": 'attachment; filename="trip.ics"'},
    )
