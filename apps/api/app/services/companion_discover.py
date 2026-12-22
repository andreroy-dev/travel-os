"""Discover results for the companion: ideas come from real listings, never from the model's memory.

When a message asks for ideas, somewhere to eat or stay, or a day plan, this runs the same provider
search Discover runs, for the city the trip is in on that day, and returns the top few as cards the
app opens on the Discover detail screen. A provider being down leaves no results, never a failed reply.
"""

import re
from dataclasses import asdict
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.models.entities import TravelSpace
from app.services import itinerary_draft, tiles
from app.services.providers import ListingQuery
from app.services.travellers import food_terms, interest_terms, rank_by_interest
from app.services.trip_cities import day_plan

MAX_RESULTS = 6

_FOOD = re.compile(r"\b(eat|eating|restaurants?|dinner|lunch|brunch|breakfast|food|cafes?|café|coffee|bars?|drinks?|hungry|bite)\b", re.I)
_STAY = re.compile(r"\b(stay|stays|hotels?|accommodation|sleep|airbnb|hostel|place to stay|where to stay)\b", re.I)
_IDEAS = re.compile(
    r"\b(ideas?|recommend\w*|suggest\w*|what (should|can|could|to) (i|we|do)|things to do|what to do|day plan|plan (my |our |the )?(day|morning|afternoon|evening)|"
    r"something (to do|for)|any tips|where (should|can|to) (i|we)?\s*(eat|stay|go)|where to (eat|stay|go)|activities|fill (the|a|my) day|open day)\b",
    re.I,
)
# "Where is our dinner?", "when's my hotel check-in": about something already saved, not a search.
_SAVED = re.compile(r"^\W*(where|when|what time|which|what)(['’]s|\s+(is|are|was|were))\s+(our|my|the|tonight['’]s|today['’]s|tomorrow['’]s)\b", re.I)
_SEEKING = re.compile(r"\b(best|good|nearest|closest|nearby|any|cheapest)\b", re.I)
_ISO = re.compile(r"\b(20\d{2}-\d{2}-\d{2})\b")
_WEEKDAY_DAY = re.compile(r"\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+(\d{1,2})\b", re.I)
_WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def wants_discover(message: str) -> str | None:
    """The tab to search (activity, food or stay) when the message asks for suggestions, else None."""
    text = message or ""
    if _SAVED.search(text) and not _SEEKING.search(text) and not _IDEAS.search(text):
        return None
    if _FOOD.search(text) and (_IDEAS.search(text) or re.search(r"\b(where|find|any|good|best|nearby)\b", text, re.I)):
        return "food"
    if _STAY.search(text) and (_IDEAS.search(text) or re.search(r"\b(where|find|any|good|best)\b", text, re.I)):
        return "stay"
    if _IDEAS.search(text):
        return "food" if _FOOD.search(text) else "activity"
    return None


def day_from_message(message: str, today: date, start: date | None, end: date | None) -> date | None:
    """A date the message names: ISO, "tomorrow", "today", or "Fri 9" inside the trip."""
    text = message or ""
    found = _ISO.search(text)
    if found:
        try:
            return date.fromisoformat(found.group(1))
        except ValueError:
            return None
    low = text.lower()
    if "tomorrow" in low:
        return today + timedelta(days=1)
    if re.search(r"\btoday\b|\btonight\b", low):
        return today
    named = _WEEKDAY_DAY.search(text)
    if named and start and end:
        weekday = _WEEKDAYS.index(named.group(1).lower()[:3])
        number = int(named.group(2))
        cursor = start
        while cursor <= end:
            if cursor.weekday() == weekday and cursor.day == number:
                return cursor
            cursor += timedelta(days=1)
    return None


def city_for(session: Session, space: TravelSpace, day: date | None) -> tuple[str | None, str | None]:
    """(city, country code) the trip is in on `day`; with no day, today's city or the first one."""
    try:
        plan = day_plan(session, space)
    except Exception:
        return space.title, None
    days = plan["days"]
    pick = None
    if day is not None:
        pick = next((d for d in days if d["date"] == day and d.get("city")), None)
    if pick is None:
        today = date.today()
        pick = next((d for d in days if d["date"] == today and d.get("city")), None) or next((d for d in days if d.get("city")), None)
    if pick is not None:
        return pick["city"], pick.get("country_code")
    stop = next((s for s in plan["stops"] if s.get("name")), None)
    if stop is not None:
        return stop["name"], stop.get("country_code")
    return None, None


def listing_row(item) -> dict:
    row = asdict(item)
    row["price_amount"] = None if item.price_amount is None else str(item.price_amount)
    for key in ("last_updated", "expires_at", "start_at", "end_at"):
        value = getattr(item, key, None)
        row[key] = value.isoformat() if value else None
    row["images"] = list(item.images)[:3]
    return row


def search(
    session: Session, space: TravelSpace, tab: str, message: str, people: list[dict], today: date, currency: str | None,
    on_titles: set[str] | None = None,
) -> tuple[list[dict], dict]:
    """Up to MAX_RESULTS cards for the tab, ranked lightly by the travellers' interests. Never raises.

    Returns (cards, meta) where meta has the day and city searched.
    """
    day = day_from_message(message, today, space.start_date, space.end_date)
    city, country = city_for(session, space, day)
    meta = {"day": day.isoformat() if day else None, "city": city, "tab": tab}
    if not city:
        return [], meta
    guests = max(1, len(people))
    prefs = {"currency": currency}
    if tab == "stay":
        start = day or space.start_date
        end = (start + timedelta(days=1)) if start else None
        if start and space.end_date and day is None:
            end = space.end_date
        query = ListingQuery(category="stay", query=city, destination=city, country=country, start_date=start, end_date=end,
                             guests=guests, preferences=prefs)
    elif tab == "food":
        diet = " ".join(food_terms(people))
        query = ListingQuery(category="place", query=f"{diet} restaurants in {city}".replace("  ", " ").strip(), destination=city,
                             country=country, start_date=day, end_date=day, guests=guests, preferences=prefs)
    else:
        topic = " ".join(interest_terms(people)[:2])
        text = f"{topic} things to do in {city}".strip() if topic else city
        query = ListingQuery(category="activity", query=text, destination=city, country=country, start_date=day, end_date=day,
                             guests=guests, preferences=prefs)
    try:
        results = itinerary_draft._search({}, query)
    except Exception:
        results = []
    taken = {t.lower() for t in (on_titles or set())}
    results = [r for r in results if r.name and r.name.lower() not in taken]
    if tab != "stay":
        results = rank_by_interest(results, interest_terms(people) if tab == "activity" else food_terms(people, 4))
    cards = []
    for item in results[:MAX_RESULTS]:
        row = listing_row(item)
        row["target"] = city
        listing = tiles.clean_listing(row, tab)
        cards.append({
            "id": f"{item.provider}:{item.external_id}"[:200], "source": "discover", "kind": tab, "title": item.name[:160],
            "day": day.isoformat() if day else None, "end_day": None, "time": None,
            "place": item.address or city, "status": None, "detail": (item.description or "")[:160] or None,
            "tab": tab, "listing": listing,
        })
    return cards, meta


def for_model(cards: list[dict]) -> list[dict]:
    """The short form of each result the model may recommend from."""
    out = []
    for c in cards:
        listing = c.get("listing") or {}
        out.append({
            "name": c["title"], "type": c["tab"], "address": listing.get("address"), "rating": listing.get("rating"),
            "reviews": listing.get("review_count"), "price": listing.get("price_label") or listing.get("price_amount"),
            "about": (listing.get("description") or "")[:200] or None,
        })
    return out
