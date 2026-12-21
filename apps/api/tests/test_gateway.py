import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import httpx  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.core.config import get_settings
from app.core.errors import AppError
from app.models.entities import AiUsage, User
from app.services import gateway


def _user(session):
    import uuid
    u = User(email=f"g-{uuid.uuid4().hex[:8]}@example.com", display_name="G")
    session.add(u)
    session.flush()
    return u


@pytest.fixture
def db():
    from sqlalchemy.orm import Session

    from app.core.database import get_engine
    with TestClient(create_app()):  # creates the tables
        with Session(get_engine(), expire_on_commit=False) as s:
            yield s


def _fake(monkeypatch, usage=None, fail_models=()):
    calls = []

    def post(url, headers, json, timeout):
        calls.append(json["model"])
        if json["model"] in fail_models:
            raise httpx.ConnectError("down")
        return httpx.Response(200, request=httpx.Request("POST", url), json={
            "choices": [{"message": {"content": " hi "}}],
            "usage": usage or {"prompt_tokens": 1000, "completion_tokens": 500}})

    monkeypatch.setattr(gateway.httpx, "post", post)
    return calls


def _settings(monkeypatch, **kw):
    s = get_settings()
    for k, v in {"openai_api_key": "k", "anthropic_api_key": None, "ai_kill_switch": False, **kw}.items():
        monkeypatch.setattr(s, k, v, raising=False)


def test_off_without_key_or_with_kill_switch(db, monkeypatch):
    calls = _fake(monkeypatch)
    u = _user(db)
    _settings(monkeypatch, openai_api_key=None)
    assert gateway.complete(db, u.id, "t", []) is None
    _settings(monkeypatch, ai_kill_switch=True)
    assert gateway.complete(db, u.id, "t", []) is None and not calls


def test_logs_tokens_and_cost(db, monkeypatch):
    _fake(monkeypatch)
    _settings(monkeypatch, openai_model="gpt-4o-mini", ai_price_input_per_m=None, ai_price_output_per_m=None)
    u = _user(db)
    out = gateway.complete(db, u.id, "planner", [])
    assert out.text == "hi" and out.cost_micro_usd == 450  # 1000*0.15 + 500*0.60
    row = db.query(AiUsage).filter_by(user_id=u.id).one()
    assert (row.task, row.status, row.cost_micro_usd) == ("planner", "ok", 450)


def test_daily_monthly_and_spend_caps(db, monkeypatch):
    _fake(monkeypatch)
    u = _user(db)
    _settings(monkeypatch, ai_daily_request_limit=1, ai_monthly_request_limit=600, ai_monthly_spend_cap_usd=5.0)
    assert gateway.complete(db, u.id, "t", [])
    with pytest.raises(AppError, match="Daily"):
        gateway.complete(db, u.id, "t", [])
    _settings(monkeypatch, ai_daily_request_limit=99, ai_monthly_request_limit=1)
    with pytest.raises(AppError, match="Monthly AI limit"):
        gateway.complete(db, u.id, "t", [])
    _settings(monkeypatch, ai_monthly_request_limit=600, ai_monthly_spend_cap_usd=0.0004)
    with pytest.raises(AppError, match="budget"):
        gateway.complete(db, u.id, "t", [])


def test_fallback_model_and_errors_not_counted(db, monkeypatch):
    calls = _fake(monkeypatch, fail_models=("primary",))
    u = _user(db)
    _settings(monkeypatch, openai_model="primary", ai_fallback_model="gpt-4o-mini", ai_daily_request_limit=1)
    out = gateway.complete(db, u.id, "t", [])
    assert out.model == "gpt-4o-mini" and calls == ["primary", "gpt-4o-mini"]
    assert gateway.usage_summary(db, u.id)["today_requests"] == 1  # the failed attempt is logged but not counted
    assert db.query(AiUsage).filter_by(status="error").count() == 1


def test_all_models_failing_returns_none(db, monkeypatch):
    _fake(monkeypatch, fail_models=("gpt-4o-mini",))
    _settings(monkeypatch, openai_model="gpt-4o-mini", ai_fallback_model=None)
    assert gateway.complete(db, _user(db).id, "t", []) is None


def test_usage_endpoint_and_companion_falls_back(monkeypatch):
    _settings(monkeypatch, ai_kill_switch=True)
    with TestClient(create_app()) as client:
        tok = client.post("/api/v1/auth/dev-login", json={"email": "gw@travelos.test", "display_name": "gw"}).json()["access_token"]
        h = {"Authorization": f"Bearer {tok}"}
        r = client.get("/api/v1/ai/usage", headers=h)
        assert r.status_code == 200 and r.json()["enabled"] is False
        chat = client.post("/api/v1/ai/chat", json={"message": "What is my next flight?"}, headers=h)
        assert chat.status_code == 200 and chat.json()["used_model"] is False


def _fake_urls(monkeypatch, fail_models=()):
    calls = []

    def post(url, headers, json, timeout):
        calls.append((url, headers["Authorization"], json["model"]))
        if json["model"] in fail_models:
            raise httpx.ConnectError("down")
        return httpx.Response(200, request=httpx.Request("POST", url), json={
            "choices": [{"message": {"content": "ok"}}],
            "usage": {"prompt_tokens": 2000, "completion_tokens": 500}})

    monkeypatch.setattr(gateway.httpx, "post", post)
    return calls


_OPEN = dict(free_ai_api_key="open-key", free_ai_base_url="https://open.example/v1", free_ai_model="open-70b",
             free_ai_fallback_model=None, free_ai_price_input_per_m=0.10, free_ai_price_output_per_m=0.30,
             openai_base_url="https://api.openai.com/v1", openai_model="gpt-4o-mini", ai_fallback_model=None)


def test_free_users_use_the_open_model_route_and_its_prices(db, monkeypatch):
    calls = _fake_urls(monkeypatch)
    _settings(monkeypatch, **_OPEN)
    out = gateway.complete(db, _user(db).id, "companion", [])
    assert calls == [("https://open.example/v1/chat/completions", "Bearer open-key", "open-70b")]
    assert out.cost_micro_usd == 350  # 2000*0.10 + 500*0.30, not the high default for unknown models


def test_premium_users_stay_on_the_main_vendor(db, monkeypatch):
    calls = _fake_urls(monkeypatch)
    _settings(monkeypatch, **_OPEN)
    u = _user(db)
    u.plan = "premium"
    db.flush()
    gateway.complete(db, u.id, "companion", [])
    assert calls == [("https://api.openai.com/v1/chat/completions", "Bearer k", "gpt-4o-mini")]


def test_free_never_falls_back_to_the_paid_vendor(db, monkeypatch):
    calls = _fake_urls(monkeypatch, fail_models=("open-70b",))
    _settings(monkeypatch, **_OPEN)
    assert gateway.complete(db, _user(db).id, "companion", []) is None
    assert [c[2] for c in calls] == ["open-70b"]  # no gpt-4o-mini call


def test_free_uses_the_main_vendor_until_an_open_route_is_set(db, monkeypatch):
    calls = _fake_urls(monkeypatch)
    _settings(monkeypatch, **{**_OPEN, "free_ai_api_key": None})
    gateway.complete(db, _user(db).id, "companion", [])
    assert calls[0][2] == "gpt-4o-mini"


def test_free_fallback_model_is_costed_at_its_own_price(db, monkeypatch):
    calls = _fake_urls(monkeypatch, fail_models=("open-70b",))
    _settings(monkeypatch, **{**_OPEN, "free_ai_fallback_model": "open-120b",
                              "free_ai_fallback_price_input_per_m": 0.33, "free_ai_fallback_price_output_per_m": 0.71})
    out = gateway.complete(db, _user(db).id, "companion", [])
    assert [c[2] for c in calls] == ["open-70b", "open-120b"]
    assert out.cost_micro_usd == 1015  # 2000*0.33 + 500*0.71, not the main model price


def test_free_fallback_without_its_own_price_uses_the_main_price(db, monkeypatch):
    _fake_urls(monkeypatch, fail_models=("open-70b",))
    _settings(monkeypatch, **{**_OPEN, "free_ai_fallback_model": "open-120b",
                              "free_ai_fallback_price_input_per_m": None, "free_ai_fallback_price_output_per_m": None})
    assert gateway.complete(db, _user(db).id, "companion", []).cost_micro_usd == 350


def test_free_defaults_keep_one_person_under_three_cents(monkeypatch):
    s = get_settings()
    assert s.ai_monthly_spend_cap_usd <= 0.015
    assert s.ai_monthly_spend_cap_usd + s.photo_quota_bytes / 1024**3 * 0.015 <= 0.03 + 1e-9


def test_companion_chat_in_a_trip_reaches_the_model(monkeypatch):
    # Regression: the trip id in the context is a UUID, which json.dumps rejected (500 on /ai/chat).
    _settings(monkeypatch, **_OPEN)
    calls = _fake_urls(monkeypatch)
    with TestClient(create_app()) as client:
        tok = client.post("/api/v1/auth/dev-login", json={"email": "gw-trip@travelos.test", "display_name": "gw"}).json()["access_token"]
        h = {"Authorization": f"Bearer {tok}"}
        space = client.post("/api/v1/travel-spaces", json={"title": "Lisbon"}, headers=h).json()["id"]
        chat = client.post("/api/v1/ai/chat", json={"message": "Any tips for the evening?", "travel_space_id": space}, headers=h)
        assert chat.status_code == 200 and chat.json()["used_model"] is True
        assert calls
