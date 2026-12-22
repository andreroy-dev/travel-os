"""Plans and entitlements (PRD v4 A11). Limits are enforced here, on the server, never in the app.

Two plans: free and premium. `limits(user)` is the single answer to "what may this person
do"; the model gateway, photo storage and trip creation all read it. Premium is granted only
by the payment webhook and lapses on its own when `plan_until` passes.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.models.entities import AiUsage, TravelSpace, TravelSpaceStatus, User
from app.models.memories import MemoryPhoto, TripPass

PLANS = ("free", "keeper", "premium")
TRIP_PASS_TIERS = ("weekend", "week", "month")


@dataclass(frozen=True)
class Limits:
    plan: str
    ai_daily_requests: int
    ai_monthly_requests: int
    ai_monthly_spend_usd: float
    photo_quota_bytes: int
    max_video_bytes: int
    max_spaces: int | None  # None means unlimited
    ai_monthly_drafts: int | None = None  # itinerary drafts a month; None means unlimited


def _plan_active(user: User, plan: str) -> bool:
    if user.plan != plan:
        return False
    until = user.plan_until
    if until is None:
        return True
    if until.tzinfo is None:
        until = until.replace(tzinfo=UTC)
    return until > datetime.now(UTC)


def is_premium(user: User) -> bool:
    return _plan_active(user, "premium")


def is_keeper(user: User) -> bool:
    return _plan_active(user, "keeper")


def effective_plan(user: User | None) -> str:
    """"premium", "keeper" or "free". Premium includes everything Memory Keeper does."""
    if user is None:
        return "free"
    if is_premium(user):
        return "premium"
    return "keeper" if is_keeper(user) else "free"


def limits_for(plan: bool | str) -> Limits:
    """Limits for a plan name. A bool is accepted for older callers (True means premium)."""
    name = ("premium" if plan else "free") if isinstance(plan, bool) else plan
    s = get_settings()
    if name == "premium":
        return Limits("premium", s.premium_ai_daily_request_limit, s.premium_ai_monthly_request_limit,
                      s.premium_ai_monthly_spend_cap_usd, s.premium_photo_quota_bytes, s.video_max_premium_bytes, None)
    # Memory Keeper is storage and memories only: free AI and trip limits, a bigger photo quota.
    quota = s.keeper_photo_quota_bytes if name == "keeper" else s.photo_quota_bytes
    video = s.video_max_keeper_bytes if name == "keeper" else s.video_max_free_bytes
    return Limits(name, s.ai_daily_request_limit, s.ai_monthly_request_limit,
                  s.ai_monthly_spend_cap_usd, quota, video, s.free_max_spaces, s.free_monthly_drafts)


def limits(session: Session, user_id: uuid.UUID) -> Limits:
    user = session.get(User, user_id)
    return limits_for(effective_plan(user))


def active_spaces(session: Session, user_id: uuid.UUID) -> int:
    return int(session.scalar(
        select(func.count()).select_from(TravelSpace).where(TravelSpace.user_id == user_id, TravelSpace.status != TravelSpaceStatus.archived)
    ) or 0)


def check_can_create_space(session: Session, user: User) -> None:
    cap = limits_for(effective_plan(user)).max_spaces
    if cap is not None and active_spaces(session, user.id) >= cap:
        raise AppError(402, f"The free plan has up to {cap} active trips. Archive one or upgrade to add more.", "trip_limit")


def set_plan(user: User, plan: str, until: datetime | None, source: str | None) -> None:
    if plan not in PLANS:
        raise AppError(422, "Unknown plan.")
    paid = plan in ("premium", "keeper")
    user.plan = plan
    user.plan_until = until if paid else None
    user.plan_source = source if paid else None


def photo_bytes(session: Session, user_id: uuid.UUID) -> int:
    return int(session.scalar(select(func.coalesce(func.sum(MemoryPhoto.file_size), 0)).where(MemoryPhoto.user_id == user_id)) or 0)


def cost_overview(session: Session) -> dict:
    """What the product costs to run, this month: model spend per active user and stored bytes (PRD KPI)."""
    now = datetime.now(UTC)
    start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    spend, calls, users = session.execute(
        select(func.coalesce(func.sum(AiUsage.cost_micro_usd), 0), func.count(), func.count(func.distinct(AiUsage.user_id)))
        .where(AiUsage.status == "ok", AiUsage.created_at >= start)
    ).one()
    by_task = session.execute(
        select(AiUsage.task, func.count(), func.coalesce(func.sum(AiUsage.cost_micro_usd), 0))
        .where(AiUsage.status == "ok", AiUsage.created_at >= start).group_by(AiUsage.task)
    ).all()
    free_spend, free_active = session.execute(
        select(func.coalesce(func.sum(AiUsage.cost_micro_usd), 0), func.count(func.distinct(AiUsage.user_id)))
        .join(User, User.id == AiUsage.user_id)
        .where(AiUsage.status == "ok", AiUsage.created_at >= start, User.plan != "premium")
    ).one()
    free_ai_per_user = int(free_spend) / 1_000_000 / free_active if free_active else 0.0
    stored = int(session.scalar(select(func.coalesce(func.sum(MemoryPhoto.file_size), 0))) or 0)
    people = int(session.scalar(select(func.count()).select_from(User)) or 0)
    premium = sum(1 for u in session.scalars(select(User).where(User.plan == "premium")).all() if is_premium(u))
    ai_usd = int(spend) / 1_000_000
    return {
        "month_start": start.date().isoformat(),
        "users": people, "premium_users": premium,
        "ai": {
            "calls": int(calls), "active_users": int(users), "spend_usd": round(ai_usd, 4),
            "cost_per_active_user_usd": round(ai_usd / users, 4) if users else 0.0,
            "free_plan": {
                "active_users": int(free_active), "spend_usd": round(int(free_spend) / 1_000_000, 4),
                "cost_per_active_user_usd": round(free_ai_per_user, 4),
                "target_per_user_usd": 0.03,
                "note": "Target is $0.03 per free person per month across model spend and storage; storage worst case is the 1 GB quota at $0.015.",
            },
            "by_task": [{"task": t, "calls": int(n), "spend_usd": round(int(c) / 1_000_000, 4)} for t, n, c in by_task],
        },
        "photo_storage": {
            "bytes": stored,
            "gb": round(stored / 1024**3, 3),
            "approx_monthly_cost_usd": round(stored / 1024**3 * 0.021, 4),
            "note": "Estimated at the Supabase over-quota rate of $0.021 per GB-month; see docs/STORAGE_AND_COSTS.md.",
        },
    }


# ---- Trip Pass: one person buys it, the whole trip benefits ----

def pass_defaults(tier: str) -> tuple[int, int]:
    """(storage bytes, days of validity) for a Trip Pass tier."""
    s = get_settings()
    table = {
        "weekend": (s.trip_pass_weekend_bytes, s.trip_pass_weekend_days),
        "week": (s.trip_pass_week_bytes, s.trip_pass_week_days),
        "month": (s.trip_pass_month_bytes, s.trip_pass_month_days),
    }
    if tier not in table:
        raise AppError(422, "Unknown Trip Pass tier.")
    return table[tier]


def active_pass(session: Session, space_id: uuid.UUID) -> TripPass | None:
    row = session.scalar(select(TripPass).where(TripPass.travel_space_id == space_id))
    if row is None:
        return None
    until = row.expires_at if row.expires_at.tzinfo else row.expires_at.replace(tzinfo=UTC)
    return row if until > datetime.now(UTC) else None


def grant_trip_pass(session: Session, space_id: uuid.UUID, tier: str, bought_by: uuid.UUID | None,
                    expires_at: datetime | None = None, source: str | None = None, keep_better: bool = False) -> TripPass:
    """Give the trip a pass. With `keep_better`, a running pass is never shortened or made smaller by a later purchase."""
    from datetime import timedelta

    storage, days = pass_defaults(tier)
    row = session.scalar(select(TripPass).where(TripPass.travel_space_id == space_id))
    until = expires_at or datetime.now(UTC) + timedelta(days=days)
    running = active_pass(session, space_id) if keep_better else None
    if running is not None:
        ends = running.expires_at if running.expires_at.tzinfo else running.expires_at.replace(tzinfo=UTC)
        until = max(until, ends)
        if running.storage_bytes > storage:
            tier, storage = running.tier, running.storage_bytes
    if row is None:
        row = TripPass(travel_space_id=space_id)
        session.add(row)
    row.bought_by_id, row.tier, row.storage_bytes, row.expires_at, row.source = bought_by, tier, storage, until, source
    return row


def space_photo_bytes(session: Session, space_id: uuid.UUID) -> int:
    return int(session.scalar(select(func.coalesce(func.sum(MemoryPhoto.file_size), 0)).where(MemoryPhoto.travel_space_id == space_id)) or 0)


def full_memories(session: Session, space_id: uuid.UUID, user: User) -> bool:
    """True when the full trip film and per-person cuts are unlocked for this person: an active Trip Pass
    on the trip (everyone benefits), or the person is on Memory Keeper or Premium."""
    return active_pass(session, space_id) is not None or effective_plan(user) != "free"


def max_video_bytes(session: Session, user: User, space_id: uuid.UUID, direct: bool = False) -> int:
    """The largest single video this person may add to this trip: their plan's size, or the Trip Pass size
    when the trip has an active pass, whichever is bigger, never above what the server can take today."""
    s = get_settings()
    size = limits_for(effective_plan(user)).max_video_bytes
    if active_pass(session, space_id) is not None:
        size = max(size, s.video_max_pass_bytes)
    # A direct upload goes phone to storage, so the server's in-memory ceiling does not apply.
    return size if direct else min(size, s.video_server_ceiling_bytes)


# ---- After a Trip Pass ends: a download window, then anything over the person's plan goes ----

def grace_ends(session: Session, space_id: uuid.UUID) -> datetime | None:
    """When the download window closes for a trip whose Trip Pass has ended. None while a pass is active
    or when the trip never had one."""
    row = session.scalar(select(TripPass).where(TripPass.travel_space_id == space_id))
    if row is None or active_pass(session, space_id) is not None:
        return None
    from datetime import timedelta

    until = row.expires_at if row.expires_at.tzinfo else row.expires_at.replace(tzinfo=UTC)
    return until + timedelta(days=get_settings().trip_media_grace_days)


def trip_media_to_remove(session: Session, space_id: uuid.UUID, now: datetime | None = None) -> list[MemoryPhoto]:
    """Files to remove once the download window has closed: for each person, the newest files on this trip
    until what they keep is within their own plan's storage. Empty while the window is open."""
    now = now or datetime.now(UTC)
    closes = grace_ends(session, space_id)
    if closes is None or closes > now:
        return []
    out: list[MemoryPhoto] = []
    people = session.scalars(select(MemoryPhoto.user_id).where(MemoryPhoto.travel_space_id == space_id).distinct()).all()
    for person in people:
        quota = limits(session, person).photo_quota_bytes
        used = photo_bytes(session, person)
        if used <= quota:
            continue
        mine = session.scalars(select(MemoryPhoto).where(
            MemoryPhoto.travel_space_id == space_id, MemoryPhoto.user_id == person, MemoryPhoto.file_key.is_not(None)
        ).order_by(MemoryPhoto.created_at.desc())).all()
        for photo in mine:
            if used <= quota:
                break
            out.append(photo)
            used -= photo.file_size
    return out
