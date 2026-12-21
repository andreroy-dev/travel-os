"""The Anthropic (Claude Haiku) route: tried first when configured, cached system prompt, safe fallback."""
import os
import tempfile
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import httpx  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import AiUsage, User  # noqa: E402
from app.services import gateway  # noqa: E402


@pytest.fixture
def db():
    from sqlalchemy.orm import Session

    from app.core.database import get_engine
    with TestClient(create_app()):
        with Session(get_engine(), expire_on_commit=False) as s:
            yield s


def _user(session, plan="free"):
    import uuid
    u = User(email=f"a-{uuid.uuid4().hex[:8]}@example.com", display_name="A", plan=plan)
    session.add(u)
    session.flush()
    return u


_BASE = dict(anthropic_api_key="ant-key", anthropic_model="claude-haiku-5-5", anthropic_price_input_per_m=0.10,
             anthropic_price_output_per_m=0.50, anthropic_max_tokens=1500, anthropic_effort="low",
             openai_api_key="oa-key", openai_base_url="https://api.openai.com/v1", openai_model="gpt-4o-mini",
             ai_fallback_model=None, free_ai_api_key="open-key", free_ai_base_url="https://open.example/v1",
             free_ai_model="open-70b", free_ai_fallback_model=None, free_ai_price_input_per_m=0.10,
             free_ai_price_output_per_m=0.30, ai_kill_switch=False, ai_monthly_spend_cap_usd=5.0,
             ai_daily_request_limit=99, ai_monthly_request_limit=99)


def _settings(monkeypatch, **kw):
    s = get_settings()
    for k, v in {**_BASE, **kw}.items():
        monkeypatch.setattr(s, k, v, raising=False)


class _FakeMessages:
    def __init__(self, behaviour):
        self.behaviour = behaviour
        self.calls: list[dict] = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        b = self.behaviour
        if b == "error":
            raise anthropic_error()
        stop = "refusal" if b == "refusal" else "end_turn"
        content = [SimpleNamespace(type="thinking", thinking="..."), SimpleNamespace(type="text", text=" hello ")]
        if b == "empty":
            content = [SimpleNamespace(type="thinking", thinking="...")]
        usage = SimpleNamespace(input_tokens=100, cache_read_input_tokens=1000, cache_creation_input_tokens=2000,
                                output_tokens=400)
        return SimpleNamespace(stop_reason=stop, content=content, usage=usage)


def anthropic_error():
    import anthropic
    return anthropic.APIConnectionError(request=httpx.Request("POST", "https://api.anthropic.com/v1/messages"))


def _fake_anthropic(monkeypatch, behaviour="ok"):
    fake = _FakeMessages(behaviour)
    monkeypatch.setattr(gateway, "_anthropic_client", lambda key: SimpleNamespace(messages=fake))
    return fake


def _fake_openai(monkeypatch):
    calls = []

    def post(url, headers, json, timeout):
        calls.append((url, json["model"]))
        return httpx.Response(200, request=httpx.Request("POST", url), json={
            "choices": [{"message": {"content": "fallback"}}], "usage": {"prompt_tokens": 10, "completion_tokens": 5}})

    monkeypatch.setattr(gateway.httpx, "post", post)
    return calls


_MSGS = [{"role": "system", "content": "You are a travel helper."}, {"role": "system", "content": "Guide: ..."},
         {"role": "user", "content": "Hi"}, {"role": "user", "content": "Plan Porto"},
         {"role": "assistant", "content": "Sure"}]


def test_anthropic_is_preferred_and_costs_include_cache(db, monkeypatch):
    _settings(monkeypatch)
    fake, oa = _fake_anthropic(monkeypatch), _fake_openai(monkeypatch)
    u = _user(db)
    out = gateway.complete(db, u.id, "companion", _MSGS, temperature=0.7)
    assert out.text == "hello" and out.model == "claude-haiku-5-5" and not oa
    # 100*0.10 + 1000*0.10*0.1 + 2000*0.10*1.25 + 400*0.50 = 10 + 10 + 250 + 200
    assert out.cost_micro_usd == 470
    assert out.prompt_tokens == 3100 and out.completion_tokens == 400
    call = fake.calls[0]
    assert "temperature" not in call
    assert call["output_config"] == {"effort": "low"} and call["max_tokens"] == 1500
    assert call["system"] == [{"type": "text", "text": "You are a travel helper.\n\nGuide: ...",
                               "cache_control": {"type": "ephemeral"}}]
    assert call["messages"] == [{"role": "user", "content": "Hi\n\nPlan Porto"}]  # merged, trailing assistant dropped
    row = db.query(AiUsage).filter_by(status="ok", user_id=u.id).one()
    assert (row.model, row.cost_micro_usd) == ("claude-haiku-5-5", 470)


@pytest.mark.parametrize("behaviour", ["refusal", "error", "empty"])
def test_failure_falls_back_to_open_route_for_free(db, monkeypatch, behaviour):
    _settings(monkeypatch)
    _fake_anthropic(monkeypatch, behaviour)
    oa = _fake_openai(monkeypatch)
    u = _user(db)
    out = gateway.complete(db, u.id, "companion", _MSGS)
    assert out.text == "fallback" and oa == [("https://open.example/v1/chat/completions", "open-70b")]
    assert db.query(AiUsage).filter_by(status="error", model="claude-haiku-5-5", user_id=u.id).count() == 1


def test_premium_falls_back_to_openai(db, monkeypatch):
    _settings(monkeypatch)
    _fake_anthropic(monkeypatch, "error")
    oa = _fake_openai(monkeypatch)
    out = gateway.complete(db, _user(db, "premium").id, "companion", _MSGS)
    assert out.model == "gpt-4o-mini" and oa[0][0] == "https://api.openai.com/v1/chat/completions"


def test_free_never_reaches_openai_even_without_open_route(db, monkeypatch):
    _settings(monkeypatch, free_ai_api_key=None)
    _fake_anthropic(monkeypatch, "error")
    oa = _fake_openai(monkeypatch)
    assert gateway.complete(db, _user(db).id, "companion", _MSGS) is None
    assert not oa
    assert [r.kind for r in gateway.routes_for("free")] == ["anthropic"]
    assert [r.kind for r in gateway.routes_for("premium")] == ["anthropic", "openai"]


def test_enabled_with_only_anthropic_key(monkeypatch):
    _settings(monkeypatch, openai_api_key=None, free_ai_api_key=None)
    assert gateway.enabled()
    _settings(monkeypatch, openai_api_key=None, free_ai_api_key=None, ai_kill_switch=True)
    assert not gateway.enabled()
