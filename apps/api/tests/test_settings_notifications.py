import os
import tempfile
from datetime import UTC, datetime
from uuid import UUID

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import UserPreference  # noqa: E402
from app.models.entities import Notification  # noqa: E402
from app.services.notification_prefs import group_of, quiet_until  # noqa: E402

API = "/api/v1"


def _login(client, email, name=None):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": name or email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _trip(client, owner):
    return client.post(f"{API}/travel-spaces", json={"title": "Lisbon", "kind": "holiday"}, headers=owner).json()["id"]


def _join(client, owner, space, guest):
    inv = client.post(f"{API}/travel-spaces/{space}/invites", json={"invitee_name": "Guest"}, headers=owner).json()
    assert client.post(f"{API}/invites/{inv['token']}/accept", headers=guest).status_code == 200


def _open_slot_with_option(client, owner, space):
    slot = client.post(f"{API}/travel-spaces/{space}/slots", json={"title": "Hotel", "kind": "stay"}, headers=owner).json()
    client.post(f"{API}/slots/{slot['id']}/options", json={"title": "Hotel A"}, headers=owner)
    return slot["id"]


def test_inbox_groups_filters_and_read_all():
    with TestClient(create_app()) as c:
        owner, guest = _login(c, "own-sn@t.test"), _login(c, "gst-sn@t.test")
        space = _trip(c, owner)
        _join(c, owner, space, guest)
        _open_slot_with_option(c, owner, space)
        notes = c.get(f"{API}/notifications", headers=guest).json()
        assert notes and all(n["travel_space_id"] == space for n in notes)
        assert {n["group"] for n in notes} == {"votes"}
        assert c.get(f"{API}/notifications", params={"group": "money"}, headers=guest).json() == []
        assert len(c.get(f"{API}/notifications", params={"group": "votes"}, headers=guest).json()) == len(notes)
        assert c.get(f"{API}/notifications", params={"space_id": space}, headers=guest).json()
        assert c.get(f"{API}/notifications/unread-count", headers=guest).json()["unread"] == len(notes)
        done = c.post(f"{API}/notifications/read-all", headers=guest).json()
        assert done == {"unread": 0, "marked": len(notes)}
        assert c.get(f"{API}/notifications", params={"unread": True}, headers=guest).json() == []


def test_muting_a_topic_on_one_trip_stops_only_that_topic():
    with TestClient(create_app()) as c:
        owner, guest = _login(c, "own2-sn@t.test"), _login(c, "gst2-sn@t.test")
        space = _trip(c, owner)
        _join(c, owner, space, guest)
        url = f"{API}/travel-spaces/{space}/notification-settings"
        defaults = c.get(url, headers=guest).json()
        assert defaults["suggestions"] and defaults["booking_changes"] is True
        saved = c.put(url, json={"suggestions": False, "votes": True, "decisions": True, "not_booked": True, "deadlines": True}, headers=guest)
        assert saved.json()["suggestions"] is False and saved.json()["booking_changes"] is True
        assert c.get(url, headers=guest).json()["suggestions"] is False
        slot = _open_slot_with_option(c, owner, space)  # sends "new decision" (votes) and "new suggestion"
        kinds = {n["kind"] for n in c.get(f"{API}/notifications", headers=guest).json()}
        assert "slot_new" in kinds and "slot_option" not in kinds
        # the owner never muted anything
        assert "slot_option" not in {n["kind"] for n in c.get(f"{API}/notifications", headers=owner).json()}  # owner is the actor
        assert slot


def test_settings_are_private_to_members():
    with TestClient(create_app()) as c:
        owner, out = _login(c, "own3-sn@t.test"), _login(c, "out3-sn@t.test")
        space = _trip(c, owner)
        url = f"{API}/travel-spaces/{space}/notification-settings"
        assert c.get(url, headers=out).status_code == 404
        body = {"suggestions": False, "votes": True, "decisions": True, "not_booked": True, "deadlines": True}
        assert c.put(url, json=body, headers=out).status_code == 404


def test_quiet_hours_validation_and_deferral():
    with TestClient(create_app()) as c:
        user = _login(c, "q-sn@t.test")
        assert c.put(f"{API}/preferences", json={"quiet_start": "22:00"}, headers=user).status_code == 422
        assert c.put(f"{API}/preferences", json={"quiet_start": "25:00", "quiet_end": "07:00"}, headers=user).status_code == 422
        ok = c.put(f"{API}/preferences", json={"quiet_start": "22:00", "quiet_end": "07:00", "timezone": "Europe/Lisbon"}, headers=user)
        assert ok.status_code == 200 and ok.json()["quiet_start"] == "22:00"
        cleared = c.put(f"{API}/preferences", json={"quiet_start": None, "quiet_end": None}, headers=user).json()
        assert cleared["quiet_start"] is None and cleared["quiet_end"] is None
    pref = UserPreference(user_id=None, timezone="Europe/Lisbon", quiet_start="22:00", quiet_end="07:00")
    late = datetime(2026, 12, 4, 23, 30, tzinfo=UTC)  # 23:30 in Lisbon (UTC+0 in winter)
    assert quiet_until(pref, late) == datetime(2026, 12, 5, 7, 0, tzinfo=UTC)
    early = datetime(2026, 12, 5, 3, 0, tzinfo=UTC)
    assert quiet_until(pref, early) == datetime(2026, 12, 5, 7, 0, tzinfo=UTC)
    assert quiet_until(pref, datetime(2026, 12, 5, 12, 0, tzinfo=UTC)) is None
    assert quiet_until(UserPreference(user_id=None), late) is None


def test_quiet_hours_hold_the_push_but_keep_the_notification():
    with TestClient(create_app()) as c:
        owner, guest = _login(c, "own4-sn@t.test"), _login(c, "gst4-sn@t.test")
        space = _trip(c, owner)
        _join(c, owner, space, guest)
        # a window covering the whole day except one minute guarantees "now" is inside it
        now = datetime.now(UTC)
        start, end = f"{(now.hour + 0) % 24:02d}:00", f"{(now.hour + 23) % 24:02d}:59"
        # window wraps; make sure now is inside: start <= now.hour:00, end next-day
        c.put(f"{API}/preferences", json={"timezone": "UTC", "quiet_start": start, "quiet_end": end}, headers=guest)
        _open_slot_with_option(c, owner, space)
        with Session(get_engine()) as s:
            guest_id = UUID(c.get(f"{API}/users/me", headers=guest).json()["id"])
            rows = s.scalars(select(Notification).where(Notification.user_id == guest_id)).all()
            assert rows and all(r.push_at is not None for r in rows)


def test_find_by_username_respects_visibility():
    with TestClient(create_app()) as c:
        a, b, friend = _login(c, "a-fu@t.test"), _login(c, "b-fu@t.test"), _login(c, "c-fu@t.test")
        assert c.patch(f"{API}/users/me", json={"username": "bea.finder"}, headers=b).status_code == 200
        found = c.get(f"{API}/users/find", params={"username": "@Bea.Finder"}, headers=a)
        assert found.status_code == 200 and found.json()["username"] == "bea.finder"
        assert c.get(f"{API}/users/find", params={"username": "nobody.here"}, headers=a).status_code == 404
        # "invited": only people who share a trip with her
        c.patch(f"{API}/users/me", json={"username_visibility": "invited"}, headers=b)
        assert c.get(f"{API}/users/me", headers=b).json()["username_visibility"] == "invited"
        assert c.get(f"{API}/users/find", params={"username": "bea.finder"}, headers=a).status_code == 404
        space = _trip(c, b)
        _join(c, b, space, friend)
        assert c.get(f"{API}/users/find", params={"username": "bea.finder"}, headers=friend).status_code == 200
        # "nobody": not even trip mates
        c.patch(f"{API}/users/me", json={"username_visibility": "nobody"}, headers=b)
        assert c.get(f"{API}/users/find", params={"username": "bea.finder"}, headers=friend).status_code == 404
        assert c.patch(f"{API}/users/me", json={"username_visibility": "bogus"}, headers=b).status_code == 422


def test_units_appearance_and_profile_progress():
    with TestClient(create_app()) as c:
        user = _login(c, "u-sn@t.test")
        prefs = c.get(f"{API}/preferences", headers=user).json()
        assert prefs["distance_unit"] == "km" and prefs["appearance"] == "auto"
        assert prefs["profile_total"] == 14 and prefs["profile_answered"] == 0
        out = c.put(f"{API}/preferences", json={"distance_unit": "mi", "appearance": "dark", "pace": "relaxed", "home_country": "pt"}, headers=user).json()
        assert out["distance_unit"] == "mi" and out["appearance"] == "dark" and out["profile_answered"] == 2
        # an older app build that omits them keeps the stored values
        kept = c.put(f"{API}/preferences", json={"pace": "packed"}, headers=user).json()
        assert kept["distance_unit"] == "mi" and kept["appearance"] == "dark"
        assert c.put(f"{API}/preferences", json={"distance_unit": "furlong"}, headers=user).status_code == 422


def test_calendar_export_is_a_valid_one_way_ics():
    with TestClient(create_app()) as c:
        owner, out = _login(c, "own5-sn@t.test"), _login(c, "out5-sn@t.test")
        space = _trip(c, owner)
        made = c.post(
            f"{API}/stays",
            json={"title": "Hotel, Lisbon; central", "start_date": "2027-03-01", "end_date": "2027-03-04", "travel_space_id": space},
            headers=owner,
        )
        assert made.status_code == 201, made.text
        r = c.get(f"{API}/travel-spaces/{space}/calendar.ics", headers=owner)
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/calendar")
        assert r.text.startswith("BEGIN:VCALENDAR\r\n") and r.text.endswith("END:VCALENDAR\r\n")
        assert "X-WR-CALNAME:Lisbon" in r.text
        assert "Hotel\\, Lisbon\\; central" in r.text
        assert "DTSTART;VALUE=DATE:20270301" in r.text and "DTEND;VALUE=DATE:20270305" in r.text
        assert c.get(f"{API}/travel-spaces/{space}/calendar.ics", headers=out).status_code == 404


def test_groups():
    assert group_of("slot_booked") == "bookings" and group_of("slot_option") == "votes"
    assert group_of("expense_added") == "money" and group_of("something_new") == "other"
