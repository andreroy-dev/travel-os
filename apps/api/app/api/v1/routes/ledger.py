"""Shared expense ledger for a trip.

One trip currency. Each expense stores the rate used on the day it was entered,
so a balance never shifts later. Splits point at members, and balances follow
real people. Amounts are split in cents so balances always add up to zero.
"""

from datetime import date
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.api.permissions import Role, require_space
from app.core.errors import AppError
from app.models import TravelSpace, TripMember, User
from app.models.living import CostCategory, Expense, ExpenseSplit, LedgerPayment
from app.services.audit import record_audit
from app.services.fx import latest_rates
from app.services.money import even_split, money_text
from app.services.validation import ensure_currency

router = APIRouter()

MAX_SHARES = 30


class LedgerExpenseIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    category: CostCategory = CostCategory.other
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    currency: str
    spent_on: date
    paid_by_user_id: UUID | None = None
    split_member_ids: list[UUID] | None = None
    rate: Decimal | None = Field(default=None, gt=0)  # ledger units per 1 unit of `currency`


class PaymentIn(BaseModel):
    from_user_id: UUID
    to_user_id: UUID
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    paid_on: date | None = None


class CurrencyIn(BaseModel):
    currency: str


def _member_names(session, space: TravelSpace) -> dict[UUID, str]:
    ids = {space.user_id, *session.scalars(select(TripMember.user_id).where(TripMember.travel_space_id == space.id))}
    users = session.scalars(select(User).where(User.id.in_(ids))).all()
    return {u.id: (u.display_name or u.email) for u in users}


def _rate(session, currency: str, ledger: str, manual: Decimal | None) -> tuple[Decimal, str]:
    if currency == ledger:
        return Decimal("1"), "same"
    if manual is not None:
        return manual.quantize(Decimal("0.00000001")), "manual"
    payload = latest_rates(session)
    table = (payload or {}).get("rates", {})
    table = {"EUR": 1, **{k.upper(): v for k, v in table.items()}}
    have, want = table.get(currency), table.get(ledger)
    if not have or not want:
        raise AppError(
            422,
            f"No exchange rate for {currency} to {ledger} is available. Enter the rate you used.",
        )
    rate = (Decimal(str(want)) / Decimal(str(have))).quantize(Decimal("0.00000001"))
    return rate, str((payload or {}).get("date", ""))


def _ledger_expenses(session, space_id: UUID) -> list[Expense]:
    return list(
        session.scalars(
            select(Expense)
            .where(Expense.travel_space_id == space_id, Expense.ledger_amount.is_not(None))
            .order_by(Expense.spent_on.desc(), Expense.created_at.desc())
        ).all()
    )


def suggest_transfers(net: dict[UUID, Decimal]) -> list[tuple[UUID, UUID, Decimal]]:
    """Fewest-payments settle-up: the biggest debtor pays the biggest creditor."""
    debtors = sorted(((u, -v) for u, v in net.items() if v < 0), key=lambda x: -x[1])
    creditors = sorted(((u, v) for u, v in net.items() if v > 0), key=lambda x: -x[1])
    out = []
    i = j = 0
    debtors = [list(d) for d in debtors]
    creditors = [list(c) for c in creditors]
    while i < len(debtors) and j < len(creditors):
        pay = min(debtors[i][1], creditors[j][1])
        if pay > 0:
            out.append((debtors[i][0], creditors[j][0], pay))
        debtors[i][1] -= pay
        creditors[j][1] -= pay
        if debtors[i][1] == 0:
            i += 1
        if creditors[j][1] == 0:
            j += 1
    return out


def _view(session, space: TravelSpace, me: UUID) -> dict:
    names = _member_names(session, space)
    expenses = _ledger_expenses(session, space.id)
    splits = {}
    if expenses:
        for s in session.scalars(select(ExpenseSplit).where(ExpenseSplit.expense_id.in_([e.id for e in expenses]))):
            splits.setdefault(s.expense_id, []).append(s)
    payments = list(
        session.scalars(
            select(LedgerPayment).where(LedgerPayment.travel_space_id == space.id).order_by(LedgerPayment.paid_on.desc(), LedgerPayment.created_at.desc())
        ).all()
    )
    zero = Decimal("0.00")
    paid = {u: zero for u in names}
    owed = {u: zero for u in names}
    sent = {u: zero for u in names}
    received = {u: zero for u in names}
    for e in expenses:
        if e.paid_by in paid:
            paid[e.paid_by] += e.ledger_amount
        for s in splits.get(e.id, []):
            if s.member_user_id in owed:
                owed[s.member_user_id] += s.ledger_amount or zero
    for p in payments:
        if p.from_user_id in sent:
            sent[p.from_user_id] += p.amount
        if p.to_user_id in received:
            received[p.to_user_id] += p.amount
    net = {u: paid[u] - owed[u] + sent[u] - received[u] for u in names}
    return {
        "currency": space.ledger_currency,
        "can_change_currency": not expenses,
        "balances": [
            {
                "user_id": u, "display_name": names[u], "is_you": u == me,
                "paid": money_text(paid[u]), "owed": money_text(owed[u]),
                "settled": money_text(sent[u] - received[u]), "net": money_text(net[u]),
            }
            for u in sorted(names, key=lambda x: names[x].lower())
        ],
        "transfers": [
            {"from_user_id": a, "from_name": names[a], "to_user_id": b, "to_name": names[b], "amount": money_text(v)}
            for a, b, v in suggest_transfers(net)
        ],
        "expenses": [
            {
                "id": e.id, "name": e.name, "category": e.category.value, "spent_on": e.spent_on,
                "amount": money_text(e.amount), "currency": e.currency,
                "ledger_amount": money_text(e.ledger_amount), "fx_rate": str(e.fx_rate.normalize()), "fx_date": e.fx_date,
                "paid_by": e.paid_by, "paid_by_name": names.get(e.paid_by, "Former member"),
                "splits": [
                    {"user_id": s.member_user_id, "name": s.name, "ledger_amount": money_text(s.ledger_amount or zero)}
                    for s in splits.get(e.id, [])
                ],
            }
            for e in expenses
        ],
        "payments": [
            {
                "id": p.id, "from_user_id": p.from_user_id, "from_name": names.get(p.from_user_id, "Former member"),
                "to_user_id": p.to_user_id, "to_name": names.get(p.to_user_id, "Former member"),
                "amount": money_text(p.amount), "paid_on": p.paid_on,
            }
            for p in payments
        ],
    }


@router.get("/travel-spaces/{space_id}/ledger")
def read_ledger(space_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id, Role.viewer)
    return _view(session, space, user.id)


@router.put("/travel-spaces/{space_id}/ledger/currency")
def set_currency(space_id: UUID, payload: CurrencyIn, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id, Role.owner)
    code = ensure_currency(payload.currency)
    if code is None:
        raise AppError(422, "Currency must be a three-letter code.")
    if _ledger_expenses(session, space.id):
        raise AppError(409, "The trip currency cannot change once expenses are recorded.")
    space.ledger_currency = code
    record_audit(session, user.id, "ledger", space.id, "currency_set",
                 travel_space_id=space.id, summary=f"Set trip currency to {code}")
    session.commit()
    return _view(session, space, user.id)


@router.post("/travel-spaces/{space_id}/ledger/expenses", status_code=201)
def add_expense(space_id: UUID, payload: LedgerExpenseIn, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id, Role.editor)
    names = _member_names(session, space)
    currency = ensure_currency(payload.currency)
    if currency is None:
        raise AppError(422, "An expense needs a currency.")
    payer = payload.paid_by_user_id or user.id
    if payer not in names:
        raise AppError(422, "The person who paid must be on this trip.")
    share_ids = list(dict.fromkeys(payload.split_member_ids)) if payload.split_member_ids else list(names)
    if not share_ids or len(share_ids) > MAX_SHARES or any(m not in names for m in share_ids):
        raise AppError(422, "Split the cost between people who are on this trip.")
    ledger = space.ledger_currency or currency
    rate, rate_date = _rate(session, currency, ledger, payload.rate)
    ledger_amount = (payload.amount * rate).quantize(Decimal("0.01"))
    space.ledger_currency = ledger
    row = Expense(
        user_id=user.id, travel_space_id=space.id, name=payload.name.strip(), category=payload.category,
        amount=payload.amount, currency=currency, spent_on=payload.spent_on,
        paid_by=payer, ledger_amount=ledger_amount, fx_rate=rate, fx_date=rate_date,
    )
    session.add(row)
    session.flush()
    for member, own, shared in zip(
        share_ids, even_split(payload.amount, len(share_ids)), even_split(ledger_amount, len(share_ids)), strict=True
    ):
        session.add(ExpenseSplit(
            user_id=user.id, expense_id=row.id, name=names[member][:120], amount=own,
            member_user_id=member, ledger_amount=shared,
        ))
    record_audit(session, user.id, "expense", row.id, "created", travel_space_id=space.id,
                 summary=f"Added {row.name} ({money_text(payload.amount)} {currency})")
    session.commit()
    return _view(session, space, user.id)


@router.delete("/travel-spaces/{space_id}/ledger/expenses/{expense_id}")
def delete_expense(space_id: UUID, expense_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id, Role.editor)
    row = session.get(Expense, expense_id)
    if row is None or row.travel_space_id != space.id or row.ledger_amount is None:
        raise AppError(404, "Not found.")
    record_audit(session, user.id, "expense", row.id, "deleted", travel_space_id=space.id, summary=f"Deleted {row.name}")
    session.delete(row)
    session.commit()
    return _view(session, space, user.id)


@router.post("/travel-spaces/{space_id}/ledger/payments", status_code=201)
def add_payment(space_id: UUID, payload: PaymentIn, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id, Role.editor)
    names = _member_names(session, space)
    if payload.from_user_id == payload.to_user_id:
        raise AppError(422, "A payment needs two different people.")
    if payload.from_user_id not in names or payload.to_user_id not in names:
        raise AppError(422, "Both people must be on this trip.")
    if not space.ledger_currency:
        raise AppError(409, "Record an expense before settling up.")
    row = LedgerPayment(
        user_id=user.id, travel_space_id=space.id, from_user_id=payload.from_user_id,
        to_user_id=payload.to_user_id, amount=payload.amount, paid_on=payload.paid_on or date.today(),
    )
    session.add(row)
    session.flush()
    record_audit(session, user.id, "ledger_payment", row.id, "created", travel_space_id=space.id,
                 summary=f"{names[row.from_user_id]} paid {names[row.to_user_id]} {money_text(row.amount)} {space.ledger_currency}")
    session.commit()
    return _view(session, space, user.id)


@router.delete("/travel-spaces/{space_id}/ledger/payments/{payment_id}")
def delete_payment(space_id: UUID, payment_id: UUID, user: CurrentUser, session: DbSession) -> dict:
    space = require_space(session, space_id, user.id, Role.editor)
    row = session.get(LedgerPayment, payment_id)
    if row is None or row.travel_space_id != space.id:
        raise AppError(404, "Not found.")
    record_audit(session, user.id, "ledger_payment", row.id, "deleted", travel_space_id=space.id, summary="Removed a payment")
    session.delete(row)
    session.commit()
    return _view(session, space, user.id)
