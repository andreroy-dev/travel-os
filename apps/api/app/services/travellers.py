"""Who is on the trip, and what they like: the companion's "knows you" context.

Only first names and preference fields leave here: no emails, ids or other personal data.
"""

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import TravelSpace, TripMember, User, UserPreference

PREF_FIELDS = (
    "interests", "food_preferences", "accessibility_notes", "pace", "budget_level", "travel_style",
    "trip_type", "climate", "travelling_party", "group_size",
)


def first_name(user: User) -> str:
    name = (user.display_name or "").strip().split(" ")[0]
    return name[:40] or "Traveller"


def _row(user: User, prefs: UserPreference | None, own: bool = False) -> dict:
    out: dict = {"name": first_name(user)}
    for field in PREF_FIELDS:
        # Accessibility notes can say something about health, so only the person who wrote them gets them back.
        if field == "accessibility_notes" and not own:
            continue
        value = getattr(prefs, field, None) if prefs is not None else None
        if value in (None, "", []):
            continue
        out[field] = [str(v)[:60] for v in value[:8]] if isinstance(value, list) else value
    return out


def travellers(session: Session, space: TravelSpace | None, user: User) -> list[dict]:
    """The trip's owner and every member (or just the asker with no trip), first names and preferences only."""
    people: list[User] = []
    if space is not None:
        owner = session.get(User, space.user_id)
        if owner is not None:
            people.append(owner)
        for member in session.scalars(select(TripMember).where(TripMember.travel_space_id == space.id).order_by(TripMember.joined_at)):
            person = session.get(User, member.user_id)
            if person is not None and all(person.id != p.id for p in people):
                people.append(person)
    if all(user.id != p.id for p in people):
        people.insert(0, user)
    return [_row(p, session.get(UserPreference, p.id), own=p.id == user.id) for p in people]


def food_terms(people: list[dict], limit: int = 2) -> list[str]:
    seen: list[str] = []
    for person in people:
        for term in person.get("food_preferences") or []:
            low = str(term).strip().lower()
            if low and low not in seen and low not in ("none", "no preference", "anything"):
                seen.append(low)
    return seen[:limit]


def interest_terms(people: list[dict]) -> list[str]:
    seen: list[str] = []
    for person in people:
        for term in person.get("interests") or []:
            low = str(term).strip().lower()
            if low and low not in seen:
                seen.append(low)
    return seen


def group_pace(people: list[dict]) -> str:
    """relaxed if anyone wants it slow, packed if most want it full, otherwise balanced."""
    paces = [p.get("pace") for p in people if p.get("pace")]
    if "relaxed" in paces:
        return "relaxed"
    if paces and paces.count("packed") * 2 > len(paces):
        return "packed"
    return "balanced"


def rank_by_interest(listings: list, terms: list[str]) -> list:
    """Stable, light re-rank: a listing that mentions a traveller's interest moves up; nothing is dropped."""
    if not terms:
        return list(listings)
    patterns = [re.compile(re.escape(t), re.I) for t in terms]

    def score(item) -> int:
        text = " ".join(str(x) for x in (getattr(item, "name", ""), getattr(item, "description", ""), getattr(item, "category", "")) if x)
        return -sum(1 for p in patterns if p.search(text))

    return sorted(listings, key=score)
