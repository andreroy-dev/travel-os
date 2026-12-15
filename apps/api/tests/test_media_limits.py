import os
import tempfile
import uuid
from datetime import UTC, datetime, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.core.errors import AppError  # noqa: E402
from app.jobs.expire_trip_media import expire  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import User  # noqa: E402
from app.models.memories import MemoryPhoto, TripPass  # noqa: E402
from app.services import photo_files, plans  # noqa: E402

API = "/api/v1"
MB = 1024 * 1024


def _mp4(size):
    return b"\x00\x00\x00\x18ftypmp42" + b"\x00" * (size - 12)


def test_video_is_sniffed_and_capped_by_plan():
    assert photo_files.sniff(_mp4(64)) == "video/mp4"
    assert photo_files.sniff(b"\x00\x00\x00\x14ftypqt  " + b"\x00" * 20) == "video/quicktime"
    photo_files.check_size(_mp4(50 * MB), 100 * MB)
    with pytest.raises(AppError) as e:
        photo_files.check_size(_mp4(101 * MB), 100 * MB)
    assert e.value.status_code == 413


def test_limits_per_plan():
    s = get_settings()
    assert plans.limits_for("free").max_video_bytes == s.video_max_free_bytes
    assert plans.limits_for("keeper").max_video_bytes == s.video_max_keeper_bytes
    assert plans.limits_for("premium").max_video_bytes == s.video_max_premium_bytes
    assert s.free_max_spaces == 5


def test_download_window_then_removal():
    with TestClient(create_app()) as client:
        r = client.post(f"{API}/auth/dev-login", json={"email": "win@travelos.test", "display_name": "W"}).json()
        h = {"Authorization": f"Bearer {r['access_token']}"}
        space = client.post(f"{API}/travel-spaces", json={"title": "Win"}, headers=h).json()["id"]
    with Session(get_engine()) as session:
        user = session.query(User).filter(User.email == "win@travelos.test").one()
        sid = uuid.UUID(space)
        for i in range(2):
            session.add(MemoryPhoto(user_id=user.id, travel_space_id=sid, asset_key=f"k{i}", filename=f"{i}.jpg",
                                    file_key=None, file_size=600 * MB, sha256=str(i) * 64))
        # photo_files.delete ignores a missing key; give each a key so they count as files
        for p in session.query(MemoryPhoto).filter(MemoryPhoto.travel_space_id == sid):
            p.file_key = f"photos/test/{p.asset_key}.jpg"
        session.add(TripPass(travel_space_id=sid, tier="weekend", storage_bytes=8 * 1024**3,
                             expires_at=datetime.now(UTC) - timedelta(days=10)))
        session.commit()
        # 10 days after the pass ended: inside the 30-day window, nothing goes.
        assert plans.grace_ends(session, sid) > datetime.now(UTC)
        assert expire(session) == (0, 0)
        # 31 days after: over the 1 GB free quota, so the newest file is removed.
        row = session.query(TripPass).filter(TripPass.travel_space_id == sid).one()
        row.expires_at = datetime.now(UTC) - timedelta(days=31)
        session.commit()
        files, size = expire(session)
        assert files == 1 and size == 600 * MB
        assert expire(session, apply=True) == (1, 600 * MB)
        assert session.query(MemoryPhoto).filter(MemoryPhoto.travel_space_id == sid).count() == 1
