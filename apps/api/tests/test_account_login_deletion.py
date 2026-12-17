"""Deleting an account also deletes the Supabase login behind it (App Store 5.1.1(v))."""

import os
import tempfile
import time

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import httpx  # noqa: E402
import jwt  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402

ME = "/api/v1/users/me"
SECRET = "s" * 40


class FakeSupabase:
    """Stands in for the Auth admin API. `fail` is a status code or an exception to answer deletes with."""

    def __init__(self) -> None:
        self.gone: set[str] = set()
        self.calls: list[tuple[str, str]] = []
        self.fail: int | Exception | None = None

    def request(self, method: str, url: str, **kwargs) -> httpx.Response:
        assert url.startswith("https://project.supabase.test/auth/v1/admin/users/")
        assert kwargs["headers"]["apikey"] == "test-service-key"
        login = url.rsplit("/", 1)[1]
        self.calls.append((method, login))
        if method == "DELETE":
            if isinstance(self.fail, Exception):
                raise self.fail
            if self.fail:
                return httpx.Response(self.fail)
            if login in self.gone:
                return httpx.Response(404)
            self.gone.add(login)
            return httpx.Response(200, json={})
        return httpx.Response(404 if login in self.gone else 200, json={})


@pytest.fixture
def supabase(monkeypatch) -> FakeSupabase:
    fake = FakeSupabase()
    cfg = get_settings()
    monkeypatch.setattr(cfg, "supabase_jwt_secret", SECRET)
    monkeypatch.setattr(cfg, "supabase_url", "https://project.supabase.test")
    monkeypatch.setattr(cfg, "supabase_service_key", "test-service-key")
    monkeypatch.setattr("app.services.auth_logins.httpx.request", fake.request)
    monkeypatch.setattr("app.services.account_data.document_files.delete_all", lambda _user_id: None)
    return fake


def _headers(sub: str, email: str) -> dict:
    claims = {"sub": sub, "aud": "authenticated", "email": email, "exp": int(time.time()) + 600}
    return {"Authorization": f"Bearer {jwt.encode(claims, SECRET, algorithm='HS256')}"}


def test_login_goes_with_the_account_and_an_old_token_cannot_bring_it_back(supabase):
    with TestClient(create_app()) as client:
        h = _headers("login-del-1", "login-del@travelos.test")
        first = client.get(ME, headers=h).json()["id"]
        assert client.delete(ME, headers=h).status_code == 204
        assert ("DELETE", "login-del-1") in supabase.calls

        # The token is still valid for a while; it must not create an empty account again.
        assert client.get(ME, headers=h).status_code == 401

        # The same person can sign up afresh: new login, same email, new account.
        again = client.get(ME, headers=_headers("login-del-2", "login-del@travelos.test"))
        assert again.status_code == 200 and again.json()["id"] != first


@pytest.mark.parametrize("failure", [500, 401, httpx.ConnectError("down")])
def test_nothing_is_deleted_when_the_login_cannot_be(supabase, monkeypatch, failure):
    revoked = []
    monkeypatch.setattr("app.services.account_data.revoke_google_access", revoked.append)
    with TestClient(create_app()) as client:
        h = _headers(f"login-keep-{failure}", f"keep-{type(failure).__name__}-{failure}@travelos.test".replace(" ", ""))
        me = client.get(ME, headers=h).json()["id"]
        client.post("/api/v1/travel-spaces", json={"title": "Kept"}, headers=h)
        supabase.fail = failure
        refused = client.delete(ME, headers=h)
        assert refused.status_code == 502 and "nothing was deleted" in refused.text
        assert client.get(ME, headers=h).json()["id"] == me
        assert [s["title"] for s in client.get("/api/v1/travel-spaces", headers=h).json()] == ["Kept"]
        assert revoked == []

        supabase.fail = None
        assert client.delete(ME, headers=h).status_code == 204


def test_a_login_already_gone_does_not_block_deletion(supabase):
    with TestClient(create_app()) as client:
        h = _headers("login-gone-1", "login-gone@travelos.test")
        client.get(ME, headers=h)
        supabase.gone.add("login-gone-1")
        assert client.delete(ME, headers=h).status_code == 204


def test_without_the_service_key_the_account_still_goes_and_the_server_logs_it(supabase, monkeypatch, caplog):
    monkeypatch.setattr(get_settings(), "supabase_service_key", None)
    with TestClient(create_app()) as client:
        h = _headers("login-nokey-1", "login-nokey@travelos.test")
        client.get(ME, headers=h)
        assert client.delete(ME, headers=h).status_code == 204
    assert supabase.calls == [] and "its login was not" in caplog.text
