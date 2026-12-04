"""Which notifications a person wants, per trip, and when pushes may arrive (wireframes J3, J4).

Two separate switches, both applied when a notification is created:
- a per-trip topic switch (suggestions, votes, decisions, not-booked reminders, deadlines). A muted
  topic creates nothing at all; changes to confirmed bookings are always sent;
- quiet hours: the notification is still saved at once, but its push waits until the window ends.
"""

import uuid
from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models.entities import SpaceNotificationPref, UserPreference

# Notification kind -> the switch that controls it. Kinds not listed are never muted.
TOPIC_BY_KIND = {
    "slot_option": "suggestions",
    "slot_new": "votes",
    "slot_tie": "votes",
    "slot_vote_changed": "votes",
    "slot_decided": "decisions",
    "slot_reopened": "decisions",
    "price_changed": "suggestions",
    "option_unavailable": "suggestions",
    "slot_not_booked": "not_booked",
    "deadline": "deadlines",
    "permit": "deadlines",
}
TOPICS = ("suggestions", "votes", "decisions", "not_booked", "deadlines")

# Notification kind -> the inbox filter chip it appears under (J3): votes, bookings, money, other.
GROUP_BY_KIND = {
    "slot_new": "votes",
    "slot_option": "votes",
    "slot_tie": "votes",
    "slot_vote_changed": "votes",
    "slot_decided": "votes",
    "slot_reopened": "votes",
    "price_changed": "votes",
    "option_unavailable": "votes",
    "slot_booked": "bookings",
    "slot_not_booked": "bookings",
    "booking_import": "bookings",
    "booking_review": "bookings",
    "booking_pending": "bookings",
    "import_needs_review": "bookings",
    "return_loop_match": "bookings",
    "nightly_summary": "bookings",
    "deadline": "bookings",
    "expense_added": "money",
    "payment_recorded": "money",
}
GROUPS = ("votes", "bookings", "money")


def group_of(kind: str) -> str:
    return GROUP_BY_KIND.get(kind, "other")


def prefs_for(session: Session, user_id: uuid.UUID, space_id: uuid.UUID) -> SpaceNotificationPref | None:
    return session.query(SpaceNotificationPref).filter_by(user_id=user_id, travel_space_id=space_id).first()


def wants(session: Session, user_id: uuid.UUID, kind: str, space_id: uuid.UUID | None) -> bool:
    topic = TOPIC_BY_KIND.get(kind)
    if topic is None or space_id is None:
        return True
    row = prefs_for(session, user_id, space_id)
    return True if row is None else bool(getattr(row, topic))


def _clock(value: str | None) -> time | None:
    try:
        hour, minute = (value or "").split(":")
        return time(int(hour), int(minute))
    except ValueError:
        return None


def valid_clock(value: str) -> bool:
    return _clock(value) is not None and len(value) == 5


def quiet_until(preference: UserPreference | None, now: datetime | None = None) -> datetime | None:
    """The UTC moment a push held for quiet hours may go out, or None when pushes may go now."""
    if preference is None:
        return None
    start, end = _clock(preference.quiet_start), _clock(preference.quiet_end)
    if start is None or end is None or start == end:
        return None
    now = now or datetime.now(UTC)
    try:
        zone = ZoneInfo(preference.timezone or "UTC")
    except Exception:  # noqa: BLE001 - an unknown zone falls back to UTC
        zone = ZoneInfo("UTC")
    local = now.astimezone(zone)
    clock = local.time()
    inside = start <= clock < end if start < end else (clock >= start or clock < end)
    if not inside:
        return None
    release = local.replace(hour=end.hour, minute=end.minute, second=0, microsecond=0)
    if release <= local:
        release += timedelta(days=1)
    return release.astimezone(UTC)
