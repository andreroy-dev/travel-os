"""The booking return loop (PRD v4 section 5.8): "Did you book?" and "This is the booking for X"."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import Role
from app.api.v1.routes.ledger import _member_names
from app.api.v1.routes.slots import SlotOut, _slot, _slot_out
from app.core.errors import AppError
from app.models import Booking, SlotOption, SlotStatus
from app.services.audit import record_audit
from app.services.itinerary_sync import sync_booking_itinerary
from app.services.return_loop import did_you_book, find_matches, link_expense
from app.services import tiles
from app.services.slots import notify_members

router = APIRouter()


class ConfirmIn(BaseModel):
    booking_id: UUID
    option_id: UUID | None = None
    # Split the cost with the group (everyone by default) or only these members. Anyone
    # who is not a viewer may confirm, and they are the one who paid.
    split: bool = True
    split_with: list[UUID] | None = None


@router.post("/slots/{slot_id}/options/{option_id}/open")
def open_option(slot_id: UUID, option_id: UUID, session: DbSession, user: CurrentUser) -> dict:
    """Follow an option's provider link. Remembered so the app can ask "Did you book?" afterwards."""
    slot, space = _slot(session, slot_id, user.id, Role.viewer)
    option = session.get(SlotOption, option_id)
    if option is None or option.slot_id != slot.id or not option.url:
        raise AppError(404, "That option has no link.")
    option.opened_by_id = user.id
    option.opened_at = datetime.now(UTC)
    option.prompt_dismissed_at = None
    session.commit()
    return {"url": option.url, "provider": option.provider}


@router.post("/slots/{slot_id}/options/{option_id}/not-booked")
def not_booked(slot_id: UUID, option_id: UUID, session: DbSession, user: CurrentUser) -> dict:
    """Answer "Did you book?" with "not yet": stop asking about this option."""
    slot, _ = _slot(session, slot_id, user.id, Role.viewer)
    option = session.get(SlotOption, option_id)
    if option is None or option.slot_id != slot.id:
        raise AppError(404, "Not found.")
    option.prompt_dismissed_at = datetime.now(UTC)
    session.commit()
    return {"ok": True}


@router.get("/return-loop")
def read_return_loop(session: DbSession, user: CurrentUser) -> dict:
    """Confirmations that look like a decision option, and links followed but not yet booked."""
    return {"matches": find_matches(session, user.id), "prompts": did_you_book(session, user.id)}


@router.post("/slots/{slot_id}/confirm-booking", response_model=SlotOut)
def confirm_booking(slot_id: UUID, body: ConfirmIn, session: DbSession, user: CurrentUser):
    """One tap: this booking is the one for this decision. The decision becomes Booked,
    the booking joins the trip, and a booking with a price becomes a shared expense."""
    slot, space = _slot(session, slot_id, user.id, Role.contributor)
    if slot.status == SlotStatus.booked:
        raise AppError(409, "This is already booked.")
    booking = session.get(Booking, body.booking_id)
    if booking is None or booking.user_id != user.id:
        raise AppError(404, "Booking not found.")
    if booking.travel_space_id not in (None, space.id):
        raise AppError(409, "That booking belongs to a different trip.")
    option_id = body.option_id or slot.decided_option_id
    option = session.get(SlotOption, option_id) if option_id else None
    if option is None or option.slot_id != slot.id:
        raise AppError(422, "Say which option this booking is for.")
    if slot.status == SlotStatus.open:
        slot.status = SlotStatus.decided
        slot.decided_option_id = option.id
        slot.decided_at = datetime.now(UTC)
    elif option.id != slot.decided_option_id:
        raise AppError(409, "That booking is for an option that was not chosen.")
    slot.status = SlotStatus.booked
    slot.booking_id = booking.id
    if booking.travel_space_id is None:
        booking.travel_space_id = space.id
        sync_booking_itinerary(session, booking)
    session.flush()
    tiles.mark_booked(session, slot, booking.id)
    names = _member_names(session, space)
    if not body.split:
        sharing = {user.id: names[user.id]}
    elif body.split_with:
        unknown = set(body.split_with) - set(names)
        if unknown:
            raise AppError(422, "You can only split with people on this trip.")
        sharing = {m: names[m] for m in {*body.split_with, user.id}}
    else:
        sharing = names
    expense = link_expense(session, user.id, slot, option, booking, sharing)
    record_audit(
        session, user.id, "slot", slot.id, "booked", travel_space_id=space.id,
        summary=f"Booked {slot.title}: {option.title}" + (" (cost added to expenses)" if expense else ""),
    )
    notify_members(
        session, space, user.id, "slot_booked", "Booked",
        f"{option.title} is booked for {slot.title} on {space.title}.",
    )
    session.commit()
    return _slot_out(session, space, slot, user.id)
