"""Safe retries for writes queued on a phone while offline."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.tools import IdempotencyKey


def replayed(session: Session, user_id: uuid.UUID, key: str | None, route: str) -> dict | None:
    """The stored answer if this key was already applied, else None."""
    if not key:
        return None
    row = session.scalar(
        select(IdempotencyKey).where(IdempotencyKey.user_id == user_id, IdempotencyKey.key == key)
    )
    if row is None:
        return None
    if row.route != route:
        raise AppError(409, "That retry key was used for a different change.")
    return row.response


def remember(session: Session, user_id: uuid.UUID, key: str | None, route: str, response: dict) -> None:
    """Store the answer in the same transaction as the write itself."""
    if key:
        session.add(IdempotencyKey(user_id=user_id, key=key[:80], route=route, response=response))
