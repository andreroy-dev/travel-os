"""Send push notifications through Expo's push service when a Notification is saved.

Messages are queued on the session and sent only after the surrounding transaction
commits, so a rolled-back import never pushes. Failures are logged and swallowed:
a push problem must never break an import or a sync.
"""

import logging
import uuid

import httpx
from sqlalchemy import event, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.entities import PushToken

log = logging.getLogger(__name__)
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
_QUEUE_KEY = "pending_push"
HOLD_KEY = "hold_push"


def queue_push(
    session: Session, user_id: uuid.UUID, title: str, body: str, kind: str, travel_space_id: uuid.UUID | None = None
) -> None:
    """Queue a push for after commit. Skipped while the session holds pushes (nightly sync).

    The push data carries the kind and, when there is one, the trip id, so the app can open the right screen.
    """
    if not get_settings().push_enabled or session.info.get(HOLD_KEY):
        return
    tokens = session.scalars(select(PushToken.token).where(PushToken.user_id == user_id)).all()
    queue = session.info.setdefault(_QUEUE_KEY, [])
    data = {"kind": kind}
    if travel_space_id is not None:
        data["travel_space_id"] = str(travel_space_id)
    for token in tokens:
        if token.startswith(("ExponentPushToken[", "ExpoPushToken[")):
            queue.append({"to": token, "title": title, "body": body, "sound": "default", "data": data})


def send_messages(messages: list[dict]) -> None:
    if not messages:
        return
    try:
        httpx.post(EXPO_PUSH_URL, json=messages, timeout=5.0)
    except Exception:  # noqa: BLE001 - delivery is best effort
        log.warning("Expo push delivery failed", exc_info=True)


@event.listens_for(Session, "after_commit")
def _flush_queue(session: Session) -> None:
    send_messages(session.info.pop(_QUEUE_KEY, []))


@event.listens_for(Session, "after_rollback")
def _drop_queue(session: Session) -> None:
    session.info.pop(_QUEUE_KEY, None)
