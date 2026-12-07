"""The booking return loop (PRD v4 section 5.8).

A traveller opens a provider link from a decision option and books there. The confirmation
arrives later by Gmail, forwarding or upload. This module matches it back to the option that
prompted it and offers one tap: "This is the booking for X". It also finds the options whose
link was opened, so the app can ask "Did you book?".

Matching is by provider name, kind, dates and place. Nothing is linked without a tap.
"""

import re
import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.permissions import member_space_ids
from app.models import (
    Booking,
    Slot,
    SlotKind,
    SlotOption,
    SlotStatus,
    TravelSpace,
)
from app.models.entities import BookingCategory, BookingStatus
from app.models.living import CostCategory, Expense, ExpenseSplit
from app.services.money import even_split
from app.services.notify import notify

PROMPT_DAYS = 14
MATCH_KIND = "return_loop_match"

KIND_CATEGORIES: dict[SlotKind, set[BookingCategory]] = {
    SlotKind.stay: {BookingCategory.accommodation},
    SlotKind.transport: {
        BookingCategory.flight, BookingCategory.train, BookingCategory.bus, BookingCategory.ferry,
        BookingCategory.transfer, BookingCategory.car_rental, BookingCategory.cruise,
    },
    SlotKind.activity: {BookingCategory.activity},
    SlotKind.restaurant: {BookingCategory.restaurant},
    SlotKind.other: set(BookingCategory),
}


def _norm(text: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", "", (text or "").lower())


def _words(text: str | None) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]{4,}", (text or "").lower())}


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def provider_matches(option_provider: str | None, booking: Booking) -> bool:
    """Same provider by name ("Booking.com" vs "Booking.com B.V.") or by sender domain."""
    wanted = _norm(option_provider)
    if not wanted:
        return False
    for seen in (_norm(booking.provider), _norm((booking.sender_domain or "").split(".")[0])):
        if seen and len(seen) >= 3 and (wanted in seen or seen in wanted):
            return True
    return False


def score(slot: Slot, option: SlotOption, booking: Booking, space: TravelSpace) -> tuple[int, list[str]]:
    """How well a booking fits an option. 0 means do not offer it."""
    if booking.status == BookingStatus.cancelled:
        return 0, []
    if booking.category not in KIND_CATEGORIES[slot.kind]:
        return 0, []
    points, why = 0, []
    if provider_matches(option.provider, booking):
        points += 3
        why.append(f"same provider ({option.provider})")
    start = booking.start_day
    if start is not None:
        if slot.day and abs((start - slot.day).days) <= 1:
            points += 2
            why.append("same day")
        elif space.start_date and space.end_date and space.start_date <= start <= space.end_date:
            points += 1
            why.append("within the trip dates")
    overlap = _words(option.title) & _words(f"{booking.location_label or ''} {booking.provider}")
    if overlap:
        points += 2
        why.append("same place")
    # Needs the provider, or both a date and a place, so a stray booking is not offered.
    if not provider_matches(option.provider, booking) and not (overlap and start is not None):
        return 0, []
    return points, why


def _linked_booking_ids(session: Session, space_ids: list[uuid.UUID]) -> set[uuid.UUID]:
    rows = session.scalars(
        select(Slot.booking_id).where(Slot.travel_space_id.in_(space_ids), Slot.booking_id.is_not(None))
    ).all()
    return set(rows)


def best_match(
    session: Session, slot: Slot, space: TravelSpace, bookings: list[Booking]
) -> dict | None:
    options = session.scalars(select(SlotOption).where(SlotOption.slot_id == slot.id)).all()
    if slot.status == SlotStatus.decided:
        options = [o for o in options if o.id == slot.decided_option_id]
    best: tuple[int, SlotOption, Booking, list[str]] | None = None
    for option in options:
        for booking in bookings:
            points, why = score(slot, option, booking, space)
            if points and (best is None or points > best[0]):
                best = (points, option, booking, why)
    if best is None:
        return None
    points, option, booking, why = best
    return {
        "slot_id": slot.id, "slot_title": slot.title, "travel_space_id": space.id, "space_title": space.title,
        "option_id": option.id, "option_title": option.title, "provider": option.provider,
        "booking_id": booking.id, "booking_provider": booking.provider,
        "booking_reference": booking.confirmation_reference,
        "booking_starts_on": booking.start_day, "price_amount": booking.price_amount,
        "price_currency": booking.price_currency, "reasons": why, "score": points,
    }


def open_slots(session: Session, user_id: uuid.UUID) -> list[tuple[Slot, TravelSpace]]:
    ids = member_space_ids(session, user_id)
    if not ids:
        return []
    spaces = {s.id: s for s in session.scalars(select(TravelSpace).where(TravelSpace.id.in_(ids)))}
    slots = session.scalars(
        select(Slot).where(Slot.travel_space_id.in_(ids), Slot.status.in_([SlotStatus.open, SlotStatus.decided]))
    ).all()
    return [(slot, spaces[slot.travel_space_id]) for slot in slots]


def find_matches(session: Session, user_id: uuid.UUID) -> list[dict]:
    """One offer per unbooked decision, and each booking is offered only once."""
    ids = member_space_ids(session, user_id)
    if not ids:
        return []
    taken = _linked_booking_ids(session, ids)
    bookings = [
        b for b in session.scalars(
            select(Booking).where(Booking.user_id == user_id, Booking.status != BookingStatus.cancelled)
        )
        if b.id not in taken and (b.travel_space_id is None or b.travel_space_id in ids)
    ]
    offers = []
    for slot, space in open_slots(session, user_id):
        pool = [b for b in bookings if b.travel_space_id in (None, space.id)]
        offer = best_match(session, slot, space, pool)
        if offer:
            offers.append(offer)
    offers.sort(key=lambda o: -o["score"])
    used: set[uuid.UUID] = set()
    result = []
    for offer in offers:
        if offer["booking_id"] not in used:
            used.add(offer["booking_id"])
            result.append(offer)
    return result


def did_you_book(session: Session, user_id: uuid.UUID, now: datetime | None = None) -> list[dict]:
    """Options whose link this person opened recently, in a decision still not booked."""
    now = now or datetime.now(UTC)
    since = now - timedelta(days=PROMPT_DAYS)
    matched = {(m["slot_id"], m["option_id"]) for m in find_matches(session, user_id)}
    prompts = []
    for slot, space in open_slots(session, user_id):
        for option in session.scalars(
            select(SlotOption).where(
                SlotOption.slot_id == slot.id, SlotOption.opened_by_id == user_id,
                SlotOption.opened_at.is_not(None),
            )
        ):
            if _aware(option.opened_at) < since or option.prompt_dismissed_at:
                continue
            if slot.status == SlotStatus.decided and option.id != slot.decided_option_id:
                continue
            if (slot.id, option.id) in matched:
                continue  # a matching confirmation is already waiting; ask that instead
            prompts.append({
                "slot_id": slot.id, "slot_title": slot.title, "travel_space_id": space.id,
                "space_title": space.title, "option_id": option.id, "option_title": option.title,
                "provider": option.provider, "opened_at": option.opened_at,
            })
    prompts.sort(key=lambda p: _aware(p["opened_at"]), reverse=True)
    return prompts


def offer_for_new_booking(session: Session, user_id: uuid.UUID, booking: Booking) -> dict | None:
    """Called when an import files a booking: tell the traveller it looks like a known decision."""
    for offer in find_matches(session, user_id):
        if offer["booking_id"] == booking.id:
            notify(
                session, user_id, MATCH_KIND, "Is this the booking for a decision?",
                f"Your {offer['booking_provider']} confirmation looks like \"{offer['option_title']}\" "
                f"on {offer['space_title']}. Open it to confirm.",
            )
            return offer
    return None


COST_BY_KIND = {
    SlotKind.transport: CostCategory.transport,
    SlotKind.activity: CostCategory.activities,
    SlotKind.restaurant: CostCategory.eating_out,
    SlotKind.stay: CostCategory.accommodation,
    SlotKind.other: CostCategory.other,
}


def link_expense(session: Session, user_id: uuid.UUID, slot: Slot, option: SlotOption, booking: Booking,
                 member_names: dict[uuid.UUID, str]) -> Expense | None:
    """A booking with a price becomes one shared expense, split evenly, paid by whoever confirmed."""
    if booking.price_amount is None or not booking.price_currency or booking.travel_space_id is None:
        return None
    if session.scalar(select(Expense).where(Expense.booking_id == booking.id)):
        return None
    when: date = booking.start_day or date.today()
    expense = Expense(
        user_id=user_id, travel_space_id=booking.travel_space_id, name=option.title[:200],
        category=COST_BY_KIND[slot.kind], amount=booking.price_amount, currency=booking.price_currency,
        spent_on=when, paid_by=user_id, ledger_amount=booking.price_amount, fx_rate=1, fx_date="same",
        booking_id=booking.id,
    )
    session.add(expense)
    session.flush()
    ids = list(member_names)
    for member, own in zip(ids, even_split(booking.price_amount, len(ids)), strict=True):
        session.add(ExpenseSplit(
            user_id=user_id, expense_id=expense.id, name=member_names[member][:120], amount=own,
            member_user_id=member, ledger_amount=own,
        ))
    return expense
