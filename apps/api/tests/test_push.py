import os
import tempfile

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import User  # noqa: E402
from app.services import push  # noqa: E402
from app.services.ingest import _notify  # noqa: E402


def _setup(email):
    client = TestClient(create_app())
    r = client.post("/api/v1/auth/dev-login", json={"email": email, "display_name": "T"}).json()
    return client, {"Authorization": f"Bearer {r['access_token']}"}


def test_push_sent_after_commit_only(monkeypatch):
    client, headers = _setup("push@example.com")
    client.post("/api/v1/push-tokens", json={"token": "ExponentPushToken[abc]", "platform": "ios"}, headers=headers)
    client.post("/api/v1/push-tokens", json={"token": "not-an-expo-token", "platform": "ios"}, headers=headers)
    sent = []
    monkeypatch.setattr(push, "send_messages", lambda messages: sent.extend(messages))
    with Session(get_engine()) as s:
        uid = s.scalar(select(User.id).where(User.email == "push@example.com"))
        _notify(s, uid, "booking_pending", "Add it", "A flight is not on your itinerary")
        assert sent == []
        s.rollback()
        assert sent == []
        _notify(s, uid, "booking_pending", "Add it", "A flight is not on your itinerary")
        s.commit()
    assert [m["to"] for m in sent] == ["ExponentPushToken[abc]"]
    assert sent[0]["title"] == "Add it"


def test_push_failure_never_raises(monkeypatch):
    def boom(*args, **kwargs):
        raise RuntimeError("network down")

    monkeypatch.setattr(push.httpx, "post", boom)
    push.send_messages([{"to": "ExponentPushToken[x]", "title": "t", "body": "b"}])


def test_push_data_carries_trip_id(monkeypatch):
    import uuid

    client, headers = _setup("pushtrip@example.com")
    client.post("/api/v1/push-tokens", json={"token": "ExponentPushToken[trip]", "platform": "ios"}, headers=headers)
    sent = []
    monkeypatch.setattr(push, "send_messages", lambda messages: sent.extend(messages))
    space = uuid.uuid4()
    with Session(get_engine()) as s:
        uid = s.scalar(select(User.id).where(User.email == "pushtrip@example.com"))
        push.queue_push(s, uid, "Price dropped", "Now 120", "price_changed", space)
        push.queue_push(s, uid, "Imported", "A stay", "booking_import")
        s.commit()
    assert sent[0]["data"] == {"kind": "price_changed", "travel_space_id": str(space)}
    assert sent[1]["data"] == {"kind": "booking_import"}
