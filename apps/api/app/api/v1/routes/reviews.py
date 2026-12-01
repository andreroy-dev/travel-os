"""Cancellations and changes found in email, waiting for a person to decide.

Gmail sync never removes or rewrites a booking by itself. It saves a review; the
person whose inbox it came from, or the trip owner, applies it or keeps the booking
as it is. Other trip members see open reviews read-only.
"""

from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import func, or_, select

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import member_space_ids
from app.core.errors import AppError
from app.models import Booking, BookingReview, TravelSpace, User
from app.models.entities import BookingStatus, Notification
from app.models.living import Expense
from app.services.audit import record_audit
from app.services.ingest import REVIEW_KIND
from app.services.itinerary_sync import sync_booking_itinerary
from app.services.slots import notify_members
from app.services.timezones import is_valid_zone

router = APIRouter()

_FIELDS = ("starts_at", "ends_at", "location_label", "price_amount", "confirmation_reference")


class ApplyIn(BaseModel):
    # What to do with expenses already logged for this booking. None leaves them alone.
    expense: Literal["remove", "refund_pending"] | None = None


class MatchIn(BaseModel):
    booking_id: UUID


def _label(booking: Booking | None, review: BookingReview) -> str:
    if booking is None:
        return review.provider or review.email_subject or "A booking"
    place = (booking.location_label or "").strip()
    return f"{booking.provider} · {place}" if place else booking.provider


def _when(moment: datetime | str | None, zone: str | None) -> str | None:
    if moment is None:
        return None
    if isinstance(moment, str):
        try:
            moment = datetime.fromisoformat(moment)
        except ValueError:
            return moment
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    if is_valid_zone(zone):
        moment = moment.astimezone(ZoneInfo(zone))
    return moment.strftime("%a %-d %b %Y, %H:%M")


def _changes(booking: Booking | None, review: BookingReview) -> list[dict]:
    """Old vs new for each field the email changes, in the place's local time."""
    proposed = review.proposed or {}
    if review.kind != "modification" or not proposed:
        return []
    out = []
    for name in _FIELDS:
        if proposed.get(name) in (None, ""):
            continue
        new = proposed[name]
        old = getattr(booking, name) if booking is not None else None
        if name in ("starts_at", "ends_at"):
            zone = (
                proposed.get("end_timezone") or proposed.get("timezone")
                if name == "ends_at"
                else proposed.get("timezone")
            )
            old_zone = booking and (
                (booking.end_timezone or booking.timezone) if name == "ends_at" else booking.timezone
            )
            old_text, new_text = _when(old, old_zone), _when(new, zone)
        elif name == "price_amount":
            currency = proposed.get("price_currency") or (booking and booking.price_currency) or ""
            old_text = f"{old} {booking.price_currency or ''}".strip() if old is not None else None
            new_text = f"{new} {currency}".strip()
        else:
            old_text, new_text = (str(old) if old is not None else None), str(new)
        if old_text != new_text:
            out.append({"field": name, "old": old_text, "new": new_text})
    return out


def _can_decide(session, review: BookingReview, user_id: UUID) -> bool:
    if review.user_id == user_id:
        return True
    if review.travel_space_id is None:
        return False
    space = session.get(TravelSpace, review.travel_space_id)
    return space is not None and space.user_id == user_id


def _view(session, review: BookingReview, user_id: UUID) -> dict:
    booking = session.get(Booking, review.booking_id) if review.booking_id else None
    linked = 0
    if booking is not None:
        linked = session.scalar(
            select(func.count()).select_from(Expense).where(Expense.booking_id == booking.id)
        )
    owner = session.get(User, review.user_id)
    return {
        "id": review.id,
        "kind": review.kind,
        "match": review.match,
        "status": review.status,
        "booking_id": review.booking_id,
        "booking_status": booking.status if booking is not None else None,
        "travel_space_id": review.travel_space_id,
        "label": _label(booking, review),
        "email_subject": review.email_subject,
        "provider": review.provider,
        "found_in": (owner.display_name or "a member") if owner and owner.id != user_id else "your inbox",
        "changes": _changes(booking, review),
        "linked_expenses": linked,
        "can_decide": _can_decide(session, review, user_id),
        "created_at": review.created_at,
    }


def _load(session, review_id: UUID, user_id: UUID, decide: bool = True) -> BookingReview:
    review = session.get(BookingReview, review_id)
    visible = review is not None and (
        review.user_id == user_id
        or (review.travel_space_id is not None and review.travel_space_id in member_space_ids(session, user_id))
    )
    if not visible:
        raise AppError(404, "Not found.")
    if decide and not _can_decide(session, review, user_id):
        raise AppError(403, "Only the person whose email this was, or the trip owner, can decide.")
    if decide and review.status != "open":
        raise AppError(409, "This has already been decided.")
    return review


def _close(session, review: BookingReview, user_id: UUID, status: str) -> None:
    review.status = status
    review.decided_by = user_id
    review.decided_at = datetime.now(UTC)
    # The prompt is answered: the reminder no longer needs to sit unread.
    if not session.scalar(
        select(func.count())
        .select_from(BookingReview)
        .where(BookingReview.user_id == review.user_id, BookingReview.status == "open", BookingReview.id != review.id)
    ):
        for note in session.scalars(
            select(Notification).where(
                Notification.user_id == review.user_id,
                Notification.kind == REVIEW_KIND,
                Notification.read_at.is_(None),
            )
        ):
            note.read_at = review.decided_at


def _parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    moment = datetime.fromisoformat(value)
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def _apply_proposed(booking: Booking, proposed: dict) -> dict:
    changes: dict = {}
    for name in ("starts_at", "ends_at"):
        if proposed.get(name):
            new = _parse_time(proposed[name])
            changes[name] = [booking_iso(getattr(booking, name)), new.isoformat()]
            setattr(booking, name, new)
    for name in ("timezone", "end_timezone", "location_label", "price_currency", "confirmation_reference"):
        if proposed.get(name):
            changes[name] = [getattr(booking, name), proposed[name]]
            setattr(booking, name, proposed[name])
    if proposed.get("price_amount"):
        try:
            price = Decimal(str(proposed["price_amount"]))
        except InvalidOperation:
            price = None
        if price is not None:
            changes["price_amount"] = [str(booking.price_amount) if booking.price_amount is not None else None, str(price)]
            booking.price_amount = price
    return changes


def booking_iso(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment is not None else None


@router.get("/reviews")
def list_reviews(user: CurrentUser, session: DbSession, travel_space_id: UUID | None = None) -> list[dict]:
    spaces = member_space_ids(session, user.id)
    query = select(BookingReview).where(
        BookingReview.status == "open",
        or_(BookingReview.user_id == user.id, BookingReview.travel_space_id.in_(spaces)),
    )
    if travel_space_id is not None:
        query = query.where(BookingReview.travel_space_id == travel_space_id)
    rows = session.scalars(query.order_by(BookingReview.created_at.desc())).all()
    return [_view(session, row, user.id) for row in rows]


@router.post("/reviews/{review_id}/apply")
def apply_review(review_id: UUID, payload: ApplyIn, user: CurrentUser, session: DbSession) -> dict:
    review = _load(session, review_id, user.id)
    booking = session.get(Booking, review.booking_id) if review.booking_id else None
    if booking is None:
        raise AppError(422, "Choose which booking this email is about first.")
    label = _label(booking, review)
    if review.kind == "cancellation":
        changes = {"status": [booking.status.value, BookingStatus.cancelled.value]}
        booking.status = BookingStatus.cancelled
        action, verb = "cancel", "cancelled"
    else:
        changes = _apply_proposed(booking, review.proposed or {})
        if booking.status == BookingStatus.confirmed:
            booking.status = BookingStatus.modified
        action, verb = "update", "updated"
    sync_booking_itinerary(session, booking)

    expenses = session.scalars(select(Expense).where(Expense.booking_id == booking.id)).all()
    if payload.expense == "remove":
        for expense in expenses:
            session.delete(expense)
    elif payload.expense == "refund_pending":
        for expense in expenses:
            expense.refund_pending = True
    if expenses and payload.expense:
        changes["expenses"] = [len(expenses), payload.expense]

    record_audit(
        session, user.id, "booking", booking.id, action,
        travel_space_id=booking.travel_space_id,
        summary=f"{label} {verb} from an email",
        changes=changes,
    )
    _close(session, review, user.id, "applied")
    if booking.travel_space_id is not None:
        space = session.get(TravelSpace, booking.travel_space_id)
        if space is not None:
            who = user.display_name or "A member"
            notify_members(session, space, user.id, REVIEW_KIND, f"{label} {verb}", f"{who} {verb} it after an email from {booking.provider}.")
    session.commit()
    return _view(session, review, user.id)


@router.post("/reviews/{review_id}/keep")
def keep_review(review_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    review = _load(session, review_id, user.id)
    _close(session, review, user.id, "kept")
    session.commit()
    return _view(session, review, user.id)


@router.post("/reviews/{review_id}/match")
def match_review(review_id: UUID, payload: MatchIn, user: CurrentUser, session: DbSession) -> dict:
    review = _load(session, review_id, user.id)
    booking = session.get(Booking, payload.booking_id)
    if booking is None or booking.user_id != review.user_id:
        raise AppError(404, "Not found.")
    review.booking_id = booking.id
    review.travel_space_id = booking.travel_space_id
    review.match = "picked"
    session.commit()
    return _view(session, review, user.id)
