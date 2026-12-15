"""Cloudflare R2 backend and direct (presigned) uploads, against an in-memory stand-in for the S3 client."""

import io
import os
import tempfile
import uuid

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services import document_files, object_store, photo_files  # noqa: E402

API = "/api/v1"

MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 64


class FakeS3:
    """Just enough of boto3's S3 client for object_store."""

    class exceptions:
        class NoSuchKey(Exception):
            pass

        class ClientError(Exception):
            def __init__(self, code="404"):
                self.response = {"Error": {"Code": code}}

    def __init__(self):
        self.objects: dict[str, bytes] = {}

    def put_object(self, Bucket, Key, Body, ContentType=None):
        self.objects[Key] = bytes(Body)

    def get_object(self, Bucket, Key, Range=None):
        if Key not in self.objects:
            raise self.exceptions.NoSuchKey()
        data = self.objects[Key]
        if Range:
            end = int(Range.split("-")[1])
            data = data[: end + 1]
        return {"Body": io.BytesIO(data)}

    def head_object(self, Bucket, Key):
        if Key not in self.objects:
            raise self.exceptions.ClientError("404")
        return {"ContentLength": len(self.objects[Key]), "ETag": '"abc123"'}

    def delete_object(self, Bucket, Key):
        self.objects.pop(Key, None)

    def list_objects_v2(self, Bucket, Prefix, ContinuationToken=None):
        return {"Contents": [{"Key": k} for k in self.objects if k.startswith(Prefix)], "IsTruncated": False}

    def delete_objects(self, Bucket, Delete):
        for item in Delete["Objects"]:
            self.objects.pop(item["Key"], None)

    def generate_presigned_url(self, op, Params, ExpiresIn):
        return f"https://r2.test/{Params['Key']}?op={op}&exp={ExpiresIn}"


def _enable(monkeypatch):
    fake = FakeS3()
    cfg = get_settings()
    monkeypatch.setattr(cfg, "r2_account_id", "acct")
    monkeypatch.setattr(cfg, "r2_access_key_id", "key")
    monkeypatch.setattr(cfg, "r2_secret_access_key", "secret")
    monkeypatch.setattr(object_store, "client", lambda: fake)
    return fake


@pytest.fixture
def trip():
    """A signed-in client with one trip: (client, auth headers, trip id)."""
    with TestClient(create_app()) as client:
        email = f"direct{uuid.uuid4().hex[:8]}@travelos.test"
        r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": "D"}).json()
        headers = {"Authorization": f"Bearer {r['access_token']}"}
        space = client.post(f"{API}/travel-spaces", json={"title": "Direct"}, headers=headers).json()["id"]
        yield client, headers, space


def test_r2_is_used_for_documents_and_photos(monkeypatch, tmp_path):
    fake = _enable(monkeypatch)
    user = uuid.uuid4()
    key, _, _ = document_files.save(user, b"%PDF-1.4 hello", "application/pdf", "a.pdf")
    assert key in fake.objects and fake.objects[key] != b"%PDF-1.4 hello"  # encrypted at rest
    assert document_files.read(key) == b"%PDF-1.4 hello"
    document_files.delete(key)
    assert key not in fake.objects

    photo = photo_files.save_original(uuid.uuid4(), b"\xff\xd8\xff" + b"0" * 20, "image/jpeg")
    assert photo in fake.objects
    assert photo_files.read(photo).startswith(b"\xff\xd8\xff")
    document_files.delete_all(user)


def test_missing_r2_file_is_a_clean_404(monkeypatch):
    _enable(monkeypatch)
    try:
        document_files._read_raw("photos/nope.jpg")
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 404
    else:
        raise AssertionError("expected 404")


def test_direct_upload_round_trip(monkeypatch, trip):
    fake = _enable(monkeypatch)
    client, headers, space_id = trip
    r = client.post(f"{API}/memories/photos/upload-url", headers=headers,
                    json={"travel_space_id": space_id, "asset_key": "vid-1", "size": len(MP4), "content_type": "video/mp4"})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["upload_url"].startswith("https://r2.test/") and out["thumb_upload_url"]

    # Completing before the file arrives is refused.
    done = {"travel_space_id": space_id, "asset_key": "vid-1", "filename": "clip.mp4", "key": out["key"], "thumb_key": out["thumb_key"]}
    assert client.post(f"{API}/memories/photos/complete", headers=headers, json=done).status_code == 422

    fake.objects[out["key"]] = MP4
    fake.objects[out["thumb_key"]] = b"\xff\xd8\xff" + b"0" * 10
    r = client.post(f"{API}/memories/photos/complete", headers=headers, json=done)
    assert r.status_code == 201, r.text
    photo = r.json()
    assert photo["has_file"] and photo["content_type"] == "video/mp4"

    # Same asset again is a duplicate; the stored file stays.
    assert client.post(f"{API}/memories/photos/complete", headers=headers, json=done).status_code == 409
    assert out["key"] in fake.objects

    url = client.get(f"{API}/memories/photos/{photo['id']}/url?download=true", headers=headers)
    assert url.status_code == 200 and url.json()["url"].startswith("https://r2.test/")


def test_direct_upload_rejects_foreign_keys_and_non_media(monkeypatch, trip):
    fake = _enable(monkeypatch)
    client, headers, space_id = trip
    bad = {"travel_space_id": space_id, "asset_key": "x", "key": "photos/other/steal.mp4"}
    assert client.post(f"{API}/memories/photos/complete", headers=headers, json=bad).status_code == 422

    out = client.post(f"{API}/memories/photos/upload-url", headers=headers,
                      json={"travel_space_id": space_id, "asset_key": "x", "size": 50, "content_type": "video/mp4", "with_thumb": False}).json()
    fake.objects[out["key"]] = b"not a video at all, just text....................."
    r = client.post(f"{API}/memories/photos/complete", headers=headers, json={**bad, "key": out["key"]})
    assert r.status_code == 415
    assert out["key"] not in fake.objects  # junk is removed


def test_direct_upload_is_off_without_r2(trip):
    client, headers, space_id = trip
    r = client.post(f"{API}/memories/photos/upload-url", headers=headers,
                    json={"travel_space_id": space_id, "asset_key": "v", "size": 10, "content_type": "video/mp4"})
    assert r.status_code == 501


def test_migration_copies_missing_files_only(monkeypatch, trip):
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    from app.core.database import get_engine
    from app.jobs import migrate_storage_to_r2 as job
    from app.models.entities import User
    from app.models.memories import MemoryPhoto

    client, headers, space_id = trip
    fake = _enable(monkeypatch)
    cfg = get_settings()
    monkeypatch.setattr(cfg, "supabase_url", "https://sb.test")
    monkeypatch.setattr(cfg, "supabase_service_key", "svc")
    with Session(get_engine()) as session:
        user_id = session.scalars(select(User.id).order_by(User.created_at.desc())).first()
        keys = [f"photos/mig/{uuid.uuid4().hex}.jpg" for _ in range(3)]
        for i, key in enumerate(keys):
            session.add(MemoryPhoto(user_id=user_id, travel_space_id=uuid.UUID(space_id), asset_key=f"mig-{i}-{key[-6:]}",
                                    filename="m.jpg", file_key=key, file_size=5, sha256=uuid.uuid4().hex + uuid.uuid4().hex))
        session.commit()
        fake.objects[keys[0]] = b"already"  # one is already in R2
        # The test database is shared with other tests, so only look at this test's files.
        real_keys = job.stored_keys
        monkeypatch.setattr(job, "stored_keys", lambda s: [k for k in real_keys(s) if k.startswith("photos/mig/")])

        class Reply:
            def __init__(self, code, content=b""):
                self.status_code, self.content = code, content

            def raise_for_status(self):
                pass

        sources = {keys[1]: Reply(200, b"from-supabase"), keys[2]: Reply(404)}
        monkeypatch.setattr(job.httpx, "get", lambda url, **kw: sources[url.split("/object/documents/")[1]])

        dry = job.migrate(session, apply=False)
        assert dry["copied"] == 1 and dry["skipped"] == 1 and dry["missing"] == 1 and keys[1] not in fake.objects
        done = job.migrate(session, apply=True)
        assert done["copied"] == 1 and fake.objects[keys[1]] == b"from-supabase" and fake.objects[keys[0]] == b"already"
        session.query(MemoryPhoto).filter(MemoryPhoto.file_key.in_(keys)).delete()
        session.commit()
