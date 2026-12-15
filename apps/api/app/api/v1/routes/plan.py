"""Plan, limits and cost (PRD v4 A11). Limits are enforced on the server in `services/plans.py`.

`GET /plan` shows the caller their plan and use. The webhook is how a payment provider
(for example RevenueCat) grants or ends Premium or Memory Keeper, and a Trip Pass; it and the cost overview are off (404)
until `PLAN_WEBHOOK_SECRET` is set, and then need `Authorization: Bearer <secret>`.
"""

import hmac
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Header
from pydantic import BaseModel
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.core.config import get_settings
from app.core.errors import AppError
from app.models.entities import TravelSpace, User
from app.services import gateway, plans

router = APIRouter()


def _usage(session, user: User) -> dict:
    lim = plans.limits_for(plans.effective_plan(user))
    return {
        "plan": lim.plan,
        "plan_until": user.plan_until.isoformat() if lim.plan != "free" and user.plan_until else None,
        "limits": {
            "ai_daily_requests": lim.ai_daily_requests,
            "ai_monthly_requests": lim.ai_monthly_requests,
            "photo_quota_bytes": lim.photo_quota_bytes,
            "max_spaces": lim.max_spaces,
        },
        "use": {
            "ai": gateway.usage_summary(session, user.id),
            "photo_bytes": plans.photo_bytes(session, user.id),
            "active_spaces": plans.active_spaces(session, user.id),
        },
        "premium_limits": {
            "ai_daily_requests": plans.limits_for(True).ai_daily_requests,
            "ai_monthly_requests": plans.limits_for(True).ai_monthly_requests,
            "photo_quota_bytes": plans.limits_for(True).photo_quota_bytes,
            "max_spaces": None,
        },
        "keeper_limits": {"photo_quota_bytes": plans.limits_for("keeper").photo_quota_bytes},
        "billing_enabled": bool(get_settings().plan_webhook_secret),
    }


@router.get("/plan")
def my_plan(user: CurrentUser, session: DbSession) -> dict:
    return _usage(session, user)


def _require_secret(authorization: str | None) -> None:
    secret = get_settings().plan_webhook_secret
    if not secret:
        raise AppError(404, "Not found.")
    given = (authorization or "").removeprefix("Bearer ").strip()
    if not hmac.compare_digest(given.encode(), secret.encode()):
        raise AppError(401, "Not allowed.")


class PlanEventIn(BaseModel):
    user_id: UUID | None = None
    email: str | None = None
    plan: str
    until: datetime | None = None
    source: str | None = None


@router.post("/plan/webhook")
def plan_webhook(
    payload: PlanEventIn, session: DbSession, authorization: str | None = Header(default=None)
) -> dict:
    _require_secret(authorization)
    if payload.user_id is not None:
        user = session.get(User, payload.user_id)
    elif payload.email:
        user = session.scalar(select(User).where(User.email == payload.email.lower()))
    else:
        raise AppError(422, "Give user_id or email.")
    if user is None:
        raise AppError(404, "No such user.")
    plans.set_plan(user, payload.plan, payload.until, payload.source)
    session.commit()
    return {"user_id": str(user.id), "plan": user.plan}


class TripPassEventIn(BaseModel):
    travel_space_id: UUID
    tier: str
    bought_by_user_id: UUID | None = None
    until: datetime | None = None
    source: str | None = None


@router.post("/plan/trip-pass")
def trip_pass_webhook(
    payload: TripPassEventIn, session: DbSession, authorization: str | None = Header(default=None)
) -> dict:
    """A payment provider reports a Trip Pass purchase. Everyone on the trip gets the pass's storage and film."""
    _require_secret(authorization)
    if session.get(TravelSpace, payload.travel_space_id) is None:
        raise AppError(404, "No such trip.")
    row = plans.grant_trip_pass(session, payload.travel_space_id, payload.tier, payload.bought_by_user_id, payload.until, payload.source)
    session.commit()
    return {"travel_space_id": str(row.travel_space_id), "tier": row.tier, "storage_bytes": row.storage_bytes, "expires_at": row.expires_at.isoformat()}


@router.get("/admin/costs")
def costs(session: DbSession, authorization: str | None = Header(default=None)) -> dict:
    """This month's model spend, active AI users, cost per active user and stored photo bytes."""
    _require_secret(authorization)
    return plans.cost_overview(session)
