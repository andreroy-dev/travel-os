"""Create an in-app notification and queue the matching push."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.models.entities import Notification
from app.services.push import queue_push


def notify(session: Session, user_id: UUID, kind: str, title: str, body: str) -> None:
    session.add(Notification(user_id=user_id, kind=kind, title=title, body=body))
    queue_push(session, user_id, title, body, kind)
