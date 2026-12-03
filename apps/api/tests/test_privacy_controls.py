import os
import tempfile
import uuid
from datetime import UTC, datetime, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.core.errors import AppError  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import TripMember, TripRole, User  # noqa: E402
from app.models.wallet import DocumentGrant  # noqa: E402
from app.services import gateway  # noqa: E402

API = "/api/v1"
PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _uid(email):
    with Session(get_engine()) as s:
        return s.scalar(select(User.id).where(User.email == email))


def _doc(client, h):
    r = client.post(
        f"{API}/wallet/documents/upload", headers=h,
        files={"file": ("p.pdf", PDF, "application/pdf")}, data={"kind": "passport", "title": "Passport"},
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_timed_grant_lapses_and_is_logged(monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", tempfile.mkdtemp())
    with TestClient(create_app()) as client:
        owner = _login(client, "priv-owner@travelos.test")
        friend = _login(client, "priv-friend@travelos.test")
        sid = client.post(f"{API}/travel-spaces", json={"title": "Bali"}, headers=owner).json()["id"]
        with Session(get_engine()) as s:
            s.add(TripMember(travel_space_id=uuid.UUID(sid), user_id=_uid("priv-friend@travelos.test"), role=TripRole.viewer))
            s.commit()
        doc = _doc(client, owner)
        base = f"{API}/wallet/documents/{doc['id']}"
        fid = _uid("priv-friend@travelos.test")

        assert client.put(f"{base}/grants/{fid}", json={"lasts": "forever"}, headers=owner).status_code == 422
        r = client.put(f"{base}/grants/{fid}", json={"lasts": "7d"}, headers=owner)
        assert r.status_code == 200 and r.json()[0]["expires_at"] is not None
        assert client.get(f"{base}/file", headers=friend).content == PDF

        with Session(get_engine()) as s:  # the week passes
            grant = s.scalar(select(DocumentGrant).where(DocumentGrant.document_id == uuid.UUID(doc["id"])))
            grant.expires_at = datetime.now(UTC) - timedelta(minutes=1)
            s.commit()
        assert client.get(f"{base}/file", headers=friend).status_code == 404
        assert client.get(f"{API}/wallet/documents/shared", headers=friend).json() == []
        assert client.get(f"{base}/grants", headers=owner).json() == []

        # Sharing again with no body lasts until revoked and renews the same grant.
        again = client.put(f"{base}/grants/{fid}", headers=owner).json()
        assert again[0]["expires_at"] is None
        assert client.get(f"{base}/file", headers=friend).status_code == 200

        log = client.get(f"{API}/users/me/access-log", headers=owner).json()
        assert any("with priv-friend, for 7 days" in e["summary"] for e in log)
        assert all(e["is_you"] for e in log if e["action"] == "shared")
        # The friend opening it shows up in the owner's log, named.
        assert any(e["action"] == "viewed" and e["actor"] == "priv-friend" for e in log)
        assert client.get(f"{API}/users/me/access-log?kind=roles", headers=owner).json() == []
        assert client.get(f"{API}/users/me/access-log?kind=nope", headers=owner).status_code == 422
        # Another user never sees this person's document trail.
        assert client.get(f"{API}/users/me/access-log?kind=documents", headers=_login(client, "priv-other@travelos.test")).json() == []


def test_retention_180_and_delete_everything(monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", tempfile.mkdtemp())
    with TestClient(create_app()) as client:
        h = _login(client, "priv-ret@travelos.test")
        assert client.put(f"{API}/wallet/retention", json={"days": 180}, headers=h).json() == {"days": 180}
        assert client.put(f"{API}/wallet/retention", json={"days": 45}, headers=h).status_code == 422
        _doc(client, h)
        _doc(client, h)
        assert len(client.get(f"{API}/wallet/documents", headers=h).json()) == 2
        assert client.delete(f"{API}/wallet/documents", headers=h).status_code == 204
        assert client.get(f"{API}/wallet/documents", headers=h).json() == []
        log = client.get(f"{API}/users/me/access-log?kind=documents", headers=h).json()
        assert log[0]["summary"] == "Deleted all 2 documents"


def test_ai_switch_blocks_model_calls_only_when_off():
    with TestClient(create_app()) as client:
        h = _login(client, "priv-ai@travelos.test")
        assert client.get(f"{API}/preferences", headers=h).json()["ai_enabled"] is True
        # Sending the whole preference back (as the app does) must not switch it off or null it.
        assert client.put(f"{API}/preferences", json={"ai_enabled": None}, headers=h).json()["ai_enabled"] is True
        uid = _uid("priv-ai@travelos.test")
        with Session(get_engine()) as s:
            gateway.check_quota(s, uid)  # on: no error
        assert client.put(f"{API}/preferences", json={"ai_enabled": False}, headers=h).json()["ai_enabled"] is False
        with Session(get_engine()) as s, pytest.raises(AppError) as err:
            gateway.check_quota(s, uid)
        assert err.value.status_code == 403
        assert client.put(f"{API}/preferences", json={"ai_enabled": True}, headers=h).json()["ai_enabled"] is True
