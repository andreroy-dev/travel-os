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
# Things to do per day, by pace. Each day also gets one meal.
ACTIVITIES_PER_DAY = {"relaxed": 1, "balanced": 2, "packed": 3}
# Nights away, by how long the traveller said they want to go for. "About a week" is six nights.
NIGHTS_BY_LENGTH = {"weekend": 2, "week": 6, "two_three_weeks": 14, "month_plus": 28}
NIGHTS = 4
# The sample itinerary shows at most this many days, however long the trip is.
MAX_SAMPLE_DAYS = 7
STAY_OPTIONS = 3
# Words that turn a food preference into a search the providers understand.
FOOD_WORDS = {"vegetarian": "vegetarian", "vegan": "vegan", "halal": "halal", "kosher": "kosher",
              "gluten_free": "gluten free", "gluten-free": "gluten free", "pescatarian": "seafood"}


def _first_of_next(today: date, ahead: int) -> date:
    index = today.year * 12 + today.month - 1 + ahead
    return date(index // 12, index % 12 + 1, 1)


def _next_weekday(today: date, weekday: int, at_least_days: int) -> date:
    day = today + timedelta(days=at_least_days)
    return day + timedelta(days=(weekday - day.weekday()) % 7)


def _estimate_start(prefs: UserPreference | None, today: date) -> date:
    """Trip start when no fares are available: worked out from today and the answers, never a fixed date.

    A weekend trip leaves on the first Friday at least three weeks away; a flexible-month traveller gets the
    first of the month after next; anyone else gets a date about two and a half weeks out, on a Friday.
    """
    length = prefs.trip_length if prefs else None
    flex = prefs.date_flexibility if prefs else None
    if flex == "flexible_month":
        first = _first_of_next(today, 2)
        return first + timedelta(days=(4 - first.weekday()) % 7)
    return _next_weekday(today, 4, 21 if length == "weekend" else 18)


def trip_nights(prefs: UserPreference | None) -> int:
    return NIGHTS_BY_LENGTH.get((prefs.trip_length if prefs else None) or "", NIGHTS)


def trip_days(prefs: UserPreference | None) -> int:
    """Days of the sample itinerary: one per night (a week is 6 days), at least 3, capped."""
    return max(3, min(trip_nights(prefs), MAX_SAMPLE_DAYS))


def _origin(prefs: UserPreference | None) -> str | None:
    if prefs is None:
        return None
    if prefs.nearest_airport:
        return prefs.nearest_airport
    try:
        return aviasales.iata(prefs.home_city, prefs.home_country)
    except Exception:
        return None


FLIGHT_DETAILS = ("airline", "airline_name", "airline_logo", "flight_number", "origin", "destination", "origin_city",
                  "destination_city", "depart_at", "arrive_at", "duration_out", "return_stops", "return_depart_at",
                  "return_arrive_at", "duration_back")


def _flight_row(item) -> dict:
    """A flight row that keeps the details a ticket needs (airline, times, the way back)."""
    row = _row(item)
    row["details"] = {k: v for k, v in (item.details or {}).items() if k in FLIGHT_DETAILS}
    return row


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
    flights = [_flight_row(i) for i in sorted(ranked[0][2], key=lambda i: i.price_amount)[:4]] if ranked else []
    return best, flights


def _stay_options(destination: str, country: str | None, start: date, nights: int, guests: int, budget: str | None,
                  currency: str | None, convert) -> list:
    """A few stays that fit the budget: the cheapest for shoestring, the dearest for a treat, the middle for mid-range."""
    query = ListingQuery(category="stay", query=destination, destination=destination, country=country, start_date=start,
                         end_date=start + timedelta(days=nights), guests=guests, preferences={"currency": currency})
    try:
        found = [i for i in registry.search(query, "price", convert=convert) if i.name and i.price_amount is not None]
    except Exception:
        return []
    if not found:
        return []
    found.sort(key=lambda i: i.price_amount)
    if budget == "luxury":
        found = found[::-1]
    elif budget == "mid" and len(found) > STAY_OPTIONS:
        mid = max(0, len(found) // 2 - STAY_OPTIONS // 2)
        found = found[mid:]
    elif budget == "comfort" and len(found) > STAY_OPTIONS:
        found = found[len(found) // 2:]
    return found[:STAY_OPTIONS]


def _itinerary(destination: str, country: str | None, start: date, days: int, interests: list[str],
               prefs: UserPreference | None, currency: str | None):
    guests = max(1, min(int((prefs.group_size if prefs else None) or 1), 20))
    word = BUDGET_WORDS.get((prefs.budget_level if prefs else None) or "", "")
    diet = [FOOD_WORDS[f] for f in ((prefs.food_preferences if prefs else None) or []) if f in FOOD_WORDS][:2]
    per_day = ACTIVITIES_PER_DAY.get((prefs.pace if prefs else None) or "", 2)
    topics = [i.lower() for i in interests] or ["things to do"]
    cache: dict = {}
    used: set = set()
    out: list[dict] = []

    def add(tab: str, day: date, item) -> None:
        row = _row(item)
        row["target"] = destination
        out.append({"tab": tab, "day": day.isoformat(), "title": item.name[:160],
                    "listing": tiles.clean_listing(row, tab), "city": destination})

    # Work out every search first and run them side by side, so a week costs about the same as a weekend.
    plan: list[tuple[int, str, ListingQuery]] = []
    slot = 0
    for n in range(days):
        day = start + timedelta(days=n)
        searches = [("activity", "activity", f"{topics[(slot + k) % len(topics)]} in {destination}") for k in range(per_day)]
        slot += per_day
        meal = " ".join(part for part in (word, *diet, "restaurants", "in", destination) if part)
        searches.append(("food", "place", meal))
        for tab, category, text in searches:
            plan.append((n, tab, ListingQuery(category=category, query=text, destination=destination, country=country,
                                              start_date=day, end_date=day, guests=guests, preferences={"currency": currency})))
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(lambda p: _search(cache, p[2]), plan))
    for k, (n, tab, q) in enumerate(plan):
        item = _pick(_search(cache, q), used, n + k)
        if item:
            add(tab, start + timedelta(days=n), item)
    return out


def _flights_on(origin: str | None, destination: str, country: str | None, currency: str | None, start: date, convert) -> list[dict]:
    """The cheapest flights for the dates the traveller chose (up to 4)."""
    if not origin:
        return []
    try:
        dest = aviasales.iata(destination, country)
        if not dest or dest == origin:
            return []
        query = ListingQuery(category="flight", origin=origin, destination=dest, country=country, start_date=start,
                             preferences={"currency": currency})
        items = [i for i in registry.search(query, "price", convert=convert) if i.price_amount is not None]
    except Exception:
        return []
    return [_flight_row(i) for i in sorted(items, key=lambda i: i.price_amount)[:4]]


def build(session: Session, user: User, destination: str, country: str | None, chosen: date | None = None) -> dict:
    prefs = session.get(UserPreference, user.id)
    currency = (prefs.home_currency if prefs else None) or "USD"
    today = date.today()
    convert = fx.converter(session, currency)
    best, flights = _flights(_origin(prefs), destination, country, currency, today, convert)
    from_fares = bool(best and best[0]["depart"])
    start = date.fromisoformat(best[0]["depart"]) if from_fares else _estimate_start(prefs, today)
    if chosen and chosen >= today:
        # The traveller picked the dates: plan, stays and flights are rebuilt for exactly those.
        start = chosen
        flights = _flights_on(_origin(prefs), destination, country, currency, chosen, convert) or flights
    nights = trip_nights(prefs)
    days = trip_days(prefs)
    guests = max(1, min(int((prefs.group_size if prefs else None) or 1), 20))
    stays = [_row(i) for i in _stay_options(destination, country, start, nights, guests,
                                           prefs.budget_level if prefs else None, currency, convert)]
    interests = list((prefs.interests if prefs else None) or [])
    tiles_out = _itinerary(destination, country, start, days, interests, prefs, currency)
    if stays:
        # The first option goes into the plan when the trip is created; the app shows the options separately.
        first = dict(stays[0], target=destination)
        tiles_out.insert(0, {"tab": "stay", "day": start.isoformat(), "title": first["name"][:160],
                             "listing": tiles.clean_listing(first, "stay"), "city": destination})
    return {
        "destination": destination,
        "origin": _origin(prefs),
        "currency": currency,
        "best_days": best,
        "flights": flights,
        # Where the dates came from: "fares" is the cheapest cached fare, "estimate" is worked out from today.
        "dates": {"start": start.isoformat(), "end": (start + timedelta(days=nights)).isoformat(), "nights": nights,
                  "source": "chosen" if chosen and chosen >= today else ("fares" if from_fares else "estimate")},
        "stays": stays,
        "itinerary": {"start": start.isoformat(), "days": days, "tiles": tiles_out},
        # False means a provider was down or has no key: the app shows a labelled example for that part.
        "live": {"flights": bool(flights), "itinerary": bool(tiles_out), "stays": bool(stays)},
    }
