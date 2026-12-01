import json
import os
import tempfile
from datetime import UTC, datetime, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

import httpx  # noqa: E402
from cryptography.fernet import Fernet  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.core.security import encrypt_secret  # noqa: E402
from app.jobs import daily_sync  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import (  # noqa: E402
    Integration,
    IntegrationProvider,
    IntegrationStatus,
    Notification,
    PushToken,
    User,
    UserPreference,
)
from app.services import gmail, push  # noqa: E402
from app.services.ingest import IngestResult  # noqa: E402


def _user(session: Session, email: str, zone: str, last_synced: datetime | None, refresh="ok"):
    with TestClient(create_app()) as client:  # the lifespan creates the tables
        client.post("/api/v1/auth/dev-login", json={"email": email, "display_name": "T"})
    user = session.scalar(select(User).where(User.email == email))
    pref = session.get(UserPreference, user.id)
    if pref is None:
        pref = UserPreference(user_id=user.id)
        session.add(pref)
    pref.timezone = zone
    session.add(PushToken(user_id=user.id, token=f"ExponentPushToken[{email}]"))
    integration = Integration(
        user_id=user.id,
        provider=IntegrationProvider.gmail,
        status=IntegrationStatus.connected,
        scopes=[],
        external_account=email,
        token_ciphertext=encrypt_secret(json.dumps({"refresh_token": refresh})),
        last_synced_at=last_synced,
    )
    session.add(integration)
    session.commit()
    return user, integration


_KEY = Fernet.generate_key().decode()


def _settings(monkeypatch):
    from app.core.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "token_encryption_key", _KEY)
    monkeypatch.setattr(settings, "push_enabled", True)
    # Tests share one database: inboxes left by earlier tests are switched off.
    from app.models import Base

    Base.metadata.create_all(get_engine())
    with Session(get_engine()) as s:
        for old in s.scalars(select(Integration)):
            old.status = IntegrationStatus.disconnected
        s.commit()


def test_due_only_after_local_midnight_and_push_waits_for_morning(monkeypatch):
    _settings(monkeypatch)
    sent: list[dict] = []
    monkeypatch.setattr(push, "send_messages", lambda messages: sent.extend(messages))
    # 18:45 UTC on 2 Mar = 00:15 on 3 Mar in Kolkata, still 13:45 on 2 Mar in New York.
    now = datetime(2099, 3, 2, 18, 45, tzinfo=UTC)
    yesterday = now - timedelta(hours=1)  # 23:15 on 2 Mar in Kolkata, 12:45 in New York
    calls: list[tuple] = []

    def fake_sync(session, user, account_id=None, since=None, **_kw):
        calls.append((user.email, since))
        integration = session.get(Integration, account_id)
        integration.last_synced_at = now
        session.commit()
        return [
            IngestResult("imported", None),
            IngestResult("imported", None),
            IngestResult("duplicate", None),
        ]

    monkeypatch.setattr(daily_sync, "sync_gmail", fake_sync)
    with Session(get_engine(), expire_on_commit=False) as s:
        india, _ = _user(s, "kolkata@nightly.test", "Asia/Kolkata", yesterday)
        _user(s, "newyork@nightly.test", "America/New_York", yesterday)

        stats = daily_sync.run(s, now=now)
        assert [email for email, _ in calls] == ["kolkata@nightly.test"]
        assert calls[0][1].replace(tzinfo=UTC) == yesterday  # reads mail since the last sync
        assert stats.synced == 1 and stats.pushed == 0
        note = s.scalar(select(Notification).where(Notification.user_id == india.id))
        assert note.kind == daily_sync.SUMMARY_KIND and "2 new bookings" in note.body
        assert note.push_at.replace(tzinfo=UTC) == datetime(
            2099, 3, 3, 2, 30, tzinfo=UTC
        )  # 08:00 IST
        assert sent == []

        # The next run in the same night syncs nothing again.
        assert daily_sync.run(s, now=now + timedelta(minutes=15)).synced == 0
        # At 08:00 local the summary is pushed, once.
        morning = datetime(2099, 3, 3, 2, 30, tzinfo=UTC)
        assert daily_sync.run(s, now=morning).pushed == 1
        assert [m["to"] for m in sent] == ["ExponentPushToken[kolkata@nightly.test]"]
        assert daily_sync.run(s, now=morning + timedelta(minutes=15)).pushed == 0


def test_revoked_gmail_leaves_a_reconnect_notice(monkeypatch):
    _settings(monkeypatch)
    monkeypatch.setattr(push, "send_messages", lambda messages: None)

    def refused(url, data=None, **_kw):
        return httpx.Response(
            400, json={"error": "invalid_grant"}, request=httpx.Request("POST", url)
        )

    monkeypatch.setattr(gmail.httpx, "post", refused)
    now = datetime(2099, 5, 1, 0, 5, tzinfo=UTC)
    with Session(get_engine(), expire_on_commit=False) as s:
        user, integration = _user(s, "revoked@nightly.test", "UTC", now - timedelta(days=1))
        stats = daily_sync.run(s, now=now)
        assert stats.failed == 1
        s.refresh(integration)
        assert integration.status == IntegrationStatus.error
        note = s.scalar(
            select(Notification).where(
                Notification.user_id == user.id, Notification.kind == daily_sync.RECONNECT_KIND
            )
        )
        assert note is not None and "Reconnect" in note.body
        # An inbox in error is not retried every 15 minutes.
        assert daily_sync.run(s, now=now + timedelta(days=1)).failed == 0


def test_push_hold_keeps_per_booking_pushes_quiet(monkeypatch):
    _settings(monkeypatch)
    sent: list[dict] = []
    monkeypatch.setattr(push, "send_messages", lambda messages: sent.extend(messages))
    with Session(get_engine(), expire_on_commit=False) as s:
        user, _ = _user(s, "quiet@nightly.test", "UTC", None)
        s.info[push.HOLD_KEY] = True
        push.queue_push(s, user.id, "t", "b", "booking_import")
        s.commit()
        assert sent == []


def test_push_time():
    from zoneinfo import ZoneInfo

    zone = ZoneInfo("Europe/London")
    noon = datetime(2099, 1, 10, 12, tzinfo=UTC)
    assert daily_sync.push_time(zone, noon) == noon
    late = datetime(2099, 1, 10, 23, tzinfo=UTC)
    assert daily_sync.push_time(zone, late) == datetime(2099, 1, 11, 8, tzinfo=UTC)
    early = datetime(2099, 1, 10, 0, 10, tzinfo=UTC)
    assert daily_sync.push_time(zone, early) == datetime(2099, 1, 10, 8, tzinfo=UTC)


def test_phone_zone_is_saved_until_one_is_picked():
    with TestClient(create_app()) as client:
        token = client.post(
            "/api/v1/auth/dev-login", json={"email": "zone@nightly.test", "display_name": "Z"}
        ).json()["access_token"]
        auth = {"Authorization": f"Bearer {token}"}
        prefs = client.get(
            "/api/v1/preferences", headers={**auth, "X-Timezone": "Asia/Tokyo"}
        ).json()
        assert prefs["timezone"] == "Asia/Tokyo" and prefs["timezone_auto"] is True
        # Nonsense zones are ignored.
        client.get("/api/v1/preferences", headers={**auth, "X-Timezone": "Mars/Base"})
        assert client.get("/api/v1/preferences", headers=auth).json()["timezone"] == "Asia/Tokyo"
        # Picking a zone by hand stops the phone overriding it.
        picked = client.put(
            "/api/v1/preferences",
            headers=auth,
            json={"timezone": "Europe/Paris", "timezone_auto": True},  # Profile echoes the flag
        )
        assert picked.json()["timezone_auto"] is False
        client.get("/api/v1/preferences", headers={**auth, "X-Timezone": "Asia/Tokyo"})
        assert client.get("/api/v1/preferences", headers=auth).json()["timezone"] == "Europe/Paris"
        # Asking to follow the phone again turns it back on.
        client.put("/api/v1/preferences", headers=auth, json={"timezone_auto": True})
        prefs = client.get(
            "/api/v1/preferences", headers={**auth, "X-Timezone": "Asia/Tokyo"}
        ).json()
        assert prefs["timezone"] == "Asia/Tokyo"
