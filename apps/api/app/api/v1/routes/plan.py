"""Plan, limits and cost (PRD v4 A11). Limits are enforced on the server in `services/plans.py`.

`GET /plan` shows the caller their plan and use. The webhook is how a payment provider
(for example RevenueCat) grants or ends Premium or Memory Keeper, and a Trip Pass; it and the cost overview are off (404)
until `PLAN_WEBHOOK_SECRET` is set, and then need `Authorization: Bearer <secret>`.
"""

import hmac
from datetime import UTC, datetime, timedelta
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
STORES = {"app_store", "mac_app_store", "play_store", "amazon", "stripe", "rc_billing", "promotional", "revenuecat"}
# These end a plan at once; any other expiry only counts if it matches the period we have on record.
ENDS_NOW = {"CUSTOMER_SUPPORT", "DEVELOPER_INITIATED"}
SLACK = timedelta(hours=1)


def _at(ms: int | None) -> datetime | None:
    return datetime.fromtimestamp(ms / 1000, UTC) if ms else None


def _aware(value: datetime | None) -> datetime | None:
    return value.replace(tzinfo=UTC) if value and value.tzinfo is None else value


def _known_users(session, ids: list) -> list[User]:
    found = []
    for raw in ids or []:
        try:
            user = session.get(User, UUID(str(raw)))
        except ValueError:
            continue
        if user is not None:
            found.append(user)
    return found


def _transfer(session, event: dict) -> dict:
    """A restore on another account: the store subscription moves, so the plan moves with it."""
    givers = _known_users(session, event.get("transferred_from"))
    takers = _known_users(session, event.get("transferred_to"))
    rank = {"free": 0, "keeper": 1, "premium": 2}
    moved = False
    for giver in givers:
        plan = plans.effective_plan(giver)
        if plan == "free" or giver.plan_source not in STORES or giver in takers:
            continue
        until, source = giver.plan_until, giver.plan_source
        for taker in takers:
            if rank[plan] > rank[plans.effective_plan(taker)]:
                plans.set_plan(taker, plan, until, source)
        # Only take it away when it had somewhere to go.
        if takers:
            plans.set_plan(giver, "free", None, None)
            moved = True
    session.commit()
    return {"ok": True, "handled": "transfer"} if moved else {"ok": True, "ignored": "nothing to transfer"}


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
    if kind == "TRANSFER":
        return _transfer(session, event)
    try:
        user = session.get(User, UUID(str(event.get("app_user_id") or event.get("original_app_user_id") or "")))
    except ValueError:
        return {"ok": True, "ignored": "app_user_id is not a Travel OS user"}
    if user is None:
        return {"ok": True, "ignored": "no such user"}
    # A plan change names the old product in `product_id` and the one they moved to in `new_product_id`.
    product = product_kind((event.get("new_product_id") if kind == "PRODUCT_CHANGE" else event.get("product_id")) or "")
    if product is None:
        return {"ok": True, "ignored": "unknown product"}
    until = _at(event.get("expiration_at_ms"))
    bought = _at(event.get("purchased_at_ms"))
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
        # Count the days from the purchase, so a webhook sent again does not add time.
        ends = (bought or datetime.now(UTC)) + timedelta(days=plans.pass_defaults(value)[1])
        plans.grant_trip_pass(session, space_id, value, user.id, ends, source, keep_better=True)
        session.commit()
        return {"ok": True, "handled": "trip_pass", "tier": value}
    if kind in GRANT_EVENTS:
        running = plans.effective_plan(user)
        current_until = _aware(user.plan_until)
        # A late or repeated event for a period that is already over changes nothing.
        stale = until is not None and until <= datetime.now(UTC) and running != "free"
        # Never move someone down while a higher plan of theirs is still running. A downgrade renews
        # right as the Premium period ends, so that one does count.
        lower = running == "premium" and value == "keeper"
        takes_over = bool(bought and current_until and bought >= current_until - SLACK) and kind != "PRODUCT_CHANGE"
        # The same plan, but an older period than the one on record (events can arrive out of order).
        older = running == value and until is not None and (current_until is None or until < current_until - SLACK)
        if not stale and not older and (not lower or takes_over):
            plans.set_plan(user, value, until, source)
        session.commit()
        return {"ok": True, "handled": "plan", "plan": user.plan}
    if kind == "EXPIRATION":
        on_record = _aware(user.plan_until)
        renewed = on_record is not None and until is not None and on_record > until + SLACK
        if user.plan == value and (not renewed or event.get("expiration_reason") in ENDS_NOW):
            plans.set_plan(user, "free", None, None)
            session.commit()
        return {"ok": True, "handled": "expired", "plan": user.plan}
    return {"ok": True, "ignored": kind}


@router.get("/admin/costs")
def costs(session: DbSession, authorization: str | None = Header(default=None)) -> dict:
    """This month's model spend, active AI users, cost per active user and stored photo bytes."""
    _require_secret(authorization)
    return plans.cost_overview(session)
