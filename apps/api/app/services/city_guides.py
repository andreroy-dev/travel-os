"""City guides: one short guide per city, written once by the model and reused by every user.

The planner and the assistant put the guide in their cached system prompt, so day themes and
answers name real neighbourhoods and sights instead of generic ones. A guide holds only public
knowledge about a place, never anything about a traveller. It is refreshed after REFRESH_DAYS;
if the refresh fails the old guide stays.
"""

import json
import re
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.places import CityGuide
from app.services import gateway

REFRESH_DAYS = 180
TASK = "city_guide"
MAX_TOKENS = 3000
LIST_KEYS = ("neighbourhoods", "must_sees", "food_areas", "day_trips", "transport_tips", "safety", "where_to_stay")
TEXT_KEYS = ("summary", "typical_costs")

SYSTEM = (
    "You write compact, factual city guides for a trip planner. Reply with one JSON object only, no prose, keys: "
    "summary (one sentence), neighbourhoods (list of up to 8 \"Name: what it is like\"), must_sees (up to 10 real, "
    "named sights), food_areas (up to 6 named streets, markets or areas and what to eat there), day_trips (up to 5 "
    "named places within about 2 hours), typical_costs (one sentence on budget, mid and comfort daily spend in the "
    "local currency), transport_tips (up to 5), safety (up to 4 practical points), where_to_stay (up to 5 named "
    "areas and who each suits). Use only places you are confident exist. Never include prices for specific "
    "businesses, opening hours or events. If you do not know the city, reply {\"unknown\": true}."
)


def city_key(city: str, country_code: str | None) -> str:
    name = re.sub(r"\s+", " ", (city or "").split(",")[0]).strip().lower()
    return f"{name}, {country_code.lower()}" if country_code else name


def _clean(raw: object) -> dict | None:
    """Keep only the known keys, as short strings; None when the reply is unusable."""
    if not isinstance(raw, dict) or raw.get("unknown"):
        return None
    out: dict = {}
    for k in TEXT_KEYS:
        v = raw.get(k)
        if isinstance(v, str) and v.strip():
            out[k] = v.strip()[:400]
    for k in LIST_KEYS:
        v = raw.get(k)
        if isinstance(v, list):
            items = [str(i).strip()[:200] for i in v if isinstance(i, (str, int, float)) and str(i).strip()]
            if items:
                out[k] = items[:10]
    return out if len(out.get("must_sees", [])) >= 2 or len(out.get("neighbourhoods", [])) >= 2 else None


def _parse(text: str) -> dict | None:
    try:
        return _clean(json.loads(text[text.index("{"): text.rindex("}") + 1]))
    except ValueError:
        return None


def get(session: Session, city: str, country_code: str | None) -> CityGuide | None:
    """The stored guide, or None. Never calls the model."""
    key = city_key(city, country_code)
    if not key:
        return None
    return session.scalar(select(CityGuide).where(CityGuide.city_key == key))


def _stale(guide: CityGuide) -> bool:
    at = guide.refreshed_at or guide.created_at
    if at is None:
        return False
    if at.tzinfo is None:
        at = at.replace(tzinfo=UTC)
    return at < datetime.now(UTC) - timedelta(days=REFRESH_DAYS)


def get_or_create(session: Session, user_id: uuid.UUID, city: str, country_code: str | None) -> CityGuide | None:
    """The city's guide, generating it the first time (or after REFRESH_DAYS). None when the model is
    off or the generation failed; callers carry on without a guide. The call is logged under
    `task="city_guide"`, which counts towards the global ceiling but not the person's own limits."""
    key = city_key(city, country_code)
    if not key:
        return None
    guide = get(session, city, country_code)
    if guide is not None and not _stale(guide):
        return guide
    if not gateway.enabled():
        return guide
    where = f"{city.split(',')[0].strip()}" + (f" ({country_code.upper()})" if country_code else "")
    messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": f"City: {where}"}]
    try:
        result = gateway.complete(session, user_id, TASK, messages, max_tokens=MAX_TOKENS, timeout=60)
    except AppError:  # a quota stop must not break the draft or the chat that asked for the guide
        return guide
    content = _parse(result.text) if result else None
    if content is None:
        return guide
    now = datetime.now(UTC)
    if guide is not None:
        guide.content, guide.model, guide.refreshed_at = content, result.model, now
        session.flush()
        return guide
    try:
        with session.begin_nested():
            guide = CityGuide(city_key=key, city=city.split(",")[0].strip()[:120],
                              country_code=country_code.upper() if country_code else None,
                              content=content, model=result.model, created_at=now, refreshed_at=now)
            session.add(guide)
    except IntegrityError:  # another request wrote it first
        return get(session, city, country_code)
    return guide


def as_prompt(guide: CityGuide | None) -> str:
    """The guide as stable text for a cached system block (sorted keys, no timestamps)."""
    if guide is None:
        return ""
    return f"City guide for {guide.city} (background knowledge, not the traveller's plan):\n" + json.dumps(
        guide.content, sort_keys=True, ensure_ascii=False)
