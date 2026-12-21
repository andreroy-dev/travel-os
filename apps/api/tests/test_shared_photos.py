import hashlib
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

API = "/api/v1"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _join(space_id, email, role):
    with Session(get_engine()) as s:
        uid = s.scalar(select(User.id).where(User.email == email))
        s.add(TripMember(travel_space_id=uuid.UUID(space_id), user_id=uid, role=TripRole(role)))
        s.commit()


def _jpeg(seed: int, size=5000):
    return b"\xff\xd8\xff\xe0" + bytes((seed + i) % 251 for i in range(size))


def _upload(client, h, space, name, raw, thumb=True):
    files = {"file": (name, raw, "image/jpeg")}
    if thumb:
        files["thumb"] = ("t.jpg", _jpeg(9, 300), "image/jpeg")
    return client.post(
        f"{API}/memories/photos/upload", headers=h, files=files,
        data={"travel_space_id": space, "asset_key": name, "filename": name, "taken_on": "2027-03-02"},
    )


def test_members_share_view_and_download_the_exact_original():
    with TestClient(create_app()) as client:
        owner = _login(client, "sp-owner@travelos.test")
        friend = _login(client, "sp-friend@travelos.test")
        viewer = _login(client, "sp-viewer@travelos.test")
        stranger = _login(client, "sp-stranger@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Lisbon"}, headers=owner).json()["id"]
        _join(space, "sp-friend@travelos.test", "contributor")
        _join(space, "sp-viewer@travelos.test", "viewer")

        raw = _jpeg(1, 200_000)
        made = _upload(client, friend, space, "IMG_1.jpg", raw)
        assert made.status_code == 201, made.text
        photo = made.json()
        assert photo["has_file"] and photo["uploaded_by"] == "sp-friend" and photo["mine"]

        # everyone on the trip sees it; the original is byte-identical, not recompressed
        for who in (owner, friend, viewer):
            listed = client.get(f"{API}/memories?travel_space_id={space}", headers=who).json()["photos"]
            assert [p["id"] for p in listed] == [photo["id"]]
            got = client.get(f"{API}/memories/photos/{photo['id']}/file", headers=who)
            assert got.status_code == 200 and hashlib.sha256(got.content).hexdigest() == hashlib.sha256(raw).hexdigest()
        saved = client.get(f"{API}/memories/photos/{photo['id']}/file?download=true", headers=owner)
        assert "attachment" in saved.headers["content-disposition"] and saved.content == raw
        thumb = client.get(f"{API}/memories/photos/{photo['id']}/file?size=thumb", headers=viewer)
        assert thumb.status_code == 200 and len(thumb.content) == 304
        assert client.get(f"{API}/memories/photos/{photo['id']}/file", headers=stranger).status_code in (403, 404)

        # a viewer cannot share; the same picture is not stored twice
        assert _upload(client, viewer, space, "IMG_2.jpg", _jpeg(2)).status_code == 403
        assert _upload(client, owner, space, "IMG_1_copy.jpg", raw).status_code == 409

        # only the sharer or the trip owner may remove a photo
        other = _upload(client, friend, space, "IMG_3.jpg", _jpeg(3)).json()
        assert client.delete(f"{API}/memories/photos/{other['id']}", headers=viewer).status_code == 403
        assert client.delete(f"{API}/memories/photos/{other['id']}", headers=owner).status_code == 204
        assert client.get(f"{API}/memories/photos/{other['id']}/file", headers=owner).status_code == 404


def test_quota_and_bad_files_are_refused(monkeypatch):
    with TestClient(create_app()) as client:
        h = _login(client, "sp-quota@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Quota"}, headers=h).json()["id"]
        monkeypatch.setattr(get_settings(), "photo_quota_bytes", 10_000)
        assert _upload(client, h, space, "a.jpg", _jpeg(1, 6000)).status_code == 201
        full = _upload(client, h, space, "b.jpg", _jpeg(2, 6000))
        assert full.status_code == 413 and "storage" in full.json()["detail"]
        usage = client.get(f"{API}/memories/storage", headers=h).json()
        assert usage["used_bytes"] == 6004 and usage["limit_bytes"] == 10_000
        bad = client.post(f"{API}/memories/photos/upload", headers=h, files={"file": ("x.jpg", b"not a photo", "image/jpeg")},
                          data={"travel_space_id": space, "asset_key": "x"})
        assert bad.status_code == 415


def test_storage_meter_follows_uploads_and_deletes():
    with TestClient(create_app()) as client:
        h = _login(client, "sp-meter@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Meter"}, headers=h).json()["id"]
        used = lambda: client.get(f"{API}/memories/storage", headers=h).json()["used_bytes"]  # noqa: E731
        plan_used = lambda: client.get(f"{API}/plan", headers=h).json()["use"]["photo_bytes"]  # noqa: E731
        assert used() == 0 and plan_used() == 0
        a = _upload(client, h, space, "m1.jpg", _jpeg(3, 4000)).json()
        b = _upload(client, h, space, "m2.jpg", _jpeg(4, 7000)).json()
        assert used() == 4004 + 7004 == plan_used()
        assert client.delete(f"{API}/memories/photos/{a['id']}", headers=h).status_code == 204
        assert used() == 7004 == plan_used()
        assert client.delete(f"{API}/memories/photos/{b['id']}", headers=h).status_code == 204
        assert used() == 0 == plan_used()


def test_leaving_a_trip_can_take_your_photos_with_you():
    with TestClient(create_app()) as client:
        owner = _login(client, "lv-owner@travelos.test")
        guest = _login(client, "lv-guest@travelos.test")
        space = client.post(f"{API}/travel-spaces", json={"title": "Rome"}, headers=owner).json()["id"]
        _join(space, "lv-guest@travelos.test", "contributor")
        mine = _upload(client, guest, space, "g1.jpg", _jpeg(5)).json()
        theirs = _upload(client, owner, space, "o1.jpg", _jpeg(6)).json()
        assert client.post(f"{API}/travel-spaces/{space}/leave?remove_my_photos=true", headers=guest).status_code == 204
        assert client.get(f"{API}/travel-spaces/{space}", headers=guest).status_code == 404
        left = client.get(f"{API}/memories?travel_space_id={space}", headers=owner).json()["photos"]
        assert [p["id"] for p in left] == [theirs["id"]] and mine["id"] not in [p["id"] for p in left]

        again = client.post(f"{API}/travel-spaces", json={"title": "Paris"}, headers=owner).json()["id"]
        _join(again, "lv-guest@travelos.test", "contributor")
        kept = _upload(client, guest, again, "g2.jpg", _jpeg(7)).json()
        assert client.post(f"{API}/travel-spaces/{again}/leave", headers=guest).status_code == 204
        stays = client.get(f"{API}/memories?travel_space_id={again}", headers=owner).json()["photos"]
        assert [p["id"] for p in stays] == [kept["id"]]
        assert client.get(f"{API}/memories/photos/{kept['id']}/file", headers=owner).status_code == 200
