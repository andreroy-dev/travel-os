import os
import tempfile
import time

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import jwt  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import rsa  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.api.v1.routes import jobs  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402

REPO = "someone/travel-os"
_PRIVATE = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class _Key:
    key = _PRIVATE.public_key()


class _FakeJwks:
    def get_signing_key_from_jwt(self, _token):
        return _Key()


def _token(**overrides) -> str:
    claims = {
        "iss": jobs.GITHUB_ISSUER,
        "aud": jobs.AUDIENCE,
        "repository": REPO,
        "ref": "refs/heads/main",
        "event_name": "schedule",
        "iat": int(time.time()),
        "exp": int(time.time()) + 300,
    }
    claims.update(overrides)
    return jwt.encode(claims, _PRIVATE, algorithm="RS256")


def _setup(monkeypatch, repo=REPO) -> list[bool]:
    monkeypatch.setattr(get_settings(), "daily_sync_repository", repo)
    monkeypatch.setattr(jobs, "_jwks", lambda: _FakeJwks())
    ran: list[bool] = []
    monkeypatch.setattr(jobs, "_run_sync", lambda everyone: ran.append(everyone))
    return ran


def _post(token: str | None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    with TestClient(create_app()) as client:
        return client.post("/api/v1/jobs/daily-sync", headers=headers)


def test_off_when_no_repository_is_set(monkeypatch):
    ran = _setup(monkeypatch, repo=None)
    assert _post(_token()).status_code == 404
    assert ran == []


def test_scheduled_run_from_main_starts_the_sync(monkeypatch):
    ran = _setup(monkeypatch)
    response = _post(_token())
    assert response.status_code == 202
    assert ran == [False]
    assert _post(_token(event_name="workflow_dispatch")).status_code == 202


def test_refuses_missing_bad_or_foreign_tokens(monkeypatch):
    ran = _setup(monkeypatch)
    assert _post(None).status_code == 401
    assert _post("not-a-jwt").status_code == 401
    assert _post(_token(aud="something-else")).status_code == 401
    assert _post(_token(exp=int(time.time()) - 10)).status_code == 401
    assert _post(_token(repository="stranger/fork")).status_code == 403
    assert _post(_token(ref="refs/heads/feature")).status_code == 403
    assert _post(_token(event_name="pull_request")).status_code == 403
    assert ran == []
