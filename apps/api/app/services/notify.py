"""Create an in-app notification and queue the matching push, honouring the person's settings."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.models.entities import Notification, UserPreference
from app.services.notification_prefs import quiet_until, wants
from app.services.push import queue_push


def notify(
    session: Session, user_id: UUID, kind: str, title: str, body: str, travel_space_id: UUID | None = None
) -> None:
    if not wants(session, user_id, kind, travel_space_id):
        return
    preference = session.get(UserPreference, user_id)
    note = Notification(user_id=user_id, kind=kind, title=title, body=body, travel_space_id=travel_space_id)
    if preference is not None and not preference.notifications_enabled:
        session.add(note)  # still in the inbox, never pushed
        return
    release = quiet_until(preference)
    if release is not None:
        note.push_at = release  # the owed-push job sends it when quiet hours end
        session.add(note)
        return
    session.add(note)
    queue_push(session, user_id, title, body, kind, travel_space_id)
