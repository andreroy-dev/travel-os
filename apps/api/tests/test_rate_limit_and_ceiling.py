import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import uuid  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.errors import AppError  # noqa: E402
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


def _user(session):
    u = User(email=f"c-{uuid.uuid4().hex[:8]}@example.com", display_name="C")
    session.add(u)
    session.flush()
    return u


def test_global_daily_ceiling_stops_everyone(db, monkeypatch):
    s = get_settings()
    # Other tests share this database, so set the cap just above whatever is already spent today.
    baseline = gateway.global_spend_usd(db, False)
    monkeypatch.setattr(s, "ai_global_daily_spend_cap_usd", baseline + 0.001, raising=False)
    monkeypatch.setattr(s, "ai_global_monthly_spend_cap_usd", 0, raising=False)
    spender, other = _user(db), _user(db)
    gateway.check_quota(db, other.id)  # under the ceiling: allowed
    db.add(AiUsage(user_id=spender.id, model="m", task="t", cost_micro_usd=1500))
    db.flush()
    with pytest.raises(AppError) as e:
        gateway.check_quota(db, other.id)  # a different user is stopped too
    assert e.value.status_code == 429 and e.value.code == "ai_ceiling"


def test_global_ceiling_off_at_zero(db, monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "ai_global_daily_spend_cap_usd", 0, raising=False)
    monkeypatch.setattr(s, "ai_global_monthly_spend_cap_usd", 0, raising=False)
    u = _user(db)
    db.add(AiUsage(user_id=u.id, model="m", task="t", cost_micro_usd=999_000_000))
    db.flush()
    gateway.check_global_ceiling(db)  # only the global check: this user's own cap would still stop them


def test_failed_calls_do_not_count_toward_ceiling(db, monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "ai_global_daily_spend_cap_usd", gateway.global_spend_usd(db, False) + 0.001, raising=False)
    monkeypatch.setattr(s, "ai_global_monthly_spend_cap_usd", 0, raising=False)
    u = _user(db)
    db.add(AiUsage(user_id=u.id, model="m", task="t", status="error", cost_micro_usd=5000))
    db.flush()
    gateway.check_quota(db, u.id)


def test_ip_rate_limit_returns_429_with_retry_after(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "rate_limit_ip_per_minute", 3, raising=False)
    monkeypatch.setattr(s, "rate_limit_user_per_minute", 0, raising=False)
    with TestClient(create_app()) as c:
        h = {"x-forwarded-for": "9.9.9.9"}
        codes = [c.get("/api/v1/ai/usage", headers=h).status_code for _ in range(5)]
    assert codes[:3] == [401, 401, 401] and codes[3:] == [429, 429]


def test_limit_is_per_address_and_health_is_exempt(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "rate_limit_ip_per_minute", 2, raising=False)
    with TestClient(create_app()) as c:
        for _ in range(2):
            c.get("/api/v1/ai/usage", headers={"x-forwarded-for": "1.1.1.1"})
        assert c.get("/api/v1/ai/usage", headers={"x-forwarded-for": "1.1.1.1"}).status_code == 429
        assert c.get("/api/v1/ai/usage", headers={"x-forwarded-for": "2.2.2.2"}).status_code == 401
        for _ in range(5):
            assert c.get("/api/v1/health", headers={"x-forwarded-for": "1.1.1.1"}).status_code != 429


def test_costly_routes_have_a_tighter_limit(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "rate_limit_ip_per_minute", 100, raising=False)
    monkeypatch.setattr(s, "rate_limit_user_per_minute", 100, raising=False)
    monkeypatch.setattr(s, "rate_limit_costly_per_minute", 2, raising=False)
    with TestClient(create_app()) as c:
        h = {"x-forwarded-for": "3.3.3.3", "authorization": "Bearer abc"}
        codes = [c.get("/api/v1/inventory/search", headers=h).status_code for _ in range(4)]
        other = c.get("/api/v1/health", headers=h).status_code
    assert codes[2:] == [429, 429] and other != 429


def test_preflight_requests_are_not_limited(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "rate_limit_ip_per_minute", 1, raising=False)
    with TestClient(create_app()) as c:
        h = {"x-forwarded-for": "4.4.4.4", "origin": "http://x", "access-control-request-method": "GET"}
        assert all(c.options("/api/v1/ai/usage", headers=h).status_code != 429 for _ in range(4))


def test_photo_requests_have_their_own_window(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "rate_limit_ip_per_minute", 2, raising=False)
    monkeypatch.setattr(s, "rate_limit_user_per_minute", 2, raising=False)
    monkeypatch.setattr(s, "rate_limit_media_per_minute", 5, raising=False)
    with TestClient(create_app()) as c:
        h = {"x-forwarded-for": "5.5.5.5", "authorization": "Bearer media"}
        thumbs = [c.get(f"/api/v1/memories/photos/{uuid.uuid4()}/file?size=thumb", headers=h).status_code for _ in range(5)]
        # A grid of thumbnails leaves the general window untouched.
        general = [c.get("/api/v1/ai/usage", headers=h).status_code for _ in range(2)]
        over = c.get(f"/api/v1/memories/photos/{uuid.uuid4()}/file", headers=h).status_code
    assert 429 not in thumbs and 429 not in general and over == 429
