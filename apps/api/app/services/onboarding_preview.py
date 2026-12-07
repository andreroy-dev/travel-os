"""The onboarding preview: a dream trip's best months, flights and a three-day sample itinerary.

Nothing is saved and no trip is created. It reads real listings the same way Discover does, keyed to the
traveller's home airport, interests and budget style, so the guided tour at the end of onboarding shows
the product doing real work. A provider that is down or not configured leaves its part empty, and the app
then shows a labelled example instead.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.models.entities import User, UserPreference
from app.services import aviasales, fx, tiles
from app.services.itinerary_draft import _pick, _row, _search
from app.services.providers import ListingQuery, registry

MONTHS = 6
DAYS = 3
BUDGET_WORDS = {"shoestring": "cheap", "mid": "", "comfort": "", "luxury": "luxury"}


def _first_of_next(today: date, ahead: int) -> date:
    index = today.year * 12 + today.month - 1 + ahead
    return date(index // 12, index % 12 + 1, 1)


def _origin(prefs: UserPreference | None) -> str | None:
    if prefs is None:
        return None
    if prefs.nearest_airport:
        return prefs.nearest_airport
    try:
        return aviasales.iata(prefs.home_city, prefs.home_country)
    except Exception:
        return None


def _flights(origin: str | None, destination: str, country: str | None, currency: str | None, today: date, convert):
    """One cached-fare search per month, run side by side. Returns (best months, flights of the cheapest month)."""
    if not origin:
        return [], []
    try:
        dest = aviasales.iata(destination, country)
    except Exception:
        dest = None
    if not dest or dest == origin:
        return [], []

    def month(ahead: int):
        start = _first_of_next(today, ahead)
        query = ListingQuery(category="flight", origin=origin, destination=dest, country=country, start_date=start,
                             preferences={"currency": currency})
        try:
            return start, [i for i in registry.search(query, "price", convert=convert) if i.price_amount is not None]
        except Exception:
            return start, []

    with ThreadPoolExecutor(max_workers=MONTHS) as pool:
        found = list(pool.map(month, range(1, MONTHS + 1)))
    ranked = []
    for start, items in found:
        if items:
            ranked.append((min(items, key=lambda i: i.price_amount), start, items))
    ranked.sort(key=lambda r: r[0].price_amount)
    best = [
        {"month": start.strftime("%Y-%m"), "label": start.strftime("%B %Y"),
         "depart": cheapest.start_at.date().isoformat() if cheapest.start_at else None,
         "price": str(cheapest.price_amount), "currency": cheapest.price_currency}
        for cheapest, start, _ in ranked[:3]
    ]
    flights = [_row(i) for i in sorted(ranked[0][2], key=lambda i: i.price_amount)[:4]] if ranked else []
    return best, flights


def _itinerary(destination: str, country: str | None, start: date, interests: list[str], prefs: UserPreference | None, currency: str | None):
    guests = max(1, min(int((prefs.group_size if prefs else None) or 1), 20))
    word = BUDGET_WORDS.get((prefs.budget_level if prefs else None) or "", "")
    cache: dict = {}
    used: set = set()
    out: list[dict] = []

    def add(tab: str, day: date, item) -> None:
        row = _row(item)
        row["target"] = destination
        out.append({"tab": tab, "day": day.isoformat(), "title": item.name[:160],
                    "listing": tiles.clean_listing(row, tab), "city": destination})

    stay = ListingQuery(category="stay", query=destination, destination=destination, country=country, start_date=start,
                        end_date=start + timedelta(days=DAYS), guests=guests, preferences={"currency": currency})
    item = _pick(_search(cache, stay), used)
    if item:
        add("stay", start, item)
    for n in range(DAYS):
        day = start + timedelta(days=n)
        topic = interests[n % len(interests)].lower() if interests else "things to do"
        for tab, category, text in (
            ("activity", "activity", f"{topic} in {destination}"),
            ("food", "place", f"{word} restaurants in {destination}".strip()),
        ):
            q = ListingQuery(category=category, query=text, destination=destination, country=country,
                             start_date=day, end_date=day, guests=guests, preferences={"currency": currency})
            item = _pick(_search(cache, q), used, n)
            if item:
                add(tab, day, item)
    return out


def build(session: Session, user: User, destination: str, country: str | None) -> dict:
    prefs = session.get(UserPreference, user.id)
    currency = (prefs.home_currency if prefs else None) or "USD"
    today = date.today()
    convert = fx.converter(session, currency)
    best, flights = _flights(_origin(prefs), destination, country, currency, today, convert)
    start = date.fromisoformat(best[0]["depart"]) if best and best[0]["depart"] else _first_of_next(today, 2) + timedelta(days=13)
    interests = list((prefs.interests if prefs else None) or [])
    tiles_out = _itinerary(destination, country, start, interests, prefs, currency)
    return {
        "destination": destination,
        "origin": _origin(prefs),
        "currency": currency,
        "best_days": best,
        "flights": flights,
        "itinerary": {"start": start.isoformat(), "days": DAYS, "tiles": tiles_out},
        # False means a provider was down or has no key: the app shows a labelled example for that part.
        "live": {"flights": bool(flights), "itinerary": bool(tiles_out)},
    }
