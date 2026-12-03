"""Model gateway (PRD v4 A8).

Every model call goes through `complete`. It applies, in order: the global kill switch,
the daily and monthly request caps and the monthly spend cap (all per user), then calls
the vendor (with an optional fallback model), logs the call to `ai_usages` with tokens
and cost, and returns the text. Callers keep a rules-based answer for when the gateway
is off. Only OpenAI is wired today; adding a vendor means adding a branch in `_call`.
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


def enabled() -> bool:
    s = get_settings()
    return bool(s.openai_api_key) and not s.ai_kill_switch


def cost_micro_usd(model: str, prompt_tokens: int, completion_tokens: int) -> int:
    s = get_settings()
    base = PRICES.get(model, DEFAULT_PRICE)
    price_in = s.ai_price_input_per_m if s.ai_price_input_per_m is not None else base[0]
    price_out = s.ai_price_output_per_m if s.ai_price_output_per_m is not None else base[1]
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


def check_quota(session: Session, user_id: uuid.UUID) -> None:
    pref = session.get(UserPreference, user_id)
    if pref is not None and pref.ai_enabled is False:
        raise AppError(403, "AI features are turned off. Turn them on in Privacy and data.")
    u = usage_summary(session, user_id)
    if u["today_requests"] >= u["daily_limit"]:
        raise AppError(429, "Daily AI limit reached. Saved travel data is still available in the app.")
    if u["month_requests"] >= u["monthly_limit"]:
        raise AppError(429, "Monthly AI limit reached. Saved travel data is still available in the app.")
    if u["month_spend_usd"] >= u["monthly_spend_cap_usd"]:
        raise AppError(429, "Monthly AI budget reached. Saved travel data is still available in the app.")


def _call(model: str, messages: list[dict], temperature: float, timeout: int) -> tuple[str, dict]:
    s = get_settings()
    response = httpx.post(
        "https://api.openai.com/v1/chat/completions",
        headers={"Authorization": f"Bearer {s.openai_api_key}"},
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
    s = get_settings()
    for model in [m for m in (s.openai_model, s.ai_fallback_model) if m]:
        try:
            text, usage = _call(model, messages, temperature, timeout)
        except (httpx.HTTPError, KeyError, IndexError, ValueError):
            session.add(AiUsage(user_id=user_id, model=model, task=task, status="error"))
            session.flush()
            continue
        p, c = int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))
        cost = cost_micro_usd(model, p, c)
        session.add(AiUsage(user_id=user_id, model=model, task=task, prompt_tokens=p, completion_tokens=c, cost_micro_usd=cost))
        session.flush()
        return Completion(text, model, p, c, cost)
    return None
