"""Add amounts the traveller entered. Currencies are never converted here."""

from datetime import date, timedelta
from decimal import Decimal


def month_bounds(year: int, month: int) -> tuple[date, date]:
    start = date(year, month, 1)
    if month == 12:
        return start, date(year, 12, 31)
    return start, date(year, month + 1, 1) - timedelta(days=1)


def recurring_is_active(starts_on: date, ends_on: date | None, month_start: date, month_end: date) -> bool:
    if starts_on > month_end:
        return False
    if ends_on is not None and ends_on < month_start:
        return False
    return True


def add_by_currency(rows: list[tuple[str, Decimal]]) -> dict[str, Decimal]:
    totals: dict[str, Decimal] = {}
    for currency, amount in rows:
        totals[currency] = totals.get(currency, Decimal("0.00")) + amount
    return totals


def even_split(total: Decimal, count: int) -> list[Decimal]:
    """Split an amount into cents. The first shares take any leftover cent."""
    if count < 1:
        return []
    cents = int((total.quantize(Decimal("0.01")) * 100).to_integral_value())
    base, extra = divmod(cents, count)
    return [Decimal(base + (1 if index < extra else 0)) / Decimal(100) for index in range(count)]


def weighted_split(total: Decimal, weights: list[Decimal]) -> list[Decimal]:
    """Split an amount in proportion to weights, in cents that add up exactly.

    Leftover cents go to the largest remainders, then to the earliest share.
    """
    if not weights or any(w < 0 for w in weights) or sum(weights) <= 0:
        return []
    cents = int((total.quantize(Decimal("0.01")) * 100).to_integral_value())
    whole = sum(weights)
    raw = [Decimal(cents) * w / whole for w in weights]
    floors = [int(r) for r in raw]
    left = cents - sum(floors)
    order = sorted(range(len(raw)), key=lambda i: (-(raw[i] - floors[i]), i))
    for i in order[:left]:
        floors[i] += 1
    return [Decimal(c) / Decimal(100) for c in floors]


def money_text(amount: Decimal) -> str:
    return f"{amount.quantize(Decimal('0.01'))}"
