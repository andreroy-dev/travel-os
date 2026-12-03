import os
import tempfile
import uuid

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import TripMember, TripRole, User  # noqa: E402
from app.models.entities import AuditLog  # noqa: E402

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"


def _login(client, email):
    r = client.post("/api/v1/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _uid(email):
    with Session(get_engine()) as s:
        return s.scalar(select(User.id).where(User.email == email))


def _put_on_trip(space_id, email):
    with Session(get_engine()) as s:
        s.add(TripMember(travel_space_id=uuid.UUID(space_id), user_id=_uid(email), role=TripRole.viewer))
        s.commit()


def _upload(client, h, number="X1234567"):
    r = client.post(
        "/api/v1/wallet/documents/upload",
        data={"kind": "passport", "reference": number},
        files={"file": ("p.pdf", PDF, "application/pdf")},
        headers=h,
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_file_is_encrypted_on_disk_and_number_is_masked(monkeypatch):
    upload_dir = tempfile.mkdtemp()
    monkeypatch.setattr(get_settings(), "upload_dir", upload_dir)
    with TestClient(create_app()) as client:
        h = _login(client, "enc-owner@travelos.test")
        doc = _upload(client, h)
        assert doc["reference_masked"] == "•••• 4567" and "reference" not in doc
        assert "X1234567" not in str(client.get("/api/v1/wallet/documents", headers=h).json())

        stored = [p for p in (os.path.join(d, f) for d, _, fs in os.walk(upload_dir) for f in fs)]
        assert len(stored) == 1
        blob = open(stored[0], "rb").read()
        assert PDF not in blob and blob.startswith(b"TOSENC1:")

        got = client.get(f"/api/v1/wallet/documents/{doc['id']}/file", headers=h)
        assert got.status_code == 200 and got.content == PDF

        assert client.get(f"/api/v1/wallet/documents/{doc['id']}/reference", headers=h).json() == {"reference": "X1234567"}


def test_old_unencrypted_files_still_open(monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", tempfile.mkdtemp())
    with TestClient(create_app()) as client:
        h = _login(client, "legacy@travelos.test")
        doc = _upload(client, h)
        path = next(os.path.join(d, f) for d, _, fs in os.walk(get_settings().upload_dir) for f in fs)
        open(path, "wb").write(PDF)  # as written before encryption existed
        assert client.get(f"/api/v1/wallet/documents/{doc['id']}/file", headers=h).content == PDF


def test_grants_need_a_shared_trip_and_can_be_revoked(monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", tempfile.mkdtemp())
    with TestClient(create_app()) as client:
        owner = _login(client, "g-owner@travelos.test")
        friend = _login(client, "g-friend@travelos.test")
        stranger = _login(client, "g-stranger@travelos.test")
        sid = client.post("/api/v1/travel-spaces", json={"title": "Lisbon"}, headers=owner).json()["id"]
        _put_on_trip(sid, "g-friend@travelos.test")
        doc = _upload(client, owner)
        base = f"/api/v1/wallet/documents/{doc['id']}"

        # Being on the trip is not enough: nothing is shared until the owner says so.
        assert client.get(f"{base}/file", headers=friend).status_code == 404
        assert client.get("/api/v1/wallet/documents/shared", headers=friend).json() == []

        assert [c["display_name"] for c in client.get("/api/v1/wallet/companions", headers=owner).json()] == ["g-friend"]
        # Only people on one of the owner's trips can be granted.
        no = client.put(f"{base}/grants/{_uid('g-stranger@travelos.test')}", headers=owner)
        assert no.status_code == 422
        # A non-owner cannot grant or list grants.
        assert client.put(f"{base}/grants/{_uid('g-stranger@travelos.test')}", headers=friend).status_code == 404

        ok = client.put(f"{base}/grants/{_uid('g-friend@travelos.test')}", headers=owner)
        assert ok.status_code == 200 and [g["display_name"] for g in ok.json()] == ["g-friend"]

        assert client.get(f"{base}/file", headers=friend).content == PDF
        shared = client.get("/api/v1/wallet/documents/shared", headers=friend).json()
        assert shared[0]["shared_by"] == "g-owner" and shared[0]["reference_masked"] == "•••• 4567"
        assert client.get(f"{base}/reference", headers=friend).json() == {"reference": "X1234567"}
        assert client.delete(base, headers=friend).status_code == 404
        assert client.get(f"{base}/file", headers=stranger).status_code == 404

        assert client.delete(f"{base}/grants/{_uid('g-friend@travelos.test')}", headers=owner).status_code == 204
        assert client.get(f"{base}/file", headers=friend).status_code == 404

        with Session(get_engine()) as s:
            actions = {a.action for a in s.scalars(select(AuditLog).where(AuditLog.entity_type == "document"))}
        assert {"created", "shared", "viewed", "number_revealed", "unshared"} <= actions

        assert client.delete(base, headers=owner).status_code == 204
        assert client.get(f"{base}/file", headers=owner).status_code == 404


def test_trip_members_cannot_open_a_document_filed_to_the_trip(monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", tempfile.mkdtemp())
    with TestClient(create_app()) as client:
        owner = _login(client, "f-owner@travelos.test")
        member = _login(client, "f-member@travelos.test")
        sid = client.post("/api/v1/travel-spaces", json={"title": "Rome"}, headers=owner).json()["id"]
        _put_on_trip(sid, "f-member@travelos.test")
        r = client.post(
            "/api/v1/wallet/documents/upload",
            data={"kind": "passport", "travel_space_id": sid},
            files={"file": ("p.pdf", PDF, "application/pdf")},
            headers=owner,
        )
        assert r.status_code == 201
        assert client.get(f"/api/v1/wallet/documents/{r.json()['id']}/file", headers=member).status_code == 404


def test_account_export_has_the_readable_number_not_ciphertext(monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", tempfile.mkdtemp())
    with TestClient(create_app()) as client:
        h = _login(client, "export@travelos.test")
        _upload(client, h)
        data = client.get("/api/v1/users/me/export", headers=h).json()
        doc = data["travel_documents"][0]
        assert doc["reference"] == "X1234567" and "reference_enc" not in doc


def test_retention_removes_old_documents_and_files(monkeypatch):
    upload_dir = tempfile.mkdtemp()
    monkeypatch.setattr(get_settings(), "upload_dir", upload_dir)
    with TestClient(create_app()) as client:
        h = _login(client, "ret@travelos.test")
        for exp in ("2020-01-01", "2999-01-01"):
            r = client.post(
                "/api/v1/wallet/documents/upload",
                data={"kind": "visa", "expires_on": exp},
                files={"file": ("v.pdf", PDF, "application/pdf")},
                headers=h,
            )
            assert r.status_code == 201
        assert len(client.get("/api/v1/wallet/documents", headers=h).json()) == 2  # default: keep
        assert client.put("/api/v1/wallet/retention", json={"days": 7}, headers=h).status_code == 422
        assert client.put("/api/v1/wallet/retention", json={"days": 30}, headers=h).json() == {"days": 30}
        left = client.get("/api/v1/wallet/documents", headers=h).json()
        assert [d["expires_on"] for d in left] == ["2999-01-01"]
        assert sum(len(fs) for _, _, fs in os.walk(upload_dir)) == 1
        assert client.put("/api/v1/wallet/retention", json={"days": None}, headers=h).json() == {"days": None}
