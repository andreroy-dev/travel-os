"""Compose long-stay records into totals. No estimates and no currency conversion."""

from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Booking, BookingCategory, BookingStatus, TravelSpace
from app.models.living import CostCategory, Expense, ExpenseSplit, LocalService, MonthlyBudget, RecurringCost
from app.services.money import add_by_currency, money_text, month_bounds, recurring_is_active


_BOOKING_CATEGORY = {
    BookingCategory.flight: CostCategory.flights,
    BookingCategory.accommodation: CostCategory.accommodation,
    BookingCategory.activity: CostCategory.activities,
    BookingCategory.restaurant: CostCategory.eating_out,
    BookingCategory.insurance: CostCategory.fees,
}


def own_booking_spend(session: Session, user_id, space_id, expenses: list[Expense]) -> list[tuple[Expense, Decimal]]:
    """On a group trip, this person's own priced bookings that were never split or logged as an expense.

    They paid the full price and nobody shares it, so it is their spending. Bookings already linked to an
    expense (split or personal) are counted through that expense instead. Solo trips show bookings as
    "booked in advance", so they are left out here. The rows are transient: never added to the session.
    """
    space = session.get(TravelSpace, space_id)
    if space is None or not space.is_group:
        return []
    linked = {row.booking_id for row in expenses if row.booking_id is not None}
    result = []
    for booking in session.scalars(
        select(Booking).where(
            Booking.user_id == user_id,
            Booking.travel_space_id == space_id,
            Booking.status != BookingStatus.cancelled,
            Booking.price_amount.is_not(None),
        )
    ).all():
        currency = (booking.price_currency or "").upper()
        if not currency or booking.id in linked:
            continue
        when = booking.starts_at or booking.created_at
        row = Expense(
            id=booking.id,
            user_id=user_id,
            travel_space_id=space_id,
            name=booking.provider,
            category=_BOOKING_CATEGORY.get(booking.category, CostCategory.transport),
            amount=booking.price_amount,
            currency=currency,
            spent_on=when.date() if when else date.today(),
            booking_id=booking.id,
        )
        result.append((row, Decimal(booking.price_amount)))
    return result


def my_spend(session: Session, user_id, space_id) -> list[tuple[Expense, Decimal]]:
    """What this person has spent on the trip, as (expense, their part) pairs.

    Personal expenses count in full. A shared expense counts only as this person's split (their part, even when
    they paid the whole bill); shared expenses they are not part of are left out. What they owe other people is
    already inside those parts, so it is not added again.
    """
    rows = list(session.scalars(select(Expense).where(Expense.travel_space_id == space_id)).all())
    shared = [row.id for row in rows if row.ledger_amount is not None]
    parts = {}
    if shared:
        for split in session.scalars(
            select(ExpenseSplit).where(ExpenseSplit.expense_id.in_(shared), ExpenseSplit.member_user_id == user_id)
        ).all():
            parts[split.expense_id] = Decimal(split.ledger_amount if split.ledger_amount is not None else split.amount)
    result = []
    result += own_booking_spend(session, user_id, space_id, rows)
    for row in rows:
        if row.ledger_amount is None:
            if row.user_id == user_id:
                result.append((row, Decimal(row.amount)))
        elif row.id in parts:
            result.append((row, parts[row.id]))
    return result


def month_totals(session: Session, user_id, space_id, year: int, month: int) -> list[dict]:
    start, end = month_bounds(year, month)
    expenses = my_spend(session, user_id, space_id)
    recurring = list(
        session.scalars(
            select(RecurringCost).where(
                RecurringCost.user_id == user_id, RecurringCost.travel_space_id == space_id
            )
        ).all()
    )
    spent = add_by_currency(
        [(row.currency, part) for row, part in expenses if start <= row.spent_on <= end]
    )
    monthly = add_by_currency(
        [
            (row.currency, row.amount)
            for row in recurring
            if recurring_is_active(row.starts_on, row.ends_on, start, end)
        ]
    )
    budget = session.scalar(
        select(MonthlyBudget).where(
            MonthlyBudget.user_id == user_id,
            MonthlyBudget.travel_space_id == space_id,
            MonthlyBudget.year == year,
            MonthlyBudget.month == month,
        )
    )
    currencies = set(spent) | set(monthly)
    if budget is not None:
        currencies.add(budget.currency)
    rows = []
    for currency in sorted(currencies):
        expense_total = spent.get(currency, Decimal("0.00"))
        recurring_total = monthly.get(currency, Decimal("0.00"))
        combined = expense_total + recurring_total
        row = {
            "currency": currency,
            "expenses": money_text(expense_total),
            "recurring": money_text(recurring_total),
            "combined": money_text(combined),
            "budget": None,
            "remaining": None,
        }
        if budget is not None and budget.currency == currency:
            row["budget"] = money_text(budget.amount)
            row["remaining"] = money_text(budget.amount - combined)
        rows.append(row)
    return rows


def assistant_context(session: Session, user_id, space_id, today: date) -> dict:
    if space_id is None:
        return {"money": [], "local_services": []}
    totals = month_totals(session, user_id, space_id, today.year, today.month)
    services = session.scalars(
        select(LocalService).where(LocalService.user_id == user_id, LocalService.travel_space_id == space_id)
    ).all()
    return {
        "money": [
            {"month": f"{today.year}-{today.month:02d}", "currency": row["currency"], "combined": row["combined"]}
            for row in totals
            if Decimal(row["combined"]) != 0
        ],
        "local_services": [{"name": service.name, "category": service.category.value} for service in services],
    }
