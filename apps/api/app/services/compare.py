"""Rank the options on a decision. Uses only what was noted on each option, never invented data."""

from collections import Counter
from decimal import Decimal

SORTS = ("best", "price", "cancellation")

EXPLANATION = (
    "Best match blends price, rating, free cancellation, breakfast and how many people voted for "
    "it. Options with no price or rating are not penalised for what is unknown, they just get no "
    "credit for it."
)


def _price_scores(options) -> dict:
    """Cheapest option in the most common currency scores 1; others scale down. Mixed currencies are not compared."""
    priced = [o for o in options if o.estimated_cost is not None and o.estimated_cost > 0 and o.currency]
    if not priced:
        return {}
    currency = Counter(o.currency for o in priced).most_common(1)[0][0]
    same = [o for o in priced if o.currency == currency]
    cheapest = min(o.estimated_cost for o in same)
    return {o.id: float(Decimal(cheapest) / Decimal(o.estimated_cost)) for o in same}


def rank(options: list, votes: dict, sort: str) -> list[tuple]:
    """Return (option, score) pairs, best first for the chosen sort."""
    price = _price_scores(options)
    total_votes = sum(votes.values()) or 1
    scored = []
    for o in options:
        score = (
            0.35 * price.get(o.id, 0.0)
            + 0.30 * (float(o.rating) / 10 if o.rating is not None else 0.0)
            + 0.20 * (1.0 if o.free_cancellation else 0.0)
            + 0.05 * (1.0 if o.breakfast_included else 0.0)
            + 0.10 * (votes.get(o.id, 0) / total_votes)
        )
        scored.append((o, round(score, 3)))
    if sort == "price":
        key = lambda p: (p[0].estimated_cost is None, p[0].estimated_cost or 0)  # noqa: E731
        return sorted(scored, key=key)
    if sort == "cancellation":
        return sorted(scored, key=lambda p: (not p[0].free_cancellation, -p[1]))
    return sorted(scored, key=lambda p: -p[1])
