"""New trip dates on a trip that already has a plan.

The planned items (drafted picks, things the traveller added, accepted decisions) were laid out for the
old days, so the app asks first and then clears them. Items that come from a real booking, stay or
journey are kept: those records still exist and follow their own dates. The trip's companion chats are
closed so the model never answers from the old plan again; they stay readable in the history.
"""

from datetime import UTC, datetime

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.models.entities import Conversation, ItineraryItem, TravelSpace

CLOSED_FOR_DATES = "dates_changed"


def _planned(space: TravelSpace):
    return (
        ItineraryItem.travel_space_id == space.id,
        ItineraryItem.booking_id.is_(None),
        ItineraryItem.stay_id.is_(None),
        ItineraryItem.journey_id.is_(None),
    )


def planned_count(session: Session, space: TravelSpace) -> int:
    return session.scalar(select(func.count()).select_from(ItineraryItem).where(*_planned(space))) or 0


def dates_change(space: TravelSpace, start, end) -> bool:
    return (start, end) != (space.start_date, space.end_date)


def clear_plan(session: Session, space: TravelSpace) -> int:
    """Delete the planned items and close the trip's open chats. Returns how many items went."""
    removed = session.execute(delete(ItineraryItem).where(*_planned(space)).execution_options(synchronize_session=False)).rowcount or 0
    session.execute(
        update(Conversation)
        .where(Conversation.travel_space_id == space.id, Conversation.closed_at.is_(None))
        .values(closed_at=datetime.now(UTC), closed_reason=CLOSED_FOR_DATES)
        .execution_options(synchronize_session=False)
    )
    return removed
