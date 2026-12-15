"""Shared-trip decisions (PRD Part T).

Everyone on the trip except viewers has one vote per slot and may change it
until the owner closes the slot. The option with the most votes wins; on a tie,
or when nobody voted, the owner picks. A trip with only its owner needs no vote.
"""

from collections import Counter
from datetime import UTC, date, datetime
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.entities import (
    Slot,
    SlotOption,
    SlotStatus,
    SlotVote,
    TravelSpace,
    TripMember,
    TripRole,
)
from app.services import tiles
from app.services.notify import notify

LABELS = {
    SlotStatus.open: "Suggested",
    SlotStatus.decided: "Decided, not booked",
    SlotStatus.booked: "Booked",
    SlotStatus.declined: "Not going",
}


def member_ids(session: Session, space: TravelSpace) -> set[UUID]:
    rows = session.scalars(select(TripMember.user_id).where(TripMember.travel_space_id == space.id)).all()
    return {*rows, space.user_id}


def voter_ids(session: Session, space: TravelSpace) -> set[UUID]:
    """Owner plus every member who is not a viewer."""
    rows = session.scalars(
        select(TripMember.user_id).where(
            TripMember.travel_space_id == space.id, TripMember.role != TripRole.viewer
        )
    ).all()
    return {*rows, space.user_id}


def tally(session: Session, slot: Slot, voters: set[UUID]) -> Counter:
    votes = session.scalars(select(SlotVote).where(SlotVote.slot_id == slot.id)).all()
    return Counter(v.option_id for v in votes if v.user_id in voters)


def leaders(session: Session, slot: Slot, voters: set[UUID]) -> list[UUID]:
    """Options sharing the top vote count (empty when nobody has voted)."""
    counts = tally(session, slot, voters)
    if not counts:
        return []
    top = max(counts.values())
    return [option_id for option_id, n in counts.items() if n == top]


def decide(session: Session, space: TravelSpace, slot: Slot, option_id: UUID | None) -> SlotOption:
    """Close voting. Returns the winning option or raises when the owner has to choose."""
    options = {o.id: o for o in session.scalars(select(SlotOption).where(SlotOption.slot_id == slot.id))}
    if not options:
        raise AppError(422, "Add an option before deciding.")
    voters = voter_ids(session, space)
    if len(voters) == 1:
        candidates = list(options)  # only the owner: the decision is theirs
    else:
        candidates = leaders(session, slot, voters) or list(options)
    if len(candidates) == 1 and option_id in (None, candidates[0]):
        chosen = candidates[0]
    elif option_id is None:
        raise AppError(409, "It is a tie or nobody has voted. Pick an option to decide.")
    elif option_id in candidates:
        chosen = option_id
    else:
        raise AppError(422, "Pick one of the tied options.")
    slot.status = SlotStatus.decided
    slot.decided_option_id = chosen
    slot.decided_at = datetime.now(UTC)
    return options[chosen]


def drop_votes(session: Session, space_id: UUID, user_id: UUID) -> None:
    """A member left or was removed: their votes go, so every count is redone."""
    slot_ids = select(Slot.id).where(Slot.travel_space_id == space_id)
    session.execute(delete(SlotVote).where(SlotVote.user_id == user_id, SlotVote.slot_id.in_(slot_ids)))


def notify_members(
    session: Session, space: TravelSpace, actor_id: UUID | None, kind: str, title: str, body: str,
    only: set[UUID] | None = None,
) -> None:
    for uid in member_ids(session, space) if only is None else only:
        if uid != actor_id:
            notify(session, uid, kind, title, body, space.id)


def vote_deadline_reminders(session: Session, today: date) -> int:
    """The day before a vote closes, nudge each voter who has not voted yet. Sent once."""
    from datetime import timedelta

    from app.models.entities import Notification

    sent = 0
    due = session.scalars(
        select(Slot).where(Slot.status == SlotStatus.open, Slot.deadline == today + timedelta(days=1))
    ).all()
    for slot in due:
        space = session.get(TravelSpace, slot.travel_space_id)
        if space is None:
            continue
        voted = {v.user_id for v in session.scalars(select(SlotVote).where(SlotVote.slot_id == slot.id))}
        body = f"{space.title}: voting on {slot.title} closes tomorrow."
        for uid in voter_ids(session, space) - voted:
            already = session.scalar(
                select(Notification.id).where(
                    Notification.user_id == uid, Notification.kind == "deadline", Notification.body == body
                )
            )
            if already is None:
                notify(session, uid, "deadline", "Vote closes tomorrow", body, space.id)
                sent += 1
    session.commit()
    return sent


def slot_reminders(session: Session, user_id: UUID, today: date) -> list[dict]:
    """Owner nudges: decided slots still not booked, and ties waiting on the owner."""
    notes: list[dict] = []
    spaces = session.scalars(select(TravelSpace).where(TravelSpace.user_id == user_id)).all()
    for space in spaces:
        voters = voter_ids(session, space)
        for slot in session.scalars(
            select(Slot).where(Slot.travel_space_id == space.id, Slot.status != SlotStatus.booked)
        ):
            if slot.status == SlotStatus.decided:
                if slot.source == "assistant" or not tiles.needs_booking(slot.kind):
                    continue  # the AI's own picks were never a group decision, and restaurants need no booking
                option = session.get(SlotOption, slot.decided_option_id)
                name = option.title if option else slot.title
                notes.append({
                    "kind": "slot_not_booked",
                    "title": "Decided but not booked",
                    "body": f"{space.title}: {name} for {slot.title} is decided. Book it, or drop it.",
                    "when": today,
                    "space_id": space.id,
                })
                continue
            tied = leaders(session, slot, voters)
            voted = {v.user_id for v in session.scalars(select(SlotVote).where(SlotVote.slot_id == slot.id))}
            closed = (slot.deadline is not None and slot.deadline < today) or voters <= voted
            if len(tied) > 1 and closed:
                notes.append({
                    "kind": "slot_tie",
                    "title": "A tie needs your call",
                    "body": f"{space.title}: the vote for {slot.title} is tied. Pick the winner.",
                    "when": today,
                    "space_id": space.id,
                })
    return notes
