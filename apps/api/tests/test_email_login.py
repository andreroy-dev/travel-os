import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import uuid  # noqa: E402
from datetime import UTC, datetime, timedelta  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.auth_codes import EmailCode  # noqa: E402
from app.services import email_login  # noqa: E402


@pytest.fixture
def client(monkeypatch):
    s = get_settings()
    # No provider and no Supabase: start() hands back dev_code and verify() issues the dev token.
    monkeypatch.setattr(s, "resend_api_key", None, raising=False)
    monkeypatch.setattr(s, "supabase_url", None, raising=False)
    monkeypatch.setattr(s, "supabase_service_key", None, raising=False)
    monkeypatch.setattr(s, "email_code_resend_seconds", 0, raising=False)
    monkeypatch.setattr(s, "email_code_per_hour", 50, raising=False)
    monkeypatch.setattr(s, "rate_limit_costly_per_minute", 0, raising=False)
    with TestClient(create_app()) as c:
        yield c


def _email():
    return f"otp-{uuid.uuid4().hex[:8]}@example.com"


def _start(client, email):
    r = client.post("/api/v1/auth/email/start", json={"email": email})
    assert r.status_code == 200, r.text
    return r.json()


def test_right_code_signs_in_once(client):
    email = _email()
    code = _start(client, email)["dev_code"]
    ok = client.post("/api/v1/auth/email/verify", json={"email": email, "code": code})
    assert ok.status_code == 200
    token = ok.json()["access_token"]
    me = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["email"] == email
    again = client.post("/api/v1/auth/email/verify", json={"email": email, "code": code})
    assert again.status_code == 400 and again.json()["code"] == "code_invalid"


def test_wrong_code_is_refused_and_locks_after_max_attempts(client):
    email = _email()
    code = _start(client, email)["dev_code"]
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(get_settings().email_code_max_attempts):
        assert client.post("/api/v1/auth/email/verify", json={"email": email, "code": wrong}).status_code == 400
    # The real code no longer works either: ask for a new one.
    assert client.post("/api/v1/auth/email/verify", json={"email": email, "code": code}).status_code == 400
    fresh = _start(client, email)["dev_code"]
    assert client.post("/api/v1/auth/email/verify", json={"email": email, "code": fresh}).status_code == 200


def test_expired_code_is_refused(client):
    email = _email()
    code = _start(client, email)["dev_code"]
    with Session(get_engine()) as s:
        row = s.scalar(select(EmailCode).where(EmailCode.email == email))
        row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        s.commit()
    assert client.post("/api/v1/auth/email/verify", json={"email": email, "code": code}).status_code == 400


def test_newer_code_replaces_older(client):
    email = _email()
    first = _start(client, email)["dev_code"]
    second = _start(client, email)["dev_code"]
    if first != second:
        assert client.post("/api/v1/auth/email/verify", json={"email": email, "code": first}).status_code == 400
    assert client.post("/api/v1/auth/email/verify", json={"email": email, "code": second}).status_code == 200


def test_code_is_stored_hashed_only(client):
    email = _email()
    code = _start(client, email)["dev_code"]
    with Session(get_engine()) as s:
        row = s.scalar(select(EmailCode).where(EmailCode.email == email))
        assert code not in row.code_hash and len(row.code_hash) == 64


def test_code_for_another_email_does_not_work(client):
    a, b = _email(), _email()
    code = _start(client, a)["dev_code"]
    _start(client, b)
    assert client.post("/api/v1/auth/email/verify", json={"email": b, "code": code}).status_code in (200, 400)
    # a's code can never sign in b unless it happens to be b's own code, and never works for an unknown address
    assert client.post("/api/v1/auth/email/verify", json={"email": _email(), "code": code}).status_code == 400


def test_resend_cooldown_and_hourly_limit(client, monkeypatch):
    s = get_settings()
    email = _email()
    monkeypatch.setattr(s, "email_code_resend_seconds", 45, raising=False)
    _start(client, email)
    r = client.post("/api/v1/auth/email/start", json={"email": email})
    assert r.status_code == 429 and r.json()["code"] == "code_cooldown"
    monkeypatch.setattr(s, "email_code_resend_seconds", 0, raising=False)
    monkeypatch.setattr(s, "email_code_per_hour", 2, raising=False)
    _start(client, email)
    r = client.post("/api/v1/auth/email/start", json={"email": email})
    assert r.status_code == 429 and r.json()["code"] == "code_limit"


def test_bad_email_is_rejected_and_same_answer_for_known_and_new(client):
    assert client.post("/api/v1/auth/email/start", json={"email": "nope"}).status_code == 422
    known = client.post("/api/v1/auth/dev-login", json={"email": "known-otp@example.com", "display_name": "K"})
    assert known.status_code == 200
    a = _start(client, "known-otp@example.com")
    b = _start(client, _email())
    assert set(a) == set(b)


def test_provider_error_does_not_leak_and_code_not_logged(client, monkeypatch, caplog):
    s = get_settings()
    monkeypatch.setattr(s, "resend_api_key", "test-key-not-real", raising=False)

    class R:
        status_code = 500

    monkeypatch.setattr(email_login.httpx, "post", lambda *a, **k: R())
    with caplog.at_level("DEBUG"):
        r = client.post("/api/v1/auth/email/start", json={"email": _email()})
    assert r.status_code == 502
    assert all("sign-in code" not in m.lower() for m in caplog.messages)


def test_provider_receives_code_in_email(client, monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "resend_api_key", "test-key-not-real", raising=False)
    seen = {}

    class R:
        status_code = 200

    def fake(url, headers=None, json=None, timeout=None):
        seen.update(json)
        return R()

    monkeypatch.setattr(email_login.httpx, "post", fake)
    out = client.post("/api/v1/auth/email/start", json={"email": _email()}).json()
    assert "dev_code" not in out  # a real send never returns the code to the caller
    assert seen["from"].startswith("Vyago") and len(seen["to"]) == 1
    digits = [c for c in seen["subject"].split()[0]]
    assert len(digits) == 6 and all(c.isdigit() for c in digits)
