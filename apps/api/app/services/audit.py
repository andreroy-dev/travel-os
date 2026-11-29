"""Audit trail: one row per change to shared trip data."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.models.entities import AuditLog


def record_audit(
    session: Session,
    actor_id: UUID | None,
    entity_type: str,
    entity_id: UUID | None,
    action: str,
    *,
    travel_space_id: UUID | None = None,
    summary: str = "",
    changes: dict | None = None,
) -> AuditLog:
    """Add an audit row to the caller's transaction, so it commits or rolls back with the change."""
    row = AuditLog(
        actor_id=actor_id,
        travel_space_id=travel_space_id,
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        summary=summary[:300],
        changes=changes,
    )
    session.add(row)
    return row
