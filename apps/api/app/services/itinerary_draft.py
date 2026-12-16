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
from app.models.entities import ItineraryItem, TravelSpace, User, UserPreference
from app.services import tiles
from app.services.audit import record_audit
from app.services.providers import ListingQuery, registry
from app.services.trip_cities import day_plan

MAX_DAYS = 14
# When each kind of pick happens unless told otherwise: check-in, the day's activity, dinner.
DEFAULT_TIMES = {"stay": "15:00", "activity": "10:30", "food": "19:30"}
MAX_TILES = 60

_ASK = re.compile(r"\b(draft|build|make|create|plan|put together|write)\b.*\b(itinerary|whole trip|full plan|day[- ]by[- ]day)\b", re.I)
_YES = re.compile(r"^\s*(ok(ay)?|yes|yep|yeah|sure|go ahead|do it|sounds good|push it|looks good)\b", re.I)


def wants_draft(message: str) -> bool:
    return bool(_ASK.search(message or ""))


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


def build(session: Session, user: User, space: TravelSpace) -> tuple[str, dict | None]:
    """The reply and the proposal. Owner only, and only with dates and at least one city."""
    if space.user_id != user.id:
        return "Only the trip owner can have me draft the whole itinerary. You can suggest tiles from Discover.", None
    plan = day_plan(session, space)
    days = plan["days"][:MAX_DAYS]
    if not days or not space.start_date or not space.end_date:
        return "Add the trip's dates and cities first, then ask me again and I'll draft the itinerary.", None
    prefs = session.get(UserPreference, user.id)
    currency = prefs.home_currency if prefs else None
    guests = max(1, min(int((prefs.group_size if prefs else None) or 1), 20))
    cache: dict = {}
    used: set = set()
    out: list[dict] = []

    def add(tab: str, day: date, item, target: str | None) -> None:
        row = _row(item)
        row["target"] = target
        listing = tiles.clean_listing(row, tab)
        out.append({"tab": tab, "day": day.isoformat(), "title": item.name[:160], "listing": listing,
                    "city": target, "time": DEFAULT_TIMES.get(tab)})

    for stop in plan["stops"]:
        if not stop.get("arrive_on"):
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
        country = d.get("country_code")
        for tab, category, text in (("activity", "activity", place), ("food", "place", f"restaurants in {place}")):
            q = ListingQuery(category=category, query=text, destination=place, country=country,
                             start_date=day, end_date=day, guests=guests, preferences={"currency": currency})
            item = _pick(_search(cache, q), used, n)
            if item:
                add(tab, day, item, place)
    out = out[:MAX_TILES]
    if not out:
        return "I couldn't find listings for this trip's cities right now, so there's nothing to draft yet.", None
    out.sort(key=lambda t: (t["day"], 0 if t["tab"] == "stay" else 1 if t["tab"] == "activity" else 2))
    lines = []
    for t in out:
        label = {"stay": "Check in", "activity": "Do", "food": "Eat"}[t["tab"]]
        lines.append(f"{date.fromisoformat(t['day']).strftime('%a %-d %b')} {t['time']} · {label}: {t['title']}")
    text = (
        f"Here's a draft itinerary with {len(out)} picks from Discover:\n" + "\n".join(lines)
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
