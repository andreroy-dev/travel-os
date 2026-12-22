"""The companion's "draft a whole itinerary": tiles from Discover, put on the plan when the owner says yes.

Drafting writes nothing. It looks up real listings (a stay for each city, then something to do and
somewhere to eat each day) and returns them as a proposal the owner reads in the chat. When the owner
says yes, `push` puts each tile on its itinerary day as a plain planned item (no decision; anyone can send
one to a decision later). Nothing is booked.
"""

import re
from dataclasses import asdict
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.entities import ItineraryItem, ItineraryKind, TravelSpace, TripCity, User, UserPreference
from app.services import tiles, travellers
from app.services.audit import record_audit
from app.services.providers import ListingQuery, registry
from app.services.trip_cities import day_plan

MAX_DAYS = 14
# When each kind of pick happens unless told otherwise: check-in, the day's activity, dinner.
DEFAULT_TIMES = {"stay": "15:00", "activity": "10:30", "food": "19:30"}
MAX_TILES = 60

_ASK = re.compile(r"\b(draft|build|make|create|plan|put together|write)\b.*\b(itinerary|whole trip|full plan|day[- ]by[- ]day)\b", re.I)
# "do it again", "plan it again", "redo it", "re-plan": only a draft when one was offered or pushed before.
# A bare "again" is not enough ("remind me when we land again").
_REDO = re.compile(
    r"\b((do|plan|draft|build|make|write|try|create)\s+((it|this|that|the (whole )?(thing|trip|plan|itinerary|draft))\s+)?(all\s+)?(over\s+)?again|"
    r"re-?do|re-?plan|re-?draft|re-?build|start over|from scratch|one more time|fresh (plan|draft|one))\b",
    re.I,
)
_QUESTION = re.compile(r"^\W*(what|when|where|who|which|how(?!\s+about))\b", re.I)
_REPLACE = re.compile(r"\b(replace|overwrite|from scratch|start over|all of it|whole thing|even the days)\b", re.I)
_YES = re.compile(r"^\s*(ok(ay)?|yes|yep|yeah|sure|go ahead|do it|sounds good|push it|looks good)\b", re.I)


def wants_draft(message: str, had_draft: bool = False) -> bool:
    text = message or ""
    if _ASK.search(text):
        return True
    return had_draft and not _QUESTION.search(text) and bool(_REDO.search(text))


def wants_replace(message: str) -> bool:
    return bool(_REPLACE.search(message or ""))


def is_yes(message: str) -> bool:
    return bool(_YES.search(message or ""))


def _row(item) -> dict:
    row = asdict(item)
    row["price_amount"] = None if item.price_amount is None else str(item.price_amount)
    for key in ("last_updated", "expires_at", "start_at", "end_at"):
        value = getattr(item, key, None)
        row[key] = value.isoformat() if value else None
    row["images"] = list(item.images)[:3]
    # The chat carries the draft; the detail screen can do without the long text.
    row.pop("description", None)
    row.pop("details", None)
    return row


def _search(cache: dict, query: ListingQuery) -> list:
    key = query.cache_key()
    if key not in cache:
        try:
            cache[key] = [i for i in registry.search(query) if i.name]
        except Exception:  # a provider being down leaves a gap, not a failed draft
            cache[key] = []
    return cache[key]


def _pick(results: list, used: set, index: int = 0):
    fresh = [r for r in results if (r.provider, r.external_id) not in used]
    if not fresh:
        return None
    item = fresh[index % len(fresh)]
    used.add((item.provider, item.external_id))
    return item


def _spread(cities: list[TripCity], start: date, end: date) -> tuple[list[dict], list[dict]]:
    """The trip's cities laid evenly over its current dates: (days, stops) in the shape day_plan returns.

    Used when the saved stops no longer fit the trip's dates (they were moved or the dates changed).
    """
    seen: set[str] = set()
    ordered = []
    for city in cities:
        key = city.name.strip().lower()
        if key and key not in seen:
            seen.add(key)
            ordered.append(city)
    nights = max((end - start).days, 1)
    if not ordered:
        return [], []
    share, extra = divmod(nights, len(ordered))
    days: list[dict] = []
    stops: list[dict] = []
    cursor = start
    for index, city in enumerate(ordered):
        count = share + (1 if index < extra else 0)
        if count <= 0:
            continue
        leave = min(cursor + timedelta(days=count), end)
        stops.append({"name": city.name, "country_code": city.country_code, "arrive_on": cursor, "leave_on": leave})
        for offset in range((leave - cursor).days):
            days.append({"date": cursor + timedelta(days=offset), "city": city.name, "country_code": city.country_code})
        cursor = leave
    last = ordered[min(len(ordered), len(stops)) - 1] if stops else ordered[-1]
    days.append({"date": end, "city": last.name, "country_code": last.country_code})
    return days, stops


def _fits(space: TravelSpace, plan: dict, cities: list[TripCity]) -> bool:
    """The days have cities and no dated stop sits outside the trip's current dates.

    Stops with their own dates win: a day between them with no city is left empty, not re-spread.
    """
    if not any(d.get("city") for d in plan["days"]):
        return False
    if any(not d.get("city") for d in plan["days"]) and not any(c.arrive_on for c in cities):
        return False
    for city in cities:
        if city.arrive_on and (city.arrive_on > space.end_date or (city.leave_on or city.arrive_on) < space.start_date):
            return False
    return True


def _fmt(day: date) -> str:
    return day.strftime("%a %-d %b")


def build(session: Session, user: User, space: TravelSpace, replace: bool = False) -> tuple[str, dict | None]:
    """The reply and the proposal. Owner only, and only with dates and at least one city.

    Always built from the trip as it is now: its current dates and cities, never an earlier chat message.
    Days that already have something on them are left alone unless `replace` is set.
    """
    if space.user_id != user.id:
        return "Only the trip owner can have me draft the whole itinerary. You can suggest tiles from Discover.", None
    plan = day_plan(session, space)
    if not space.start_date or not space.end_date:
        return "Add the trip's dates and cities first, then ask me again and I'll draft the itinerary.", None
    cities = list(session.scalars(select(TripCity).where(TripCity.travel_space_id == space.id).order_by(TripCity.position)))
    spread = False
    if not _fits(space, plan, cities):
        days, stops = _spread(cities, space.start_date, space.end_date)
        if days:
            plan = {**plan, "days": days, "stops": stops}
            spread = True
    days = plan["days"][:MAX_DAYS]
    if not days:
        return "Add the trip's dates and cities first, then ask me again and I'll draft the itinerary.", None
    people = travellers.travellers(session, space, user)
    pace = travellers.group_pace(people)
    diet = " ".join(travellers.food_terms(people))
    topics = travellers.interest_terms(people)
    prefs = session.get(UserPreference, user.id)
    currency = prefs.home_currency if prefs else None
    guests = max(1, min(int((prefs.group_size if prefs else None) or len(people) or 1), 20))
    busy_days = {
        d for d in session.scalars(select(ItineraryItem.starts_on).where(
            ItineraryItem.travel_space_id == space.id, ItineraryItem.starts_on.is_not(None)
        ))
    }
    has_stay = {
        i.starts_on for i in session.scalars(select(ItineraryItem).where(
            ItineraryItem.travel_space_id == space.id, ItineraryItem.kind == ItineraryKind.accommodation
        ))
    }
    cache: dict = {}
    used: set = set()
    out: list[dict] = []
    skipped_days: list[date] = []

    def add(tab: str, day: date, item, target: str | None, time: str | None = None) -> None:
        row = _row(item)
        row["target"] = target
        listing = tiles.clean_listing(row, tab)
        out.append({"tab": tab, "day": day.isoformat(), "title": item.name[:160], "listing": listing,
                    "city": target, "time": time or DEFAULT_TIMES.get(tab)})

    for stop in plan["stops"]:
        if not stop.get("arrive_on") or (stop["arrive_on"] in has_stay and not replace):
            continue
        place = stop["name"]
        q = ListingQuery(category="stay", query=place, destination=place, country=stop.get("country_code"),
                         start_date=stop["arrive_on"], end_date=min(stop["leave_on"], space.end_date),
                         guests=guests, preferences={"currency": currency})
        item = _pick(_search(cache, q), used)
        if item:
            add("stay", stop["arrive_on"], item, place)
    for n, d in enumerate(days):
        place = d.get("city")
        if not place:
            continue
        day = d["date"]
        if day in busy_days and not replace:
            skipped_days.append(day)
            continue
        country = d.get("country_code")
        # Slow pace: something to do every other day. Packed: two things a day.
        activities = 0 if (pace == "relaxed" and n % 2 == 1) else 2 if pace == "packed" else 1
        wanted = [("activity", "activity", f"{topics[n % len(topics)]} in {place}" if topics else place, DEFAULT_TIMES["activity"])
                  for _ in range(activities)]
        if pace == "packed" and activities == 2:
            wanted[1] = ("activity", "activity", place, "15:00")
        wanted.append(("food", "place", f"{diet} restaurants in {place}".strip(), DEFAULT_TIMES["food"]))
        for tab, category, text, time in wanted:
            q = ListingQuery(category=category, query=text, destination=place, country=country,
                             start_date=day, end_date=day, guests=guests, preferences={"currency": currency})
            item = _pick(_search(cache, q), used, n)
            if item:
                add(tab, day, item, place, time)
    out = out[:MAX_TILES]
    first, last = space.start_date, space.end_date
    if not out:
        if skipped_days and not replace:
            return (f"Every day from {_fmt(first)} to {_fmt(last)} already has something planned, so I left them alone. "
                    "Say “plan it again from scratch” if you want me to add picks to them too."), None
        return "I couldn't find listings for this trip's cities right now, so there's nothing to draft yet.", None
    out.sort(key=lambda t: (t["day"], 0 if t["tab"] == "stay" else 1 if t["tab"] == "activity" else 2, t["time"] or ""))
    lines = []
    for t in out:
        label = {"stay": "Check in", "activity": "Do", "food": "Eat"}[t["tab"]]
        lines.append(f"{date.fromisoformat(t['day']).strftime('%a %-d %b')} {t['time']} · {label}: {t['title']}")
    notes = [f"This uses the trip's current dates, {_fmt(first)} to {_fmt(last)}."]
    if spread:
        notes.append("The saved stops didn't fit those dates, so I spread your cities across them.")
    if skipped_days:
        notes.append("I left " + ", ".join(_fmt(d) for d in skipped_days[:4]) + (" and more" if len(skipped_days) > 4 else "")
                     + " alone because they already have plans.")
    if replace and any(date.fromisoformat(t["day"]) in busy_days for t in out):
        notes.append("Some of these days already have plans. I'll add these next to them and won't remove anything.")
    if diet:
        notes.append(f"Food picks lean {diet}.")
    if pace == "relaxed":
        notes.append("I kept the pace slow, with something to do only every other day.")
    text = (
        f"Here's a draft itinerary with {len(out)} picks from Discover. " + " ".join(notes) + "\n" + "\n".join(lines)
        + "\n\nSay “yes, go ahead” to put it on the itinerary. Nothing gets booked; you can swap anything later."
    )
    return text, {"kind": "draft_itinerary", "travel_space_id": str(space.id), "title": "Draft itinerary", "tiles": out}


def _rating(value) -> Decimal | None:
    if isinstance(value, (int, float)) and 0 <= value <= 10:
        return Decimal(str(round(float(value), 1)))
    return None


def _time(value) -> str | None:
    text = str(value or "")
    return text if re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", text) else None


def push(session: Session, user: User, space: TravelSpace, items: list[dict]) -> dict:
    """Put each drafted tile on its itinerary day as a plain planned item. No decision is made; anyone can send one to a decision later."""
    if not items:
        raise AppError(422, "There is nothing in this draft.")
    placed = skipped = 0
    added: list[str] = []
    leave_on = {s["arrive_on"]: s["leave_on"] for s in day_plan(session, space)["stops"] if s.get("arrive_on")}
    for raw in items[:MAX_TILES]:
        tab = str(raw.get("tab") or "")[:20] or None
        title = str(raw.get("title") or "").strip()[:160]
        try:
            day = date.fromisoformat(str(raw.get("day"))[:10]) if raw.get("day") else None
        except ValueError:
            day = None
        if not title or (day and ((space.start_date and day < space.start_date) or (space.end_date and day > space.end_date))):
            skipped += 1
            continue
        # The same tile already on that day (asked twice): leave it.
        dup = session.scalars(select(ItineraryItem).where(
            ItineraryItem.travel_space_id == space.id, ItineraryItem.title == title[:240],
            ItineraryItem.starts_on == day, ItineraryItem.added_by_id == user.id,
        )).first()
        if dup is not None:
            skipped += 1
            continue
        end = None
        if tab == "stay" and day:
            leave = leave_on.get(day)
            end = leave or day + timedelta(days=1)
        item = tiles.add_to_itinerary(session, space, user, title=title, tab=tab, listing=raw.get("listing"), day=day, end_day=end,
                                  time=_time(raw.get("time")), city=str(raw.get("city") or "")[:120] or None)
        added.append(str(item.id))
        placed += 1
    # The audit row doubles as the change receipt: undo reads the item ids back from it.
    change = record_audit(session, user.id, "planner", space.id, "draft_pushed", travel_space_id=space.id,
                          summary=f"Vyago put {placed} drafted picks on the itinerary", changes={"item_ids": added})
    session.commit()
    return {"placed": placed, "skipped": skipped, "change_id": str(change.id), "item_ids": added}
