"""Model gateway (PRD v4 A8).

Every model call goes through `complete`. It applies, in order: the global kill switch,
the global daily and monthly spend ceilings (all users together), the daily and monthly request caps and the monthly spend cap (per user), then calls
the vendor (with an optional fallback model), logs the call to `ai_usages` with tokens
and cost, and returns the text. Callers keep a rules-based answer for when the gateway
is off. The model is chosen by plan (`route_for`): free people use the open-model route when it
is configured (and only that route), everyone else uses the main vendor. Any vendor with an
OpenAI-style /chat/completions API works by setting its base URL, key, models and prices.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.models.entities import AiUsage, UserPreference
from app.services import plans

# US dollars per million tokens (input, output).
PRICES = {
    "gpt-4o-mini": (0.15, 0.60),
    "gpt-4o": (2.50, 10.00),
    "gpt-4.1-mini": (0.40, 1.60),
    "gpt-4.1": (2.00, 8.00),
}
DEFAULT_PRICE = (2.50, 10.00)  # unknown models are costed high, so the cap errs on the safe side


@dataclass
class Completion:
    text: str
    model: str
    prompt_tokens: int
    completion_tokens: int
    cost_micro_usd: int


@dataclass(frozen=True)
class Route:
    """Which vendor, key, models and prices serve one plan."""
    base_url: str
    api_key: str
    models: tuple[str, ...]
    price_in: float | None
    price_out: float | None
    # Per-model overrides: model -> (input, output) $/M. Lets a fallback model carry its own price.
    model_prices: tuple[tuple[str, float, float], ...] = ()


def enabled() -> bool:
    s = get_settings()
    return bool(s.openai_api_key or (s.free_ai_api_key and s.free_ai_model)) and not s.ai_kill_switch


def route_for(plan: str) -> Route | None:
    """The route for a plan, or None when that plan has no model configured.

    Free people use the open-model route when it is set up, and only that one: they are never
    moved onto the paid vendor when it fails. Everyone else (and free people while no open route
    is set up) uses the main vendor.
    """
    s = get_settings()
    if plan == "free" and s.free_ai_api_key and s.free_ai_model:
        models = tuple(m for m in (s.free_ai_model, s.free_ai_fallback_model) if m)
        fb_prices: tuple[tuple[str, float, float], ...] = ()
        if (s.free_ai_fallback_model and s.free_ai_fallback_price_input_per_m is not None
                and s.free_ai_fallback_price_output_per_m is not None):
            fb_prices = ((s.free_ai_fallback_model, s.free_ai_fallback_price_input_per_m, s.free_ai_fallback_price_output_per_m),)
        return Route(s.free_ai_base_url, s.free_ai_api_key, models, s.free_ai_price_input_per_m, s.free_ai_price_output_per_m, fb_prices)
    if not s.openai_api_key:
        return None
    models = tuple(m for m in (s.openai_model, s.ai_fallback_model) if m)
    return Route(s.openai_base_url, s.openai_api_key, models, s.ai_price_input_per_m, s.ai_price_output_per_m)


def cost_micro_usd(model: str, prompt_tokens: int, completion_tokens: int, route: Route | None = None) -> int:
    s = get_settings()
    base = PRICES.get(model, DEFAULT_PRICE)
    over_in = route.price_in if route else s.ai_price_input_per_m
    over_out = route.price_out if route else s.ai_price_output_per_m
    for name, p_in, p_out in (route.model_prices if route else ()):
        if name == model:
            over_in, over_out = p_in, p_out
    price_in = over_in if over_in is not None else base[0]
    price_out = over_out if over_out is not None else base[1]
    return round(prompt_tokens * price_in + completion_tokens * price_out)  # $/M tokens equals micro-$ per token


def _window_start(monthly: bool) -> datetime:
    now = datetime.now(UTC)
    day = now.replace(hour=0, minute=0, second=0, microsecond=0)
    return day.replace(day=1) if monthly else day


def usage_summary(session: Session, user_id: uuid.UUID) -> dict:
    lim = plans.limits(session, user_id)

    def agg(start):
        row = session.execute(
            select(func.count(), func.coalesce(func.sum(AiUsage.cost_micro_usd), 0)).where(
                AiUsage.user_id == user_id, AiUsage.status == "ok", AiUsage.created_at >= start
            )
        ).one()
        return int(row[0]), int(row[1])

    day_n, _ = agg(_window_start(False))
    month_n, month_cost = agg(_window_start(True))
    return {
        "enabled": enabled(),
        "plan": lim.plan, "today_requests": day_n, "daily_limit": lim.ai_daily_requests,
        "month_requests": month_n, "monthly_limit": lim.ai_monthly_requests,
        "month_spend_usd": round(month_cost / 1_000_000, 4), "monthly_spend_cap_usd": lim.ai_monthly_spend_usd,
    }


def global_spend_usd(session: Session, monthly: bool) -> float:
    """Model spend across every user since the start of today (or this month), in US dollars."""
    total = session.scalar(
        select(func.coalesce(func.sum(AiUsage.cost_micro_usd), 0)).where(
            AiUsage.status == "ok", AiUsage.created_at >= _window_start(monthly)
        )
    )
    return int(total or 0) / 1_000_000


def check_global_ceiling(session: Session) -> None:
    s = get_settings()
    if s.ai_global_daily_spend_cap_usd > 0 and global_spend_usd(session, False) >= s.ai_global_daily_spend_cap_usd:
        raise AppError(429, "AI is resting for today. Saved travel data is still available in the app.", "ai_ceiling")
    if s.ai_global_monthly_spend_cap_usd > 0 and global_spend_usd(session, True) >= s.ai_global_monthly_spend_cap_usd:
        raise AppError(429, "AI is resting for this month. Saved travel data is still available in the app.", "ai_ceiling")


def check_quota(session: Session, user_id: uuid.UUID) -> None:
    pref = session.get(UserPreference, user_id)
    if pref is not None and pref.ai_enabled is False:
        raise AppError(403, "AI features are turned off. Turn them on in Privacy and data.")
    check_global_ceiling(session)
    u = usage_summary(session, user_id)
    if u["today_requests"] >= u["daily_limit"]:
        raise AppError(429, "Daily AI limit reached. Saved travel data is still available in the app.")
    if u["month_requests"] >= u["monthly_limit"]:
        raise AppError(429, "Monthly AI limit reached. Saved travel data is still available in the app.")
    if u["month_spend_usd"] >= u["monthly_spend_cap_usd"]:
        raise AppError(429, "Monthly AI budget reached. Saved travel data is still available in the app.")


def _call(route: Route, model: str, messages: list[dict], temperature: float, timeout: int) -> tuple[str, dict]:
    response = httpx.post(
        f"{route.base_url.rstrip('/')}/chat/completions",
        headers={"Authorization": f"Bearer {route.api_key}"},
        json={"model": model, "temperature": temperature, "messages": messages},
        timeout=timeout,
    )
    response.raise_for_status()
    body = response.json()
    return body["choices"][0]["message"]["content"].strip(), body.get("usage") or {}


def complete(
    session: Session, user_id: uuid.UUID, task: str, messages: list[dict],
    temperature: float = 0, timeout: int = 30,
) -> Completion | None:
    """Run one model call. Returns None when the gateway is off or every model failed.

    Raises AppError 429 when a quota or the spend cap is reached.
    """
    if not enabled():
        return None
    check_quota(session, user_id)
    route = route_for(plans.limits(session, user_id).plan)
    if route is None:
        return None
    for model in route.models:
        try:
            text, usage = _call(route, model, messages, temperature, timeout)
        except (httpx.HTTPError, KeyError, IndexError, ValueError):
            session.add(AiUsage(user_id=user_id, model=model, task=task, status="error"))
            session.flush()
            continue
        p, c = int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))
        cost = cost_micro_usd(model, p, c, route)
        session.add(AiUsage(user_id=user_id, model=model, task=task, prompt_tokens=p, completion_tokens=c, cost_micro_usd=cost))
        session.flush()
        return Completion(text, model, p, c, cost)
    return None
