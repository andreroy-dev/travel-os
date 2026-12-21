"""Companion helpers for the redesigned chat: undo an AI change, the greeting, and card feedback.

None of these call a model. The greeting is built from the trip's own dates and itinerary.
"""

import uuid
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.entities import AuditLog, ItineraryItem, ItineraryStatus, Slot, SlotStatus, TravelSpace, User
from app.services.audit import record_audit

UNDO_ACTIONS = {"draft_pushed"}
SIGNALS = {"not_for_me", "more_like_this"}


def undo_change(session: Session, user: User, change_id: uuid.UUID) -> dict:
    """Take back what one AI push added. Only the person who pushed it can undo it, and booked items stay."""
    change = session.get(AuditLog, change_id)
    if change is None or change.actor_id != user.id or change.action not in UNDO_ACTIONS:
        raise AppError(404, "Not found.")
    if (change.changes or {}).get("undone"):
        raise AppError(409, "This change was already undone.")
    removed = kept = 0
    for raw in (change.changes or {}).get("item_ids", []):
        try:
            item = session.get(ItineraryItem, uuid.UUID(str(raw)))
        except ValueError:
            item = None
        if item is None:
            continue
        slot = session.get(Slot, item.slot_id) if item.slot_id else None
        if item.booking_id or item.stay_id or item.journey_id or item.status != ItineraryStatus.planned or (
            slot is not None and slot.status == SlotStatus.booked
        ):
            kept += 1
            continue
        session.delete(item)
        removed += 1
    change.changes = {**(change.changes or {}), "undone": True}
    record_audit(session, user.id, "planner", change.entity_id, "draft_undone", travel_space_id=change.travel_space_id,
                 summary=f"Undid {removed} drafted picks", changes={"change_id": str(change.id)})
    session.commit()
    return {"removed": removed, "kept": kept}


def _short(day: date) -> str:
    return f"{day.strftime('%a')} {day.day}"


def greeting(session: Session, user: User, space: TravelSpace | None, today: date | None = None) -> dict:
    """One sentence, up to three cards and three chips for the empty chat."""
    today = today or date.today()
    first = (user.display_name or "").split(" ")[0] or "there"
    if space is None or not space.start_date:
        return {
            "name": first,
            "days_until": None,
            "city": None,
            "line": "Tell me where you're going and I'll help you plan it.",
            "open_days": [],
            "cards": [],
            "chips": ["Plan a weekend away", "What can you do?"],
        }
    end = space.end_date or space.start_date
    days_until = (space.start_date - today).days
    taken = {
        d
        for d in session.scalars(
            select(ItineraryItem.starts_on).where(ItineraryItem.travel_space_id == space.id, ItineraryItem.starts_on.is_not(None))
        )
    }
    span = [space.start_date + timedelta(days=i) for i in range((end - space.start_date).days + 1)]
    upcoming = [d for d in span if d >= today]
    open_days = [d for d in upcoming if d not in taken]
    city = space.title
    if today > end:
        line = f"{space.title} is behind you. Want to look back at it?"
    elif not open_days:
        line = f"{space.title} is planned day by day. Ask me anything about it."
    elif len(open_days) == 1:
        line = f"{_short(open_days[0])} is still open. Want ideas?"
    else:
        named = " and ".join(_short(d) for d in open_days[:2])
        line = f"{named} are open. Want ideas?"
    cards = [
        {"id": f"open:{d.isoformat()}", "kind": "open_day", "title": f"Plan {_short(d)}", "sub": "Nothing on this day yet",
         "prompt": f"Ideas for {d.isoformat()}", "day": d.isoformat()}
        for d in open_days[:3]
    ]
    # Only things that fit the trip as it is: nothing is offered for a day that is already planned.
    chips: list[str] = []
    if open_days:
        chips.append(f"Ideas for {_short(open_days[0])}")
    if len(open_days) >= 2:
        chips.append("Draft the open days as an itinerary")
    if today + timedelta(days=1) in taken:
        chips.append("What's on tomorrow?")
    return {
        "name": first,
        "days_until": days_until if days_until > 0 else None,
        "city": city,
        "line": line,
        "open_days": [d.isoformat() for d in open_days[:5]],
        "cards": cards[:3],
        "chips": chips[:3],
    }


def feedback(session: Session, user: User, card_id: str, signal: str, space_id: uuid.UUID | None) -> dict:
    """Remember that a suggestion missed (or landed). Stored as an audit row; nothing else reads it yet."""
    if signal not in SIGNALS:
        raise AppError(422, "Unknown signal.")
    record_audit(session, user.id, "ai_card", None, f"feedback_{signal}", travel_space_id=space_id,
                 summary=card_id[:200], changes={"card_id": card_id[:200], "signal": signal})
    session.commit()
    return {"ok": True}
