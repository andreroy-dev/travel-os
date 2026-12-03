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
from app.models.memories import MemoryPhoto

PLANS = ("free", "premium")


@dataclass(frozen=True)
class Limits:
    plan: str
    ai_daily_requests: int
    ai_monthly_requests: int
    ai_monthly_spend_usd: float
    photo_quota_bytes: int
    max_spaces: int | None  # None means unlimited


def is_premium(user: User) -> bool:
    if user.plan != "premium":
        return False
    until = user.plan_until
    if until is None:
        return True
    if until.tzinfo is None:
        until = until.replace(tzinfo=UTC)
    return until > datetime.now(UTC)


def limits_for(premium: bool) -> Limits:
    s = get_settings()
    if premium:
        return Limits("premium", s.premium_ai_daily_request_limit, s.premium_ai_monthly_request_limit,
                      s.premium_ai_monthly_spend_cap_usd, s.premium_photo_quota_bytes, None)
    return Limits("free", s.ai_daily_request_limit, s.ai_monthly_request_limit,
                  s.ai_monthly_spend_cap_usd, s.photo_quota_bytes, s.free_max_spaces)


def limits(session: Session, user_id: uuid.UUID) -> Limits:
    user = session.get(User, user_id)
    return limits_for(bool(user) and is_premium(user))


def active_spaces(session: Session, user_id: uuid.UUID) -> int:
    return int(session.scalar(
        select(func.count()).select_from(TravelSpace).where(TravelSpace.user_id == user_id, TravelSpace.status != TravelSpaceStatus.archived)
    ) or 0)


def check_can_create_space(session: Session, user: User) -> None:
    cap = limits_for(is_premium(user)).max_spaces
    if cap is not None and active_spaces(session, user.id) >= cap:
        raise AppError(402, f"The free plan has up to {cap} active trips. Archive one or upgrade to add more.")


def set_plan(user: User, plan: str, until: datetime | None, source: str | None) -> None:
    if plan not in PLANS:
        raise AppError(422, "Unknown plan.")
    user.plan = plan
    user.plan_until = until if plan == "premium" else None
    user.plan_source = source if plan == "premium" else None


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
            "by_task": [{"task": t, "calls": int(n), "spend_usd": round(int(c) / 1_000_000, 4)} for t, n, c in by_task],
        },
        "photo_storage": {
            "bytes": stored,
            "gb": round(stored / 1024**3, 3),
            "approx_monthly_cost_usd": round(stored / 1024**3 * 0.021, 4),
            "note": "Estimated at the Supabase over-quota rate of $0.021 per GB-month; see docs/STORAGE_AND_COSTS.md.",
        },
    }
