import os
import tempfile
import uuid

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import AiUsage  # noqa: E402

API = "/api/v1"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "P"}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def test_free_plan_by_default_with_limits(monkeypatch):
    with TestClient(create_app()) as client:
        h = _login(client, "plans-a@travelos.test")
        body = client.get(f"{API}/plan", headers=h).json()
        assert body["plan"] == "free" and body["limits"]["max_spaces"] == 5
        assert body["premium_limits"]["ai_daily_requests"] > body["limits"]["ai_daily_requests"]
        assert body["use"]["active_spaces"] == 0
        assert body["video_limits"]["free"] < body["video_limits"]["keeper"] < body["video_limits"]["premium"]
        assert body["trip_passes"] == []
        assert client.get(f"{API}/ai/usage", headers=h).json()["plan"] == "free"


def test_free_trip_cap_only_on_creation(monkeypatch):
    monkeypatch.setattr(get_settings(), "free_max_spaces", 1)
    with TestClient(create_app()) as client:
        h = _login(client, "plans-b@travelos.test")
        assert client.post(f"{API}/travel-spaces", json={"title": "One", "kind": "holiday"}, headers=h).status_code == 201
        assert client.post(f"{API}/travel-spaces", json={"title": "Two", "kind": "holiday"}, headers=h).status_code == 402
        assert client.post(f"{API}/travel-spaces", json={"title": "Two", "kind": "holiday"}, headers=h).json()["code"] == "trip_limit"
        assert client.get(f"{API}/travel-spaces", headers=h).status_code == 200


def test_webhook_off_without_secret_then_grants_and_ends_premium(monkeypatch):
    with TestClient(create_app()) as client:
        h = _login(client, "plans-c@travelos.test")
        monkeypatch.setattr(get_settings(), "plan_webhook_secret", None)
        assert client.post(f"{API}/plan/webhook", json={"email": "plans-c@travelos.test", "plan": "premium"}).status_code == 404
        monkeypatch.setattr(get_settings(), "plan_webhook_secret", "s3cret")
        bad = client.post(f"{API}/plan/webhook", json={"email": "plans-c@travelos.test", "plan": "premium"}, headers={"Authorization": "Bearer nope"})
        assert bad.status_code == 401
        ok = {"Authorization": "Bearer s3cret"}
        assert client.post(f"{API}/plan/webhook", json={"email": "plans-c@travelos.test", "plan": "premium", "source": "test"}, headers=ok).json()["plan"] == "premium"
        body = client.get(f"{API}/plan", headers=h).json()
        assert body["plan"] == "premium" and body["limits"]["max_spaces"] is None
        assert body["limits"]["photo_quota_bytes"] == get_settings().premium_photo_quota_bytes
        # an end date in the past lapses it on its own
        client.post(f"{API}/plan/webhook", json={"email": "plans-c@travelos.test", "plan": "premium", "until": "2020-01-01T00:00:00Z"}, headers=ok)
        assert client.get(f"{API}/plan", headers=h).json()["plan"] == "free"
        # other tests share this database and record their own spend, so check what one known cost adds
        before = client.get(f"{API}/admin/costs", headers=ok).json()["ai"]
        me = uuid.UUID(client.get(f"{API}/users/me", headers=h).json()["id"])
        with Session(get_engine()) as session:
            session.add(AiUsage(user_id=me, model="test", cost_micro_usd=2_000_000))
            session.commit()
        costs = client.get(f"{API}/admin/costs", headers=ok).json()
        ai = costs["ai"]
        assert ai["active_users"] == before["active_users"] + 1 and costs["users"] >= 1
        assert ai["spend_usd"] == pytest.approx(before["spend_usd"] + 2, abs=1e-4)
        assert ai["cost_per_active_user_usd"] == pytest.approx(ai["spend_usd"] / ai["active_users"], abs=1e-4)
        assert client.get(f"{API}/admin/costs", headers=h).status_code == 401


def test_plan_lists_active_trip_passes(monkeypatch):
    monkeypatch.setattr(get_settings(), "plan_webhook_secret", "s3cret")
    with TestClient(create_app()) as client:
        h = _login(client, "plans-pass@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Lisbon", "kind": "holiday"}, headers=h).json()["id"]
        ok = {"Authorization": "Bearer s3cret"}
        assert client.post(f"{API}/plan/trip-pass", json={"travel_space_id": space, "tier": "week"}, headers=ok).status_code == 200
        passes = client.get(f"{API}/plan", headers=h).json()["trip_passes"]
        assert len(passes) == 1 and passes[0]["title"] == "Lisbon" and passes[0]["tier"] == "week" and passes[0]["people"] >= 1
