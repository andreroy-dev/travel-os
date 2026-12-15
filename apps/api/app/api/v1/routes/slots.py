"""Invites and shared decisions: slots, options and votes (PRD Phase 5, Parts F3 and T)."""

import secrets
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from urllib.parse import urlparse
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import Role, require_space, role_in_space
from app.core.errors import AppError
from app.models import (
    Booking,
    ItineraryItem,
    Slot,
    SlotKind,
    SlotOption,
    SlotStatus,
    SlotVote,
    TravelSpace,
    TripInvite,
    TripMember,
    User,
)
from app.models.entities import BookingCategory
from app.models.living import Expense, ExpenseSplit
from app.services.audit import record_audit
from app.services.compare import EXPLANATION, SORTS, rank
from app.services.provider_links import DISCLOSURE
from app.services import price_watch
from app.services.price_watch import is_watched, query_from_json, query_to_json
from app.services.providers import registry
from app.services.slots import LABELS, decide, leaders, notify_members, voter_ids
from app.services import tiles
from app.services.trip_cities import norm, sync_trip_cities
from app.services.notify import notify

router = APIRouter()

_KIND_NAMES = {"stay": "stays", "transport": "flights", "activity": "activities", "restaurant": "restaurants"}

INVITE_DAYS = 14


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


# ---------------------------------------------------------------- invites


class InviteIn(BaseModel):
    # Everyone joins as a viewer; the owner picks their role on the People screen afterwards.
    # A personal link names who it is for and works once. An open link (open=True) works for anyone.
    invitee_name: str | None = Field(default=None, max_length=80)
    open: bool = False
    days: int = Field(default=INVITE_DAYS, ge=1, le=60)


class InviteOut(BaseModel):
    id: UUID
    token: str
    role: Role
    invitee_name: str | None
    single_use: bool
    used: bool
    expires_at: datetime
    revoked: bool


class InvitePreview(BaseModel):
    trip_title: str
    invited_by: str | None
    invitee_name: str | None
    role: Role
    already_member: bool


class AcceptOut(BaseModel):
    travel_space_id: UUID
    role: Role


def _invite_out(i: TripInvite) -> InviteOut:
    return InviteOut(
        id=i.id, token=i.token, role=Role.viewer, invitee_name=i.invitee_name, single_use=i.single_use,
        used=i.used_at is not None, expires_at=i.expires_at, revoked=i.revoked_at is not None,
    )


def _live_invite(session, token: str, user_id: UUID) -> TripInvite:
    invite = session.scalar(select(TripInvite).where(TripInvite.token == token))
    if invite is None:
        raise AppError(404, "This invite does not exist.")
    if invite.revoked_at is not None or _aware(invite.expires_at) < datetime.now(UTC):
        raise AppError(410, "This invite has expired or was withdrawn.")
    if invite.single_use and invite.used_by_id is not None and invite.used_by_id != user_id:
        raise AppError(410, "This invite was made for someone else and has already been used.")
    return invite


@router.post("/travel-spaces/{space_id}/invites", response_model=InviteOut, status_code=201)
def create_invite(space_id: UUID, body: InviteIn, session: DbSession, user: CurrentUser):
    space = require_space(session, space_id, user.id, Role.owner)
    name = (body.invitee_name or "").strip() or None
    if not body.open and name is None:
        raise AppError(422, "Say who this link is for.")
    invite = TripInvite(
        travel_space_id=space.id,
        token=secrets.token_urlsafe(24),
        role=Role.viewer,
        invitee_name=name,
        single_use=not body.open,
        created_by_id=user.id,
        expires_at=datetime.now(UTC) + timedelta(days=body.days),
    )
    session.add(invite)
    space.is_group = True
    session.flush()
    record_audit(
        session, user.id, "invite", invite.id, "created", travel_space_id=space.id,
        summary=f"Created an invite link for {name}" if name else "Created an open invite link",
    )
    session.commit()
    return _invite_out(invite)


@router.get("/travel-spaces/{space_id}/invites", response_model=list[InviteOut])
def list_invites(space_id: UUID, session: DbSession, user: CurrentUser):
    require_space(session, space_id, user.id, Role.owner)
    rows = session.scalars(
        select(TripInvite)
        .where(TripInvite.travel_space_id == space_id, TripInvite.revoked_at.is_(None))
        .order_by(TripInvite.created_at.desc())
    ).all()
    now = datetime.now(UTC)
    return [
        _invite_out(i) for i in rows
        if _aware(i.expires_at) >= now and not (i.single_use and i.used_at is not None)
    ]


@router.delete("/travel-spaces/{space_id}/invites/{invite_id}", status_code=204)
def revoke_invite(space_id: UUID, invite_id: UUID, session: DbSession, user: CurrentUser):
    require_space(session, space_id, user.id, Role.owner)
    invite = session.get(TripInvite, invite_id)
    if invite is None or invite.travel_space_id != space_id:
        raise AppError(404, "Not found.")
    if invite.revoked_at is None:
        invite.revoked_at = datetime.now(UTC)
        record_audit(
            session, user.id, "invite", invite.id, "revoked", travel_space_id=space_id,
            summary="Withdrew an invite link",
        )
        session.commit()


@router.get("/invites/{token}", response_model=InvitePreview)
def preview_invite(token: str, session: DbSession, user: CurrentUser):
    invite = _live_invite(session, token, user.id)
    space = session.get(TravelSpace, invite.travel_space_id)
    inviter = session.get(User, invite.created_by_id) if invite.created_by_id else None
    return InvitePreview(
        trip_title=space.title,
        invited_by=inviter.display_name if inviter else None,
        invitee_name=invite.invitee_name,
        role=Role.viewer,
        already_member=role_in_space(session, space, user.id) is not None,
    )


@router.post("/invites/{token}/accept", response_model=AcceptOut)
def accept_invite(token: str, session: DbSession, user: CurrentUser):
    invite = _live_invite(session, token, user.id)
    space = session.get(TravelSpace, invite.travel_space_id)
    existing = role_in_space(session, space, user.id)
    if existing is not None:  # opening your own or an already-used link changes nothing
        return AcceptOut(travel_space_id=space.id, role=existing)
    space.is_group = True
    session.add(
        TripMember(
            travel_space_id=space.id, user_id=user.id, role=Role.viewer,
            invited_by_id=invite.created_by_id,
        )
    )
    if invite.used_at is None:
        invite.used_at = datetime.now(UTC)
        invite.used_by_id = user.id
    record_audit(
        session, user.id, "member", user.id, "joined", travel_space_id=space.id,
        summary=f"{user.display_name} joined as a viewer",
    )
    notify_members(
        session, space, user.id, "member_joined", "Someone joined your trip",
        f"{user.display_name} joined {space.title} as a viewer. Choose what they can do on the People screen.",
        only={space.user_id},
    )
    session.commit()
    return AcceptOut(travel_space_id=space.id, role=Role.viewer)


# ------------------------------------------------------------------ slots


TIME_RE = r"^([01]\d|2[0-3]):[0-5]\d$"


class SlotIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    kind: SlotKind = SlotKind.other
    day: date | None = None
    end_day: date | None = None
    # When it happens, "HH:MM". It goes on that day of the itinerary once decided.
    time: str | None = Field(default=None, pattern=TIME_RE)
    # The trip city it happens in; a flight's `city` is where it leaves from and `to_city` where it lands.
    city: str | None = Field(default=None, max_length=120)
    to_city: str | None = Field(default=None, max_length=120)
    deadline: date | None = None


class SlotPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    day: date | None = None
    end_day: date | None = None
    time: str | None = Field(default=None, pattern=TIME_RE)
    clear_time: bool = False
    clear_day: bool = False
    city: str | None = Field(default=None, max_length=120)
    to_city: str | None = Field(default=None, max_length=120)


class OptionIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    notes: str | None = None
    estimated_cost: Decimal | None = None
    currency: str | None = Field(default=None, max_length=3)
    provider: str | None = Field(default=None, max_length=64)
    url: str | None = Field(default=None, max_length=1000)
    free_cancellation: bool | None = None
    breakfast_included: bool | None = None
    rating: Decimal | None = Field(default=None, ge=0, le=10)
    # From a live listing (Discover): lets the price be checked again and the group told
    # when it changes. `listing_query` is the `query` the search response returned.
    provider_id: str | None = Field(default=None, max_length=64)
    external_id: str | None = Field(default=None, max_length=255)
    listing_query: dict | None = None
    details: dict | None = None


class SuggestIn(OptionIn):
    kind: SlotKind = SlotKind.stay
    # Older apps sent these to add to an existing decision; every tile now gets its own.
    slot_id: UUID | None = None  # add to this decision; without it the tile opens its own
    decision_title: str | None = Field(default=None, max_length=160)
    # The day the suggester has in mind, their message to the group, and the tile itself.
    day: date | None = None
    note: str | None = Field(default=None, max_length=500)
    listing: dict | None = None
    tab: str | None = Field(default=None, max_length=20)


class VoteIn(BaseModel):
    option_id: UUID


class CloseIn(BaseModel):
    option_id: UUID | None = None


class BookIn(BaseModel):
    booking_id: UUID


class SplitOut(BaseModel):
    user_id: UUID | None
    name: str
    amount: Decimal


class ExpenseOut(BaseModel):
    id: UUID
    amount: Decimal
    currency: str
    paid_by: str | None
    splits: list[SplitOut]


class BookingOut(BaseModel):
    id: UUID
    provider: str | None
    confirmation_reference: str | None
    booked_by_id: UUID | None
    booked_by: str | None


class OptionOut(BaseModel):
    id: UUID
    title: str
    notes: str | None
    estimated_cost: Decimal | None
    currency: str | None
    provider: str | None = None
    url: str | None = None
    price_observed_at: datetime | None = None
    free_cancellation: bool | None = None
    breakfast_included: bool | None = None
    rating: Decimal | None = None
    score: float | None = None
    provider_id: str | None = None
    details: dict | None = None
    price_previous: Decimal | None = None
    price_checked_at: datetime | None = None
    availability: str | None = None
    # True when the price is re-checked with the provider (a live listing).
    live_price: bool = False
    # How to read the price, e.g. "Recent price, check live" for cached flight fares.
    price_label: str | None = None
    suggested_by: str | None
    votes: int
    leading: bool
    chosen: bool


class SlotOut(BaseModel):
    id: UUID
    travel_space_id: UUID
    title: str
    kind: SlotKind
    day: date | None
    end_day: date | None = None
    time: str | None = None
    city: str | None = None
    to_city: str | None = None
    deadline: date | None
    status: SlotStatus
    label: str
    options: list[OptionOut]
    my_vote: UUID | None
    voters: int
    voted: int
    tie: bool
    decided_option_id: UUID | None
    booking_id: UUID | None
    note: str | None = None
    listing: dict | None = None
    source: str | None = None
    suggested_by: str | None = None
    created_by_id: UUID | None = None
    itinerary_item_id: UUID | None = None
    created_at: datetime | None = None
    booking: BookingOut | None = None
    expense: ExpenseOut | None = None


def _booking_and_expense(session, slot: Slot) -> tuple[BookingOut | None, ExpenseOut | None]:
    if slot.booking_id is None:
        return None, None
    booking = session.get(Booking, slot.booking_id)
    if booking is None:
        return None, None
    who = session.get(User, booking.user_id) if booking.user_id else None
    out = BookingOut(
        id=booking.id, provider=booking.provider, confirmation_reference=booking.confirmation_reference,
        booked_by_id=booking.user_id, booked_by=who.display_name if who else None,
    )
    expense = session.scalar(select(Expense).where(Expense.booking_id == booking.id))
    if expense is None:
        return out, None
    payer = session.get(User, expense.paid_by) if expense.paid_by else None
    splits = session.scalars(select(ExpenseSplit).where(ExpenseSplit.expense_id == expense.id)).all()
    return out, ExpenseOut(
        id=expense.id, amount=expense.amount, currency=expense.currency,
        paid_by=payer.display_name if payer else None,
        splits=[SplitOut(user_id=sp.member_user_id, name=sp.name, amount=sp.amount) for sp in splits],
    )


def _slot_out(session, space: TravelSpace, slot: Slot, user_id: UUID) -> SlotOut:
    voters = voter_ids(session, space)
    options = session.scalars(
        select(SlotOption).where(SlotOption.slot_id == slot.id).order_by(SlotOption.created_at)
    ).all()
    votes = session.scalars(select(SlotVote).where(SlotVote.slot_id == slot.id)).all()
    counted = [v for v in votes if v.user_id in voters]
    top = set(leaders(session, slot, voters))
    names = {
        u.id: u.display_name
        for u in session.scalars(
            select(User).where(User.id.in_({o.suggested_by_id for o in options if o.suggested_by_id}))
        )
    }
    mine = next((v.option_id for v in votes if v.user_id == user_id), None)
    creator = session.get(User, slot.created_by_id) if slot.created_by_id else None
    item = tiles.item_for(session, slot)
    booking_out, expense_out = _booking_and_expense(session, slot)
    return SlotOut(
        booking=booking_out, expense=expense_out, end_day=slot.end_day, time=slot.time, city=slot.city, to_city=slot.to_city,
        note=slot.note, listing=slot.listing, source=slot.source,
        suggested_by="Vyago" if slot.source == "assistant" else (creator.display_name if creator else None),
        created_by_id=slot.created_by_id, itinerary_item_id=item.id if item else None,
        created_at=slot.created_at,
        id=slot.id, travel_space_id=slot.travel_space_id, title=slot.title, kind=slot.kind,
        day=slot.day, deadline=slot.deadline, status=slot.status, label=LABELS[slot.status],
        options=[
            OptionOut(
                id=o.id, title=o.title, notes=o.notes, estimated_cost=o.estimated_cost,
                currency=o.currency, provider=o.provider, url=o.url,
                price_observed_at=o.price_observed_at, free_cancellation=o.free_cancellation,
                breakfast_included=o.breakfast_included, rating=o.rating, suggested_by=names.get(o.suggested_by_id),
                provider_id=o.provider_id, details=o.details, price_previous=o.price_previous,
                price_checked_at=o.price_checked_at, availability=o.availability,
                live_price=is_watched(o), price_label=_price_label(o.provider_id),
                votes=sum(1 for v in counted if v.option_id == o.id),
                leading=o.id in top, chosen=o.id == slot.decided_option_id,
            )
            for o in options
        ],
        my_vote=mine, voters=len(voters), voted=len(counted), tie=len(top) > 1,
        decided_option_id=slot.decided_option_id, booking_id=slot.booking_id,
    )


def _price_label(provider_id: str | None) -> str | None:
    adapter = registry.live_adapter(provider_id) if provider_id else None
    return getattr(adapter.record, "price_label", None) if adapter else None


def _slot(session, slot_id: UUID, user_id: UUID, need: Role) -> tuple[Slot, TravelSpace]:
    slot = session.get(Slot, slot_id)
    if slot is None:
        raise AppError(404, "Not found.")
    return slot, require_space(session, slot.travel_space_id, user_id, need)


@router.post("/travel-spaces/{space_id}/slots", response_model=SlotOut, status_code=201)
def create_slot(space_id: UUID, body: SlotIn, session: DbSession, user: CurrentUser):
    space = require_space(session, space_id, user.id, Role.contributor)
    city, to_city = _check_cities(session, space, body.kind, body.city, body.to_city)
    day, end_day = _check_day(space, body.day), _check_day(space, body.end_day)
    if body.kind == SlotKind.stay:
        _check_stay_free(session, space, day, end_day)
    slot = Slot(
        travel_space_id=space.id, title=body.title.strip(), kind=body.kind, day=day, city=city, to_city=to_city,
        end_day=end_day, time=body.time, source="member",
        deadline=body.deadline, created_by_id=user.id,
    )
    session.add(slot)
    session.flush()
    record_audit(
        session, user.id, "slot", slot.id, "created", travel_space_id=space.id,
        summary=f"Opened a decision: {slot.title}",
    )
    notify_members(
        session, space, user.id, "slot_new", "New decision to weigh in on",
        f"{user.display_name} opened \"{slot.title}\" on {space.title}.",
    )
    session.commit()
    return _slot_out(session, space, slot, user.id)


@router.get("/travel-spaces/{space_id}/slots", response_model=list[SlotOut])
def list_slots(space_id: UUID, session: DbSession, user: CurrentUser):
    space = require_space(session, space_id, user.id, Role.viewer)
    rows = session.scalars(
        select(Slot).where(Slot.travel_space_id == space.id).order_by(Slot.created_at)
    ).all()
    return [_slot_out(session, space, s, user.id) for s in rows]


def _check_link(url: str | None) -> str | None:
    if not url:
        return None
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise AppError(422, "A listing link must be an http or https address.")
    return url.strip()


_DETAIL_KEYS = {
    "start_at", "end_at", "duration_minutes", "stops", "price_level", "price_basis", "image_url",
    "address", "city", "country", "category", "airline", "flight_number", "origin", "destination",
    "room", "board", "review_count", "booking_mode", "availability",
}


def _clean_details(details: dict | None) -> dict | None:
    """Keep the listing facts the trip shows (times, stops, room...), small scalars only."""
    if not details:
        return None
    out = {k: v for k, v in details.items() if k in _DETAIL_KEYS and (v is None or isinstance(v, (str, int, float, bool)))}
    return {k: (v[:200] if isinstance(v, str) else v) for k, v in out.items()} or None


def _clean_query(query: dict | None) -> dict | None:
    if not query:
        return None
    try:
        return query_to_json(query_from_json(query))
    except (TypeError, ValueError) as exc:
        raise AppError(422, "The listing search could not be read.") from exc


def _new_option(session, slot: Slot, space: TravelSpace, body: OptionIn, user, quiet: bool = False) -> SlotOption:
    if slot.status != SlotStatus.open:
        raise AppError(409, "This decision is closed. Reopen it to add options.")
    option = SlotOption(
        slot_id=slot.id, title=body.title.strip(), notes=body.notes,
        estimated_cost=body.estimated_cost, currency=(body.currency or "").upper() or None,
        provider=(body.provider or "").strip() or None, url=_check_link(body.url),
        price_observed_at=datetime.now(UTC) if body.estimated_cost is not None and body.provider else None,
        free_cancellation=body.free_cancellation, breakfast_included=body.breakfast_included,
        rating=body.rating, suggested_by_id=user.id,
        provider_id=(body.provider_id or "").strip() or None,
        external_id=(body.external_id or "").strip() or None,
        listing_query=_clean_query(body.listing_query),
        details=_clean_details(body.details),
    )
    if option.provider_id and option.external_id and option.estimated_cost is not None:
        option.price_checked_at = datetime.now(UTC)
        option.availability = "available"
    session.add(option)
    session.flush()
    record_audit(
        session, user.id, "slot", slot.id, "option_added", travel_space_id=space.id,
        summary=f"Suggested {option.title} for {slot.title}",
    )
    if not quiet:
        notify_members(
            session, space, user.id, "slot_option", "New suggestion",
            f"{user.display_name} suggested {option.title} for {slot.title}.",
        )
    return option


@router.post("/slots/{slot_id}/options", response_model=SlotOut, status_code=201)
def add_option(slot_id: UUID, body: OptionIn, session: DbSession, user: CurrentUser):
    slot, space = _slot(session, slot_id, user.id, Role.contributor)
    _new_option(session, slot, space, body, user)
    session.commit()
    return _slot_out(session, space, slot, user.id)


def _check_cities(session, space: TravelSpace, kind: SlotKind, city: str | None, to_city: str | None) -> tuple[str | None, str | None]:
    """A decision's city must be one of the trip's cities (flights may leave from or land anywhere)."""
    trip_cities = sync_trip_cities(session, space)
    if len(trip_cities) < 2:
        # One place (or none yet): a city is optional and whatever is typed is fine. The trip's cities can be changed any time.
        known = {norm(c.name): c.name for c in trip_cities}
        return (
            known.get(norm(city or ""), (city or "").strip() or None),
            known.get(norm(to_city or ""), (to_city or "").strip() or None),
        )
    known = {norm(c.name): c.name for c in trip_cities}

    def one(value: str | None, free: bool) -> str | None:
        name = (value or "").strip()
        if not name:
            return None
        if norm(name) in known:
            return known[norm(name)]
        if free:
            return name
        raise AppError(422, f"{name} is not one of this trip's cities. Add it to the trip first.")

    return one(city, free=kind == SlotKind.transport), one(to_city, free=True)


def _check_stay_free(session, space: TravelSpace, start: date | None, end: date | None) -> None:
    """A stay decision may only cover nights with no confirmed stay (a booking or a booked decision)."""
    if start is None or end is None:
        return
    for booking in session.scalars(
        select(Booking).where(Booking.travel_space_id == space.id, Booking.category == BookingCategory.accommodation)
    ):
        if booking.starts_at and booking.ends_at and booking.starts_at.date() < end and start < booking.ends_at.date():
            raise AppError(409, "You already have a confirmed stay on some of those nights.")


def _check_day(space: TravelSpace, day: date | None) -> date | None:
    if day is None:
        return None
    if space.start_date and day < space.start_date:
        raise AppError(422, "That day is before this trip.")
    if space.end_date and day > space.end_date:
        raise AppError(422, "That day is after this trip.")
    return day


@router.post("/travel-spaces/{space_id}/suggest", response_model=SlotOut, status_code=201)
def suggest_to_trip(space_id: UUID, body: SuggestIn, session: DbSession, user: CurrentUser):
    """Suggest a Discover tile for a day of the trip. Each tile is its own decision on the Decisions tab."""
    space = require_space(session, space_id, user.id, Role.contributor)
    listing = tiles.clean_listing(body.listing, body.tab)
    kind = tiles.slot_kind(body.tab, listing, body.kind)
    title = body.title.strip()
    note = (body.note or body.notes or "").strip() or None
    if body.slot_id is not None:
        slot = session.get(Slot, body.slot_id)
        if slot is None or slot.travel_space_id != space.id:
            raise AppError(404, "That decision is not on this trip.")
        if kind != slot.kind and slot.kind != SlotKind.other:
            raise AppError(422, f"This decision is for {_KIND_NAMES.get(slot.kind.value, 'something else')}, so it can't take this one.")
        _new_option(session, slot, space, body.model_copy(update={"notes": note}), user, quiet=True)
        record_audit(
            session, user.id, "slot", slot.id, "created", travel_space_id=space.id,
            summary=f"Added {title} to {slot.title}",
        )
        notify_members(
            session, space, user.id, "slot_option", "New suggestion",
            f"{user.display_name} added {title} to \"{slot.title}\"." + (f" \u201c{note[:120]}\u201d" if note else ""),
        )
        session.commit()
        return _slot_out(session, space, slot, user.id)
    slot = Slot(
        travel_space_id=space.id, title=title[:160], kind=kind, day=_check_day(space, body.day),
        note=note, listing=listing, source="member", created_by_id=user.id,
    )
    session.add(slot)
    session.flush()
    record_audit(
        session, user.id, "slot", slot.id, "created", travel_space_id=space.id,
        summary=f"Suggested {title}" + (f" for {slot.day.isoformat()}" if slot.day else ""),
    )
    when = f" on {slot.day.strftime('%a %-d %b')}" if slot.day else ""
    notify_members(
        session, space, user.id, "slot_new", "New suggestion",
        f"{user.display_name} suggested {title}{when} for {space.title}." + (f" \u201c{note[:120]}\u201d" if note else ""),
    )
    # The tile is the only option; keep the note on the slot, not repeated on the option.
    _new_option(session, slot, space, body.model_copy(update={"notes": None}), user, quiet=True)
    session.commit()
    return _slot_out(session, space, slot, user.id)


@router.get("/slots/{slot_id}", response_model=SlotOut)
def read_slot(slot_id: UUID, session: DbSession, user: CurrentUser):
    slot, space = _slot(session, slot_id, user.id, Role.viewer)
    return _slot_out(session, space, slot, user.id)


@router.patch("/slots/{slot_id}", response_model=SlotOut)
def edit_slot(slot_id: UUID, body: SlotPatch, session: DbSession, user: CurrentUser):
    """Rename a decision or set its day, check-out day and time. The owner, an editor or its creator."""
    slot, space = _slot(session, slot_id, user.id, Role.contributor)
    if user.id != slot.created_by_id and role_in_space(session, space, user.id) not in (Role.owner, Role.editor):
        raise AppError(403, "Only the trip owner, an editor or whoever opened this can change it.")
    if body.title is not None:
        slot.title = body.title.strip()
    if body.clear_day:
        slot.day = None
        slot.end_day = None
    if body.day is not None:
        slot.day = _check_day(space, body.day)
    if body.end_day is not None:
        slot.end_day = _check_day(space, body.end_day)
    if body.clear_time:
        slot.time = None
    if body.time is not None:
        slot.time = body.time
    if "city" in body.model_fields_set or "to_city" in body.model_fields_set:
        city, to_city = _check_cities(session, space, slot.kind, body.city, body.to_city)
        if "city" in body.model_fields_set:
            slot.city = city
        if "to_city" in body.model_fields_set:
            slot.to_city = to_city
    if slot.kind == SlotKind.stay and slot.status != SlotStatus.booked and (body.day or body.end_day):
        _check_stay_free(session, space, slot.day, slot.end_day)
    if slot.status in (SlotStatus.decided, SlotStatus.booked):
        option = session.get(SlotOption, slot.decided_option_id) if slot.decided_option_id else None
        if tiles.item_for(session, slot) is not None:
            tiles.place_on_itinerary(session, space, slot, option.title if option else slot.title, option.listing_query if option else None)
    session.commit()
    return _slot_out(session, space, slot, user.id)


@router.post("/slots/{slot_id}/accept", response_model=SlotOut)
def accept_slot(slot_id: UUID, session: DbSession, user: CurrentUser):
    """The group says go: the tile is decided and goes on its day of the itinerary."""
    slot, space = _slot(session, slot_id, user.id, Role.editor)
    if slot.status == SlotStatus.booked:
        raise AppError(409, "This is already booked.")
    if slot.status == SlotStatus.decided and tiles.item_for(session, slot) is not None:
        return _slot_out(session, space, slot, user.id)
    options = session.scalars(select(SlotOption).where(SlotOption.slot_id == slot.id)).all()
    if not options:
        raise AppError(409, "There is nothing on this decision to accept.")
    if slot.status != SlotStatus.decided:
        if slot.status == SlotStatus.declined:
            slot.status = SlotStatus.open
        leader = leaders(session, slot, voter_ids(session, space))
        choice = slot.decided_option_id or (leader[0] if len(leader) == 1 else options[0].id)
        decide(session, space, slot, choice)
    option = session.get(SlotOption, slot.decided_option_id)
    tiles.place_on_itinerary(session, space, slot, option.title if option else slot.title, option.listing_query if option else None)
    record_audit(
        session, user.id, "slot", slot.id, "accepted", travel_space_id=space.id,
        summary=f"Said yes to {slot.title}" + (f" on {slot.day.isoformat()}" if slot.day else ""),
    )
    notify_members(
        session, space, user.id, "slot_decided", "It's on the plan",
        f"{slot.title} is on the itinerary for {space.title}. Not booked yet.",
    )
    session.commit()
    return _slot_out(session, space, slot, user.id)


@router.post("/slots/{slot_id}/decline", response_model=SlotOut)
def decline_slot(slot_id: UUID, session: DbSession, user: CurrentUser):
    """The group says no. Takes it off the itinerary if it was there."""
    slot, space = _slot(session, slot_id, user.id, Role.editor)
    if slot.status == SlotStatus.booked:
        raise AppError(409, "This is booked. Cancel the booking first.")
    slot.status = SlotStatus.declined
    slot.decided_option_id = None
    slot.decided_at = None
    tiles.remove_from_itinerary(session, slot)
    record_audit(
        session, user.id, "slot", slot.id, "declined", travel_space_id=space.id,
        summary=f"Said no to {slot.title}",
    )
    session.commit()
    return _slot_out(session, space, slot, user.id)


def _delete_slot(session, slot: Slot) -> None:
    if slot.status == SlotStatus.booked:
        # Booked means it already lives on the itinerary (and in Bookings and Money): keep those,
        # just let go of the decision.
        for item in session.scalars(select(ItineraryItem).where(ItineraryItem.slot_id == slot.id)).all():
            item.slot_id = None
    else:
        tiles.remove_from_itinerary(session, slot)
    for vote_row in session.scalars(select(SlotVote).where(SlotVote.slot_id == slot.id)).all():
        session.delete(vote_row)
    slot.decided_option_id = None
    session.flush()
    for option in session.scalars(select(SlotOption).where(SlotOption.slot_id == slot.id)).all():
        session.delete(option)
    session.flush()
    session.delete(slot)


@router.delete("/slots/{slot_id}", status_code=204)
def delete_slot(slot_id: UUID, session: DbSession, user: CurrentUser):
    """The owner, or whoever suggested it, can take a suggestion away. Booked ones stay."""
    slot, space = _slot(session, slot_id, user.id, Role.viewer)
    if user.id not in {space.user_id, slot.created_by_id}:
        raise AppError(403, "Only the trip owner or whoever suggested this can remove it.")
    if slot.status == SlotStatus.booked:
        raise AppError(409, "This is booked, so it stays on the trip.")
    record_audit(
        session, user.id, "slot", slot.id, "deleted", travel_space_id=space.id,
        summary=f"Removed the suggestion {slot.title}",
    )
    _delete_slot(session, slot)
    session.commit()


@router.delete("/travel-spaces/{space_id}/slots")
def clear_slots(space_id: UUID, session: DbSession, user: CurrentUser) -> dict:
    """Owner only: remove every decision on the trip, booked ones included. A booked decision is
    already on the itinerary, so its itinerary item, booking and expense stay; only the card goes."""
    space = require_space(session, space_id, user.id, Role.owner)
    rows = session.scalars(select(Slot).where(Slot.travel_space_id == space.id)).all()
    for slot in rows:
        _delete_slot(session, slot)
    if rows:
        record_audit(
            session, user.id, "slot", space.id, "cleared", travel_space_id=space.id,
            summary=f"Cleared {len(rows)} decisions",
        )
    session.commit()
    return {"removed": len(rows)}


class CompareOut(BaseModel):
    slot_id: UUID
    title: str
    sort: str
    explanation: str
    disclosure: str
    options: list[OptionOut]


@router.get("/slots/{slot_id}/compare", response_model=CompareOut)
def compare_options(slot_id: UUID, session: DbSession, user: CurrentUser, sort: str = "best"):
    """The options on a decision ranked by best match, lowest price or free cancellation."""
    if sort not in SORTS:
        raise AppError(422, "Sort by best, price or cancellation.")
    slot, space = _slot(session, slot_id, user.id, Role.viewer)
    out = _slot_out(session, space, slot, user.id)
    by_id = {o.id: o for o in out.options}
    rows = session.scalars(select(SlotOption).where(SlotOption.slot_id == slot.id)).all()
    ranked = rank(list(rows), {o.id: o.votes for o in out.options}, sort)
    return CompareOut(
        slot_id=slot.id, title=slot.title, sort=sort, explanation=EXPLANATION, disclosure=DISCLOSURE,
        options=[by_id[o.id].model_copy(update={"score": score}) for o, score in ranked],
    )


@router.post("/slots/{slot_id}/vote", response_model=SlotOut)
def vote(slot_id: UUID, body: VoteIn, session: DbSession, user: CurrentUser):
    slot, space = _slot(session, slot_id, user.id, Role.contributor)
    if slot.status == SlotStatus.booked:
        raise AppError(409, "This is already booked.")
    option = session.get(SlotOption, body.option_id)
    if option is None or option.slot_id != slot.id:
        raise AppError(404, "That option is not on this decision.")
    row = session.scalar(
        select(SlotVote).where(SlotVote.slot_id == slot.id, SlotVote.user_id == user.id)
    )
    if row is None:
        session.add(SlotVote(slot_id=slot.id, option_id=option.id, user_id=user.id))
    elif row.option_id != option.id:
        row.option_id = option.id
        row.updated_at = datetime.now(UTC)
    record_audit(
        session, user.id, "slot", slot.id, "voted", travel_space_id=space.id,
        summary=f"Voted for {option.title} on {slot.title}",
    )
    if (
        slot.status == SlotStatus.decided
        and option.id != slot.decided_option_id
        and user.id != space.user_id
    ):
        notify(
            session, space.user_id, "slot_vote_changed", "A vote changed after you decided",
            f"{user.display_name} now prefers {option.title} for {slot.title}. Reopen the decision?",
            space.id,
        )
    session.commit()
    return _slot_out(session, space, slot, user.id)


@router.post("/slots/{slot_id}/close", response_model=SlotOut)
def close_slot(slot_id: UUID, body: CloseIn, session: DbSession, user: CurrentUser):
    slot, space = _slot(session, slot_id, user.id, Role.owner)
    if slot.status != SlotStatus.open:
        raise AppError(409, "This decision is already closed.")
    option = decide(session, space, slot, body.option_id)
    tiles.place_on_itinerary(session, space, slot, option.title, option.listing_query)
    record_audit(
        session, user.id, "slot", slot.id, "decided", travel_space_id=space.id,
        summary=f"Decided {option.title} for {slot.title}",
    )
    notify_members(
        session, space, user.id, "slot_decided", "Decision made",
        f"{option.title} is chosen for {slot.title} on {space.title}. Not booked yet.",
    )
    session.commit()
    return _slot_out(session, space, slot, user.id)


@router.post("/slots/{slot_id}/reopen", response_model=SlotOut)
def reopen_slot(slot_id: UUID, session: DbSession, user: CurrentUser):
    slot, space = _slot(session, slot_id, user.id, Role.owner)
    if slot.status != SlotStatus.decided:
        raise AppError(409, "Only a decided, unbooked decision can be reopened.")
    slot.status = SlotStatus.open
    slot.decided_option_id = None
    slot.decided_at = None
    tiles.remove_from_itinerary(session, slot)
    record_audit(
        session, user.id, "slot", slot.id, "reopened", travel_space_id=space.id,
        summary=f"Reopened {slot.title}",
    )
    notify_members(
        session, space, user.id, "slot_reopened", "Decision reopened",
        f"{user.display_name} reopened \"{slot.title}\" on {space.title}. Votes count again.",
    )
    session.commit()
    return _slot_out(session, space, slot, user.id)


@router.get("/slots/{slot_id}/bookable")
def bookable(slot_id: UUID, session: DbSession, user: CurrentUser) -> list[dict]:
    """The trip's bookings anyone who can vote may link to this decision (not already linked to another one)."""
    slot, space = _slot(session, slot_id, user.id, Role.contributor)
    taken = set(
        session.scalars(
            select(Slot.booking_id).where(Slot.travel_space_id == space.id, Slot.booking_id.is_not(None), Slot.id != slot.id)
        ).all()
    )
    rows = session.scalars(
        select(Booking)
        .where(
            (Booking.travel_space_id == space.id)
            | (Booking.travel_space_id.is_(None) & (Booking.user_id == user.id))  # your own, not filed on a trip yet
        )
        .order_by(Booking.starts_at)
    ).all()
    return [
        {
            "id": str(b.id), "category": b.category.value, "provider": b.provider,
            "confirmation_reference": b.confirmation_reference,
            "starts_at": b.starts_at.isoformat() if b.starts_at else None,
            "ends_at": b.ends_at.isoformat() if b.ends_at else None,
            "location_label": b.location_label,
            "price_amount": str(b.price_amount) if b.price_amount is not None else None,
            "price_currency": b.price_currency,
            "likely": b.category.value in _KIND_CATEGORIES.get(slot.kind.value, set()),
        }
        for b in rows
        if b.id not in taken and b.status.value != "cancelled"
    ]


_KIND_CATEGORIES = {
    "stay": {"accommodation"},
    "transport": {"flight", "train", "bus", "ferry", "transfer", "cruise", "car_rental"},
    "activity": {"activity"},
    "restaurant": {"restaurant"},
}


@router.post("/slots/{slot_id}/book", response_model=SlotOut)
def mark_booked(slot_id: UUID, body: BookIn, session: DbSession, user: CurrentUser):
    slot, space = _slot(session, slot_id, user.id, Role.contributor)
    if slot.status != SlotStatus.decided:
        raise AppError(409, "Decide an option before marking it booked.")
    booking = session.get(Booking, body.booking_id)
    if booking is None or booking.travel_space_id != space.id:
        raise AppError(404, "That booking is not on this trip.")
    slot.status = SlotStatus.booked
    slot.booking_id = booking.id
    tiles.mark_booked(session, slot, booking.id)
    record_audit(
        session, user.id, "slot", slot.id, "booked", travel_space_id=space.id,
        summary=f"Booked {slot.title}",
    )
    chosen = session.get(SlotOption, slot.decided_option_id) if slot.decided_option_id else None
    notify_members(
        session, space, user.id, "slot_booked", "Booked",
        f"{chosen.title if chosen else slot.title} for {slot.title} on {space.title} is booked.",
    )
    session.commit()
    return _slot_out(session, space, slot, user.id)


REFRESH_MIN_SECONDS = 120


@router.post("/slot-options/{option_id}/refresh-price", response_model=SlotOut)
def refresh_price(option_id: UUID, session: DbSession, user: CurrentUser):
    """Check a saved listing's price with its provider now. Anyone on the trip may ask;
    a check in the last two minutes is reused rather than repeated."""
    option = session.get(SlotOption, option_id)
    if option is None:
        raise AppError(404, "Not found.")
    slot, space = _slot(session, option.slot_id, user.id, Role.viewer)
    if not is_watched(option):
        raise AppError(409, "This option was added by hand, so its price can't be checked automatically.")
    if slot.status == SlotStatus.booked:
        raise AppError(409, "This is already booked.")
    checked = option.price_checked_at
    if checked is not None and (datetime.now(UTC) - _aware(checked)).total_seconds() < REFRESH_MIN_SECONDS:
        return _slot_out(session, space, slot, user.id)
    try:
        price_watch.check_option(session, option)
    except LookupError as exc:
        raise AppError(503, f"{option.provider or 'This provider'} isn't available right now.") from exc
    except Exception as exc:  # noqa: BLE001  provider down or slow
        session.rollback()
        raise AppError(502, "Couldn't reach the provider. Try again in a moment.") from exc
    session.commit()
    return _slot_out(session, space, slot, user.id)
