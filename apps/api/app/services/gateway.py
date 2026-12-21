"""Model gateway (PRD v4 A8).

Every model call goes through `complete`. It applies, in order: the global kill switch,
the global daily and monthly spend ceilings (all users together), the daily and monthly request caps and the monthly spend cap (per user), then calls
the vendor (with an optional fallback model), logs the call to `ai_usages` with tokens
and cost, and returns the text. Callers keep a rules-based answer for when the gateway
is off. The model is chosen by plan (`route_for`): free people use the open-model route when it
is configured (and only that route), everyone else uses the main vendor. Any vendor with an
OpenAI-style /chat/completions API works by setting its base URL, key, models and prices.

When `anthropic_api_key` is set, Claude (Haiku 5.5 by default) is tried first for every plan, with
the system prompt cached, and the routes above become the fallback (`routes_for`). Free people
still never reach the paid OpenAI route.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

import anthropic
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
    kind: str = "openai"  # "openai" (any /chat/completions vendor) or "anthropic"


def enabled() -> bool:
    s = get_settings()
    return bool(s.anthropic_api_key or s.openai_api_key or (s.free_ai_api_key and s.free_ai_model)) and not s.ai_kill_switch


def anthropic_route() -> Route | None:
    s = get_settings()
    if not s.anthropic_api_key:
        return None
    return Route("", s.anthropic_api_key, (s.anthropic_model,), s.anthropic_price_input_per_m,
                 s.anthropic_price_output_per_m, kind="anthropic")


def routes_for(plan: str) -> list[Route]:
    """Routes to try in order for a plan: Anthropic first when configured, then `route_for(plan)`.

    With Anthropic configured, free people fall back only to the open-model route, never to the
    paid OpenAI one. Without it, `route_for` alone decides, as before.
    """
    s = get_settings()
    first = anthropic_route()
    rest = route_for(plan)
    if first is None:
        return [rest] if rest else []
    free_open_route = bool(s.free_ai_api_key and s.free_ai_model)
    if rest is None or (plan == "free" and not free_open_route):
        return [first]  # route_for would hand a free person the paid vendor here
    return [first, rest]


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


def cost_micro_usd(model: str, prompt_tokens: int, completion_tokens: int, route: Route | None = None,
                   cache_read_tokens: int = 0, cache_write_tokens: int = 0) -> int:
    """Cost in micro-dollars. `prompt_tokens` is uncached input; cache reads cost 0.1x input and
    5-minute cache writes 1.25x input (Anthropic's pricing)."""
    s = get_settings()
    base = PRICES.get(model, DEFAULT_PRICE)
    over_in = route.price_in if route else s.ai_price_input_per_m
    over_out = route.price_out if route else s.ai_price_output_per_m
    for name, p_in, p_out in (route.model_prices if route else ()):
        if name == model:
            over_in, over_out = p_in, p_out
    price_in = over_in if over_in is not None else base[0]
    price_out = over_out if over_out is not None else base[1]
    return round(prompt_tokens * price_in + cache_read_tokens * price_in * 0.1
                 + cache_write_tokens * price_in * 1.25 + completion_tokens * price_out)  # $/M tokens equals micro-$ per token


def _window_start(monthly: bool) -> datetime:
    now = datetime.now(UTC)
    day = now.replace(hour=0, minute=0, second=0, microsecond=0)
    return day.replace(day=1) if monthly else day


# Calls that build something every user shares (a city guide) are logged under the person whose
# request triggered them but do not count against that person's own requests or spend.
SHARED_TASKS = ("city_guide",)
DRAFT_TASK = "planner_draft"


def drafts_used(session: Session, user_id: uuid.UUID) -> int:
    """Itinerary drafts this month that the model actually answered."""
    return int(session.scalar(
        select(func.count()).select_from(AiUsage).where(
            AiUsage.user_id == user_id, AiUsage.status == "ok", AiUsage.task == DRAFT_TASK,
            AiUsage.created_at >= _window_start(True),
        )
    ) or 0)


def check_draft_quota(session: Session, user_id: uuid.UUID) -> None:
    """429 once a plan's monthly itinerary drafts are used up. Only matters while the model is on."""
    cap = plans.limits(session, user_id).ai_monthly_drafts
    if cap is not None and enabled() and drafts_used(session, user_id) >= cap:
        raise AppError(429, f"You've used this month's {cap} free itinerary drafts.", "draft_limit")


def usage_summary(session: Session, user_id: uuid.UUID) -> dict:
    lim = plans.limits(session, user_id)

    def agg(start):
        row = session.execute(
            select(func.count(), func.coalesce(func.sum(AiUsage.cost_micro_usd), 0)).where(
                AiUsage.user_id == user_id, AiUsage.status == "ok", AiUsage.created_at >= start,
                AiUsage.task.not_in(SHARED_TASKS),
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
        "drafts_used": drafts_used(session, user_id), "drafts_limit": lim.ai_monthly_drafts,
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
        raise AppError(429, "Daily AI limit reached. Saved travel data is still available in the app.", "ai_daily")
    if u["month_requests"] >= u["monthly_limit"]:
        raise AppError(429, "Monthly AI limit reached. Saved travel data is still available in the app.", "ai_monthly")
    if u["month_spend_usd"] >= u["monthly_spend_cap_usd"]:
        raise AppError(429, "Monthly AI budget reached. Saved travel data is still available in the app.", "ai_monthly")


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


_clients: dict[str, anthropic.Anthropic] = {}


def _anthropic_client(api_key: str) -> anthropic.Anthropic:
    if api_key not in _clients:
        _clients[api_key] = anthropic.Anthropic(api_key=api_key, max_retries=1)
    return _clients[api_key]


def to_anthropic(messages: list[dict]) -> tuple[list[dict], list[dict]]:
    """OpenAI-style messages -> (system blocks, messages) for the Anthropic API.

    Every system message is joined into one text block marked for caching. User and assistant turns
    are kept, consecutive turns with the same role are merged, and a trailing assistant turn is dropped
    (Haiku 5.5 rejects assistant prefill). Callers put stable text first in the system prompt so it
    caches; anything per-turn belongs in a user message.
    """
    system_text = "\n\n".join(str(m.get("content") or "") for m in messages if m.get("role") == "system").strip()
    system = [{"type": "text", "text": system_text, "cache_control": {"type": "ephemeral"}}] if system_text else []
    turns: list[dict] = []
    for m in messages:
        role = m.get("role")
        if role not in ("user", "assistant"):
            continue
        text = str(m.get("content") or "")
        if turns and turns[-1]["role"] == role:
            turns[-1]["content"] += "\n\n" + text
        else:
            turns.append({"role": role, "content": text})
    while turns and turns[-1]["role"] == "assistant":
        turns.pop()
    while turns and turns[0]["role"] == "assistant":
        turns.pop(0)  # the API wants the first turn to be the user's
    return system, turns


def _call_anthropic(route: Route, model: str, messages: list[dict], timeout: int,
                    max_tokens: int | None = None) -> tuple[str, dict]:
    s = get_settings()
    system, turns = to_anthropic(messages)
    if not turns:
        raise ValueError("no user message")
    kwargs: dict = {"model": model, "max_tokens": max_tokens or s.anthropic_max_tokens, "messages": turns,
                    "output_config": {"effort": s.anthropic_effort}, "timeout": timeout}
    if system:
        kwargs["system"] = system
    resp = _anthropic_client(route.api_key).messages.create(**kwargs)
    if resp.stop_reason == "refusal":
        raise ValueError("refusal")
    text = "".join(b.text for b in resp.content if getattr(b, "type", None) == "text").strip()
    if not text:
        raise ValueError("empty reply")
    u = resp.usage
    return text, {
        "input": int(getattr(u, "input_tokens", 0) or 0),
        "cache_read": int(getattr(u, "cache_read_input_tokens", 0) or 0),
        "cache_write": int(getattr(u, "cache_creation_input_tokens", 0) or 0),
        "output": int(getattr(u, "output_tokens", 0) or 0),
    }


def complete(
    session: Session, user_id: uuid.UUID, task: str, messages: list[dict],
    temperature: float = 0, timeout: int = 30, max_tokens: int | None = None,
) -> Completion | None:
    """Run one model call. Returns None when the gateway is off or every model failed.

    Raises AppError 429 when a quota or the spend cap is reached.
    """
    if not enabled():
        return None
    check_quota(session, user_id)
    for route in routes_for(plans.limits(session, user_id).plan):
        for model in route.models:
            try:
                if route.kind == "anthropic":
                    text, usage = _call_anthropic(route, model, messages, timeout, max_tokens)
                else:
                    text, usage = _call(route, model, messages, temperature, timeout)
            except (anthropic.APIError, httpx.HTTPError, KeyError, IndexError, ValueError, AttributeError):
                session.add(AiUsage(user_id=user_id, model=model, task=task, status="error"))
                session.flush()
                continue
            if route.kind == "anthropic":
                read, write, c = usage["cache_read"], usage["cache_write"], usage["output"]
                p = usage["input"] + read + write  # logged as total input
                cost = cost_micro_usd(model, usage["input"], c, route, read, write)
            else:
                p, c = int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))
                cost = cost_micro_usd(model, p, c, route)
            session.add(AiUsage(user_id=user_id, model=model, task=task, prompt_tokens=p, completion_tokens=c, cost_micro_usd=cost))
            session.flush()
            return Completion(text, model, p, c, cost)
    return None
