"""Plan, limits and cost (PRD v4 A11). Limits are enforced on the server in `services/plans.py`.

`GET /plan` shows the caller their plan and use. The webhook is how a payment provider
(for example RevenueCat) grants or ends Premium or Memory Keeper, and a Trip Pass; it and the cost overview are off (404)
until `PLAN_WEBHOOK_SECRET` is set, and then need `Authorization: Bearer <secret>`.
"""

import hmac
from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Header, Request
from pydantic import BaseModel
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession
from app.core.config import get_settings
from app.core.errors import AppError
from app.models.entities import TravelSpace, TripMember, User
from app.models.memories import TripPass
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
        "video_limits": {
            "free": plans.limits_for("free").max_video_bytes,
            "keeper": plans.limits_for("keeper").max_video_bytes,
            "premium": plans.limits_for("premium").max_video_bytes,
            "trip_pass": get_settings().video_max_pass_bytes,
        },
        "trip_passes": _trip_passes(session, user),
        "billing_enabled": bool(get_settings().plan_webhook_secret),
    }


def _trip_passes(session, user: User) -> list[dict]:
    """Active Trip Passes on trips this person owns or is on, soonest to end first."""
    member_of = select(TripMember.travel_space_id).where(TripMember.user_id == user.id)
    rows = session.execute(
        select(TripPass, TravelSpace.title).join(TravelSpace, TravelSpace.id == TripPass.travel_space_id)
        .where((TravelSpace.user_id == user.id) | TravelSpace.id.in_(member_of))
    ).all()
    out = []
    for row, title in rows:
        if plans.active_pass(session, row.travel_space_id) is None:
            continue
        people = int(session.scalar(select(func.count()).select_from(TripMember).where(TripMember.travel_space_id == row.travel_space_id)) or 1)
        out.append({
            "travel_space_id": str(row.travel_space_id), "title": title, "tier": row.tier,
            "storage_bytes": row.storage_bytes, "expires_at": row.expires_at.isoformat(), "people": max(people, 1),
        })
    return sorted(out, key=lambda p: p["expires_at"])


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


def product_kind(product_id: str) -> tuple[str, str] | None:
    """Map a store product id to ("plan", "keeper"|"premium") or ("pass", tier). Ids contain the word, e.g. app.vyago.keeper.yearly."""
    p = (product_id or "").lower()
    if "trip" in p or "pass" in p:
        for tier in ("weekend", "week", "month"):
            if tier in p:
                return ("pass", tier)
        return None
    if "keeper" in p:
        return ("plan", "keeper")
    if "premium" in p:
        return ("plan", "premium")
    return None


GRANT_EVENTS = {"INITIAL_PURCHASE", "RENEWAL", "UNCANCELLATION", "PRODUCT_CHANGE", "NON_RENEWING_PURCHASE"}


@router.post("/plan/revenuecat")
async def revenuecat_webhook(request: Request, session: DbSession, authorization: str | None = Header(default=None)) -> dict:
    """RevenueCat sends every purchase, renewal and expiry here. The app signs people in to RevenueCat with their Travel OS
    user id, so `app_user_id` is our user. Subscriptions set Keeper or Premium until the expiry date (so a missed expiry
    event still lapses by itself); a Trip Pass purchase carries the trip in the `travel_space_id` subscriber attribute.
    Same bearer secret as the other plan webhooks. Always answers 200 for events it deliberately skips, so RevenueCat does not retry."""
    _require_secret(authorization)
    body = await request.json()
    event = (body or {}).get("event") or {}
    kind = event.get("type", "")
    if kind == "TEST":
        return {"ok": True, "handled": "test"}
    try:
        user = session.get(User, UUID(str(event.get("app_user_id") or event.get("original_app_user_id") or "")))
    except ValueError:
        return {"ok": True, "ignored": "app_user_id is not a Travel OS user"}
    if user is None:
        return {"ok": True, "ignored": "no such user"}
    product = product_kind(event.get("product_id") or "")
    if product is None:
        return {"ok": True, "ignored": "unknown product"}
    until_ms = event.get("expiration_at_ms")
    until = datetime.fromtimestamp(until_ms / 1000, UTC) if until_ms else None
    source = (event.get("store") or "revenuecat").lower()
    what, value = product
    if what == "pass":
        if kind not in GRANT_EVENTS:
            return {"ok": True, "ignored": kind}
        attr = (event.get("subscriber_attributes") or {}).get("travel_space_id") or {}
        try:
            space_id = UUID(str(attr.get("value")))
        except ValueError:
            return {"ok": True, "ignored": "no trip on the purchase"}
        if session.get(TravelSpace, space_id) is None:
            return {"ok": True, "ignored": "no such trip"}
        plans.grant_trip_pass(session, space_id, value, user.id, None, source)
        session.commit()
        return {"ok": True, "handled": "trip_pass", "tier": value}
    if kind in GRANT_EVENTS:
        # Never move someone down while a higher plan of theirs is still running.
        if not (user.plan == "premium" and value == "keeper" and plans.is_premium(user)):
            plans.set_plan(user, value, until, source)
        session.commit()
        return {"ok": True, "handled": "plan", "plan": user.plan}
    if kind == "EXPIRATION":
        if user.plan == value:
            plans.set_plan(user, "free", None, None)
            session.commit()
        return {"ok": True, "handled": "expired", "plan": user.plan}
    return {"ok": True, "ignored": kind}


@router.get("/admin/costs")
def costs(session: DbSession, authorization: str | None = Header(default=None)) -> dict:
    """This month's model spend, active AI users, cost per active user and stored photo bytes."""
    _require_secret(authorization)
    return plans.cost_overview(session)
