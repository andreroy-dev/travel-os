"""Usernames: short unique handles, stored lower-case.

Rules: 3 to 30 characters, letters, digits, dots and underscores, starting with a
letter, no two dots in a row and no dot at the end. Some words are kept back so a
handle cannot pass for the app or its staff.
"""

import re
import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.entities import User

_PATTERN = re.compile(r"^[a-z][a-z0-9._]{2,29}$")
RESERVED = {
    "admin", "administrator", "api", "app", "help", "me", "mod", "moderator", "null",
    "owner", "root", "security", "settings", "staff", "support", "system", "travelos", "vyago",
    "travel_os", "travel.os", "undefined", "you",
}


def normalise(raw: str) -> str:
    return raw.strip().lstrip("@").lower()


def problem(name: str) -> str | None:
    """Why a (normalised) username cannot be used, or None when its form is fine."""
    if len(name) < 3:
        return "Use at least 3 characters."
    if len(name) > 30:
        return "Use 30 characters or fewer."
    if not _PATTERN.match(name):
        return "Start with a letter, then use letters, numbers, dots or underscores."
    if ".." in name or name.endswith("."):
        return "Dots can't be doubled or come last."
    if name in RESERVED:
        return "That username is reserved."
    return None


def taken(session: Session, name: str, by: uuid.UUID | None = None) -> bool:
    query = select(User.id).where(func.lower(User.username) == name)
    if by is not None:
        query = query.where(User.id != by)
    return session.scalar(query) is not None


def suggest(session: Session, display_name: str, email: str | None) -> str | None:
    """A free username based on the person's name, for the picker to offer."""
    base = re.sub(r"[^a-z0-9]+", ".", (display_name or (email or "").split("@")[0]).lower()).strip(".")
    base = re.sub(r"\.{2,}", ".", base)
    if not base or not base[0].isalpha():
        base = f"traveller.{base}".strip(".")
    base = base[:24]
    if len(base) < 3:
        base = f"{base}.trips"
    for n in range(0, 50):
        name = base if n == 0 else f"{base}{n + 1}"
        if problem(name) is None and not taken(session, name):
            return name
    return None
