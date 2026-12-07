"""Trip expenses: the shared ledger for a group trip.

Every expense stays in the currency it was paid in, and balances are kept per
currency, so owing EUR 200 and ZAR 2,009 to the same person are two separate
debts. Each person only sees their own position: what they owe, what they are
owed, and the payments they were part of. Trip expenses they are not included
in still show, flagged as not including them.
"""

from collections import defaultdict
from datetime import date
from typing import Literal
from decimal import Decimal
from uuid import UUID

from typing import Annotated

from fastapi import APIRouter, Header
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import Role, require_space
from app.core.errors import AppError
from app.models import Booking, TravelSpace, TripMember, User
from app.models.living import CostCategory, Expense, ExpenseSplit, LedgerPayment
from app.services.audit import record_audit
from app.services.idempotency import remember, replayed
from app.services.money import add_by_currency, even_split, money_text, weighted_split
from app.services.validation import ensure_currency

router = APIRouter()

MAX_SHARES = 30
ZERO = Decimal("0.00")


class LedgerExpenseIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    category: CostCategory = CostCategory.other
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    currency: str
    spent_on: date
    paid_by_user_id: UUID | None = None
    split_member_ids: list[UUID] | None = None
    # How to split: evenly, by percentage, by exact amounts, or by shares (e.g. 2 for a couple).
    split_mode: Literal["equal", "percent", "exact", "shares"] = "equal"
    # For every mode but "equal": member id -> percentage, amount or number of shares.
    # Members left out, or given 0, are not part of the split.
    split_values: dict[UUID, Decimal] | None = None
    booking_id: UUID | None = None  # the booking this cost paid for, if any


class PaymentIn(BaseModel):
    from_user_id: UUID
    to_user_id: UUID
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    currency: str
    paid_on: date | None = None


def _member_names(session, space: TravelSpace) -> dict[UUID, str]:
    ids = {space.user_id, *session.scalars(select(TripMember.user_id).where(TripMember.travel_space_id == space.id))}
    users = session.scalars(select(User).where(User.id.in_(ids))).all()
    return {u.id: (u.display_name or u.email) for u in users}


def _ledger_expenses(session, space_id: UUID) -> list[Expense]:
    return list(
        session.scalars(
            select(Expense)
            .where(Expense.travel_space_id == space_id, Expense.ledger_amount.is_not(None))
            .order_by(Expense.spent_on.desc(), Expense.created_at.desc())
        ).all()
    )


def _pair_balances(expenses, splits, payments) -> dict[tuple[str, UUID, UUID], Decimal]:
    """Net debt per (currency, debtor, creditor): positive means the debtor still owes."""
    debt: dict[tuple[str, UUID, UUID], Decimal] = defaultdict(lambda: ZERO)
    for e in expenses:
        for s in splits.get(e.id, []):
            if s.member_user_id and e.paid_by and s.member_user_id != e.paid_by:
                debt[(e.currency, s.member_user_id, e.paid_by)] += s.amount
    for p in payments:
        if p.currency:
            debt[(p.currency, p.from_user_id, p.to_user_id)] -= p.amount
    net: dict[tuple[str, UUID, UUID], Decimal] = {}
    for (cur, a, b), v in debt.items():
        if (cur, b, a) in net:
            continue
        v = v - debt.get((cur, b, a), ZERO)
        if v > 0:
            net[(cur, a, b)] = v
        elif v < 0:
            net[(cur, b, a)] = -v
    return net


def _view(session, space: TravelSpace, me: UUID) -> dict:
    names = _member_names(session, space)
    expenses = _ledger_expenses(session, space.id)
    splits: dict[UUID, list[ExpenseSplit]] = {}
    if expenses:
        for s in session.scalars(select(ExpenseSplit).where(ExpenseSplit.expense_id.in_([e.id for e in expenses]))):
            splits.setdefault(s.expense_id, []).append(s)
    payments = list(
        session.scalars(
            select(LedgerPayment)
            .where(LedgerPayment.travel_space_id == space.id)
            .order_by(LedgerPayment.paid_on.desc(), LedgerPayment.created_at.desc())
        ).all()
    )
    name_of = lambda u: names.get(u, "Former member")  # noqa: E731

    # everyone's pairwise debts, but only the ones involving me leave this function
    pairs = _pair_balances(expenses, splits, payments)
    mine: dict[tuple[str, UUID], Decimal] = {}  # (currency, other person) -> positive: they owe me
    for (cur, debtor, creditor), v in pairs.items():
        if creditor == me:
            mine[(cur, debtor)] = v
        elif debtor == me:
            mine[(cur, creditor)] = -v
    by_currency: dict[str, dict] = {}
    for (cur, other), v in sorted(mine.items(), key=lambda kv: (kv[0][0], name_of(kv[0][1]).lower())):
        slot = by_currency.setdefault(cur, {"currency": cur, "owed_to_you": ZERO, "you_owe": ZERO, "people": []})
        if v > 0:
            slot["owed_to_you"] += v
        else:
            slot["you_owe"] += -v
        slot["people"].append({"user_id": other, "name": name_of(other), "amount": money_text(v)})
    balances = [
        {
            "currency": cur,
            "owed_to_you": money_text(slot["owed_to_you"]),
            "you_owe": money_text(slot["you_owe"]),
            "net": money_text(slot["owed_to_you"] - slot["you_owe"]),
            "people": slot["people"],
        }
        for cur, slot in sorted(by_currency.items())
    ]

    expense_rows = []
    timeline = []
    for e in expenses:
        rows = splits.get(e.id, [])
        my_split = next((s for s in rows if s.member_user_id == me), None)
        involved = my_split is not None or e.paid_by == me
        row = {
            "id": e.id, "name": e.name, "category": e.category.value, "spent_on": e.spent_on,
            "amount": money_text(e.amount), "currency": e.currency,
            "paid_by": e.paid_by, "paid_by_name": name_of(e.paid_by), "you_paid": e.paid_by == me,
            "involved": involved,
            "your_share": money_text(my_split.amount) if my_split else None,
            # what this expense did to my balance: positive means I am owed, negative means I owe
            "your_effect": money_text(
                (e.amount if e.paid_by == me else ZERO) - (my_split.amount if my_split else ZERO)
            ) if involved else None,
            "can_delete": e.user_id == me or space.user_id == me,
            "can_edit": e.user_id == me or space.user_id == me,
            # the shares are private to the people in them, and to whoever added the expense (so they can edit it)
            "splits": [{"user_id": s.member_user_id, "name": s.name, "amount": money_text(s.amount)} for s in rows]
            if involved or e.user_id == me else [],
            "split_count": len(rows),
            "booking_id": e.booking_id,
            "refund_pending": e.refund_pending,
        }
        expense_rows.append(row)
        timeline.append({
            "id": f"e-{e.id}", "kind": "expense", "at": e.created_at,
            "text": f"{name_of(e.paid_by)} paid for {e.name}",
            "amount": money_text(e.amount), "currency": e.currency, "involved": involved,
        })
    payment_rows = []
    for p in payments:
        if me not in (p.from_user_id, p.to_user_id):
            continue
        payment_rows.append({
            "id": p.id, "from_user_id": p.from_user_id, "from_name": name_of(p.from_user_id),
            "to_user_id": p.to_user_id, "to_name": name_of(p.to_user_id),
            "amount": money_text(p.amount), "currency": p.currency, "paid_on": p.paid_on,
            "you_paid": p.from_user_id == me,
            "can_delete": me in (p.from_user_id, p.to_user_id, p.user_id) or space.user_id == me,
        })
        who = "You" if p.from_user_id == me else name_of(p.from_user_id)
        whom = "you" if p.to_user_id == me else name_of(p.to_user_id)
        timeline.append({
            "id": f"p-{p.id}", "kind": "payment", "at": p.created_at,
            "text": f"{who} paid {whom}", "amount": money_text(p.amount), "currency": p.currency,
            "involved": True,
        })
    timeline.sort(key=lambda t: t["at"], reverse=True)
    return {
        "members": [{"user_id": u, "name": names[u], "is_you": u == me} for u in sorted(names, key=lambda x: (x != me, names[x].lower()))],
        "balances": balances,
        "expenses": expense_rows,
        "payments": payment_rows,
        "timeline": timeline[:100],
    }


@router.get("/travel-spaces/{space_id}/ledger")
def read_ledger(space_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id, Role.viewer)
    view = _view(session, space, user.id)
    # Everything split on the trip, whoever paid, per currency. Personal expenses are never in it.
    shared = session.execute(
        select(Expense.currency, Expense.amount).where(
            Expense.travel_space_id == space.id, Expense.ledger_amount.is_not(None)
        )
    ).all()
    totals = add_by_currency([(c, Decimal(x)) for c, x in shared])
    view["group_total"] = [{"currency": c, "amount": money_text(v)} for c, v in sorted(totals.items())]
    return view


def _split(payload: LedgerExpenseIn, names: dict[UUID, str]) -> list[tuple[UUID, Decimal]]:
    """Who owes what for a new expense, checked so the shares add up to the amount."""
    on_trip = "Split the cost between people who are on this trip."
    if payload.split_mode == "equal":
        ids = list(dict.fromkeys(payload.split_member_ids)) if payload.split_member_ids else list(names)
        if not ids or len(ids) > MAX_SHARES or any(m not in names for m in ids):
            raise AppError(422, on_trip)
        return list(zip(ids, even_split(payload.amount, len(ids)), strict=True))
    values = {m: v for m, v in (payload.split_values or {}).items() if v != 0}
    if not values or len(values) > MAX_SHARES or any(m not in names for m in values):
        raise AppError(422, on_trip)
    if any(v < 0 for v in values.values()):
        raise AppError(422, "Split values can't be negative.")
    ids = list(values)
    total = sum(values.values())
    if payload.split_mode == "exact":
        if any(v != v.quantize(Decimal("0.01")) for v in values.values()):
            raise AppError(422, "Amounts can have at most two decimal places.")
        if total != payload.amount:
            raise AppError(
                422, f"The amounts add up to {money_text(total)}, not {money_text(payload.amount)}."
            )
        return [(m, values[m]) for m in ids]
    if payload.split_mode == "percent" and abs(total - 100) > Decimal("0.01"):
        raise AppError(422, f"The percentages add up to {total.normalize():f}%, not 100%.")
    return list(zip(ids, weighted_split(payload.amount, [values[m] for m in ids]), strict=True))


def _booking_split(session, space_id: UUID, booking_id: UUID) -> bool:
    """True once a trip expense is already linked to this booking."""
    return session.scalar(
        select(Expense.id).where(
            Expense.travel_space_id == space_id, Expense.booking_id == booking_id, Expense.ledger_amount.is_not(None)
        ).limit(1)
    ) is not None


def _booking_names(booking: Booking, names: dict[UUID, str]) -> dict[UUID, str]:
    """Who a booking's cost can be split between: only the people it is for (just its owner if none were added)."""
    return {u: n for u, n in names.items() if u in booking.travellers}


@router.get("/travel-spaces/{space_id}/ledger/bookings/{booking_id}")
def booking_split_state(space_id: UUID, booking_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    """Whether a booking is already split, and whether you may split it (only the person who added it, once)."""
    space = require_space(session, space_id, user.id, Role.viewer)
    booking = session.get(Booking, booking_id)
    if booking is None or booking.travel_space_id != space.id:
        raise AppError(404, "Not found.")
    done = _booking_split(session, space.id, booking.id)
    names = _booking_names(booking, _member_names(session, space))
    return {
        "split": done,
        "can_split": booking.user_id == user.id and not done and len(names) > 1,
        "member_ids": [u for u in names],
    }


@router.post("/travel-spaces/{space_id}/ledger/expenses", status_code=201)
def add_expense(
    space_id: UUID, payload: LedgerExpenseIn, user: CurrentUser, session: DbSession,
    idempotency_key: Annotated[str | None, Header()] = None,
) -> dict:
    if (again := replayed(session, user.id, idempotency_key, "expense")) is not None:
        return again
    space = require_space(session, space_id, user.id, Role.editor)
    names = _member_names(session, space)
    currency = ensure_currency(payload.currency)
    if currency is None:
        raise AppError(422, "An expense needs a currency.")
    payer = payload.paid_by_user_id or user.id
    if payer not in names:
        raise AppError(422, "The person who paid must be on this trip.")
    split_names = names
    if payload.booking_id is not None:
        booking = session.get(Booking, payload.booking_id)
        if booking is None or booking.travel_space_id != space.id:
            raise AppError(422, "That booking is not on this trip.")
        if booking.user_id != user.id:
            raise AppError(403, "Only the person who added this booking can split it.")
        if _booking_split(session, space.id, booking.id):
            raise AppError(409, "This booking is already split with the group.")
        split_names = _booking_names(booking, names)
        if len(split_names) < 2:
            raise AppError(422, "Add the people this booking is for before splitting it.")
    shares = _split(payload, split_names)
    row = Expense(
        user_id=user.id, travel_space_id=space.id, name=payload.name.strip(), category=payload.category,
        amount=payload.amount, currency=currency, spent_on=payload.spent_on,
        # ledger_amount marks the row as a shared expense; it always equals the amount now
        paid_by=payer, ledger_amount=payload.amount, fx_rate=Decimal("1"), fx_date="same",
        booking_id=payload.booking_id,
    )
    session.add(row)
    session.flush()
    for member, own in shares:
        session.add(ExpenseSplit(
            user_id=user.id, expense_id=row.id, name=names[member][:120], amount=own,
            member_user_id=member, ledger_amount=own,
        ))
    record_audit(session, user.id, "expense", row.id, "created", travel_space_id=space.id,
                 summary=f"Added {row.name} ({money_text(payload.amount)} {currency})")
    view = jsonable_encoder(_view(session, space, user.id))
    remember(session, user.id, idempotency_key, "expense", view)
    session.commit()
    return view


@router.patch("/travel-spaces/{space_id}/ledger/expenses/{expense_id}")
def edit_expense(
    space_id: UUID, expense_id: UUID, payload: LedgerExpenseIn, user: CurrentUser, session: DbSession
) -> dict:
    """Replace an expense's details and split. Same people may edit as may delete."""
    space = require_space(session, space_id, user.id, Role.editor)
    row = session.get(Expense, expense_id)
    if row is None or row.travel_space_id != space.id or row.ledger_amount is None:
        raise AppError(404, "Not found.")
    if row.user_id != user.id and space.user_id != user.id:
        raise AppError(403, "Only the person who added an expense, or the trip owner, can change it.")
    names = _member_names(session, space)
    # someone who has left can still be on an old expense; keep them valid for its edit
    for s in session.scalars(select(ExpenseSplit).where(ExpenseSplit.expense_id == row.id)):
        if s.member_user_id and s.member_user_id not in names:
            names[s.member_user_id] = s.name
    if row.paid_by and row.paid_by not in names:
        names[row.paid_by] = "Former member"
    currency = ensure_currency(payload.currency)
    if currency is None:
        raise AppError(422, "An expense needs a currency.")
    payer = payload.paid_by_user_id or row.paid_by or user.id
    if payer not in names:
        raise AppError(422, "The person who paid must be on this trip.")
    split_names = names
    link = payload.booking_id or row.booking_id
    if link is not None:
        booking = session.get(Booking, link)
        if booking is not None and booking.travel_space_id == space.id:
            if link != row.booking_id:
                if booking.user_id != user.id:
                    raise AppError(403, "Only the person who added this booking can split it.")
                if _booking_split(session, space.id, booking.id):
                    raise AppError(409, "This booking is already split with the group.")
            split_names = _booking_names(booking, names)
        elif link != row.booking_id:
            raise AppError(422, "That booking is not on this trip.")
    shares = _split(payload, split_names)
    row.name = payload.name.strip()
    row.category = payload.category
    row.amount = payload.amount
    row.ledger_amount = payload.amount
    row.currency = currency
    row.spent_on = payload.spent_on
    row.paid_by = payer
    row.booking_id = payload.booking_id if payload.booking_id is not None else row.booking_id
    for old in session.scalars(select(ExpenseSplit).where(ExpenseSplit.expense_id == row.id)).all():
        session.delete(old)
    session.flush()
    for member, own in shares:
        session.add(ExpenseSplit(
            user_id=user.id, expense_id=row.id, name=names[member][:120], amount=own,
            member_user_id=member, ledger_amount=own,
        ))
    record_audit(session, user.id, "expense", row.id, "updated", travel_space_id=space.id,
                 summary=f"Changed {row.name} ({money_text(payload.amount)} {currency})")
    session.commit()
    return _view(session, space, user.id)


@router.delete("/travel-spaces/{space_id}/ledger/expenses/{expense_id}")
def delete_expense(space_id: UUID, expense_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id, Role.viewer)
    row = session.get(Expense, expense_id)
    if row is None or row.travel_space_id != space.id or row.ledger_amount is None:
        raise AppError(404, "Not found.")
    if row.user_id != user.id and space.user_id != user.id:
        raise AppError(403, "Only the person who added an expense, or the trip owner, can delete it.")
    record_audit(session, user.id, "expense", row.id, "deleted", travel_space_id=space.id, summary=f"Deleted {row.name}")
    session.delete(row)
    session.commit()
    return _view(session, space, user.id)


@router.post("/travel-spaces/{space_id}/ledger/payments", status_code=201)
def add_payment(
    space_id: UUID, payload: PaymentIn, user: CurrentUser, session: DbSession,
    idempotency_key: Annotated[str | None, Header()] = None,
) -> dict:
    if (again := replayed(session, user.id, idempotency_key, "payment")) is not None:
        return again
    space = require_space(session, space_id, user.id, Role.viewer)
    names = _member_names(session, space)
    currency = ensure_currency(payload.currency)
    if currency is None:
        raise AppError(422, "A payment needs a currency.")
    if payload.from_user_id == payload.to_user_id:
        raise AppError(422, "A payment needs two different people.")
    if payload.from_user_id not in names or payload.to_user_id not in names:
        raise AppError(422, "Both people must be on this trip.")
    if user.id not in (payload.from_user_id, payload.to_user_id):
        raise AppError(403, "You can only record payments you made or received.")
    row = LedgerPayment(
        user_id=user.id, travel_space_id=space.id, from_user_id=payload.from_user_id,
        to_user_id=payload.to_user_id, amount=payload.amount, currency=currency,
        paid_on=payload.paid_on or date.today(),
    )
    session.add(row)
    session.flush()
    record_audit(session, user.id, "ledger_payment", row.id, "created", travel_space_id=space.id,
                 summary=f"{names[row.from_user_id]} paid {names[row.to_user_id]} {money_text(row.amount)} {currency}")
    view = jsonable_encoder(_view(session, space, user.id))
    remember(session, user.id, idempotency_key, "payment", view)
    session.commit()
    return view


@router.delete("/travel-spaces/{space_id}/ledger/payments/{payment_id}")
def delete_payment(space_id: UUID, payment_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id, Role.viewer)
    row = session.get(LedgerPayment, payment_id)
    if row is None or row.travel_space_id != space.id:
        raise AppError(404, "Not found.")
    if user.id not in (row.from_user_id, row.to_user_id, row.user_id) and space.user_id != user.id:
        raise AppError(403, "You can only remove payments you were part of.")
    record_audit(session, user.id, "ledger_payment", row.id, "deleted", travel_space_id=space.id, summary="Removed a payment")
    session.delete(row)
    session.commit()
    return _view(session, space, user.id)
