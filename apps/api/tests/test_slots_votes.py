import os
import tempfile
from datetime import UTC, datetime, timedelta

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import TripInvite  # noqa: E402

API = "/api/v1"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _trip(client, owner):
    return client.post(f"{API}/travel-spaces", json={"title": "Vienna", "kind": "holiday"}, headers=owner).json()["id"]


def _join(client, owner, space, guest, role="contributor"):
    inv = client.post(f"{API}/travel-spaces/{space}/invites", json={"invitee_name": "Guest"}, headers=owner).json()
    r = client.post(f"{API}/invites/{inv['token']}/accept", headers=guest)
    assert r.status_code == 200, r.text
    assert r.json()["role"] == "viewer"  # everyone joins as a viewer
    if role != "viewer":
        me = next(m for m in client.get(f"{API}/travel-spaces/{space}/members", headers=guest).json() if m["is_you"])
        out = client.patch(f"{API}/travel-spaces/{space}/members/{me['user_id']}", json={"role": role}, headers=owner)
        assert out.status_code == 200, out.text
    return inv


def _slot(client, h, space, options=("Hotel A", "Hotel B")):
    slot = client.post(f"{API}/travel-spaces/{space}/slots", json={"title": "Where to stay", "kind": "stay"}, headers=h).json()
    for o in options:
        out = client.post(f"{API}/slots/{slot['id']}/options", json={"title": o}, headers=h)
        assert out.status_code == 201, out.text
    return client.get(f"{API}/travel-spaces/{space}/slots", headers=h).json()[0]


def test_invite_accept_revoke_expire():
    with TestClient(create_app()) as c:
        owner, guest, late = (_login(c, f"{n}-inv@t.test") for n in ("o", "g", "l"))
        space = _trip(c, owner)
        inv = _join(c, owner, space, guest, "viewer")
        # accepting again changes nothing
        assert c.post(f"{API}/invites/{inv['token']}/accept", headers=guest).json()["role"] == "viewer"
        assert len(c.get(f"{API}/travel-spaces/{space}/members", headers=owner).json()) == 2
        # a viewer may not invite
        assert c.post(f"{API}/travel-spaces/{space}/invites", json={}, headers=guest).status_code == 403
        # revoke
        assert c.delete(f"{API}/travel-spaces/{space}/invites/{inv['id']}", headers=owner).status_code == 204
        assert c.post(f"{API}/invites/{inv['token']}/accept", headers=late).status_code == 410
        # expiry
        inv2 = c.post(f"{API}/travel-spaces/{space}/invites", json={"open": True}, headers=owner).json()
        with Session(get_engine()) as s:
            row = s.scalar(select(TripInvite).where(TripInvite.token == inv2["token"]))
            row.expires_at = datetime.now(UTC) - timedelta(days=1)
            s.commit()
        assert c.get(f"{API}/invites/{inv2['token']}", headers=late).status_code == 410
        assert c.get(f"{API}/invites/nope", headers=late).status_code == 404


def test_personal_link_works_once_and_open_link_for_anyone():
    with TestClient(create_app()) as c:
        owner, a, b, d = (_login(c, f"{n}-pl@t.test") for n in ("o", "a", "b", "d"))
        space = _trip(c, owner)
        # a personal link must say who it is for
        assert c.post(f"{API}/travel-spaces/{space}/invites", json={}, headers=owner).status_code == 422
        inv = c.post(f"{API}/travel-spaces/{space}/invites", json={"invitee_name": "Sam", "role": "editor"}, headers=owner).json()
        assert inv["single_use"] is True and inv["role"] == "viewer"
        assert c.get(f"{API}/invites/{inv['token']}", headers=a).json()["invitee_name"] == "Sam"
        # the role asked for is ignored: they join as a viewer
        assert c.post(f"{API}/invites/{inv['token']}/accept", headers=a).json()["role"] == "viewer"
        # the same person can open it again; someone else cannot use it
        assert c.post(f"{API}/invites/{inv['token']}/accept", headers=a).status_code == 200
        assert c.post(f"{API}/invites/{inv['token']}/accept", headers=b).status_code == 410
        # a used personal link drops off the owner's list
        assert c.get(f"{API}/travel-spaces/{space}/invites", headers=owner).json() == []
        # an open link works for several people, all as viewers
        open_inv = c.post(f"{API}/travel-spaces/{space}/invites", json={"open": True}, headers=owner).json()
        assert open_inv["single_use"] is False
        for guest in (b, d):
            assert c.post(f"{API}/invites/{open_inv['token']}/accept", headers=guest).json()["role"] == "viewer"
        roles = {m["role"] for m in c.get(f"{API}/travel-spaces/{space}/members", headers=owner).json() if m["role"] != "owner"}
        assert roles == {"viewer"}


def test_vote_tally_and_viewer_refused():
    with TestClient(create_app()) as c:
        owner, a, v, out = (_login(c, f"{n}-v@t.test") for n in ("o", "a", "v", "x"))
        space = _trip(c, owner)
        _join(c, owner, space, a)
        _join(c, owner, space, v, "viewer")
        slot = _slot(c, owner, space)
        opt = [o["id"] for o in slot["options"]]
        assert c.post(f"{API}/slots/{slot['id']}/vote", json={"option_id": opt[0]}, headers=v).status_code == 403
        assert c.get(f"{API}/travel-spaces/{space}/slots", headers=out).status_code == 404
        c.post(f"{API}/slots/{slot['id']}/vote", json={"option_id": opt[0]}, headers=a)
        r = c.post(f"{API}/slots/{slot['id']}/vote", json={"option_id": opt[1]}, headers=a).json()
        assert r["my_vote"] == opt[1] and r["voted"] == 1 and r["label"] == "Suggested"
        closed = c.post(f"{API}/slots/{slot['id']}/close", json={}, headers=owner).json()
        assert closed["decided_option_id"] == opt[1] and closed["label"] == "Decided, not booked"
        # only the owner closes
        assert c.post(f"{API}/slots/{slot['id']}/close", json={}, headers=a).status_code == 403


def test_tie_needs_owner_pick_and_nudges():
    with TestClient(create_app()) as c:
        owner, a = (_login(c, f"{n}-t@t.test") for n in ("o", "a"))
        space = _trip(c, owner)
        _join(c, owner, space, a)
        slot = _slot(c, owner, space)
        o1, o2 = [o["id"] for o in slot["options"]]
        c.post(f"{API}/slots/{slot['id']}/vote", json={"option_id": o1}, headers=owner)
        c.post(f"{API}/slots/{slot['id']}/vote", json={"option_id": o2}, headers=a)
        assert c.get(f"{API}/travel-spaces/{space}/slots", headers=owner).json()[0]["tie"] is True
        assert c.post(f"{API}/slots/{slot['id']}/close", json={}, headers=owner).status_code == 409
        reminders = c.get(f"{API}/reminders", headers=owner).json()
        assert any(r["kind"] == "slot_tie" for r in reminders)
        done = c.post(f"{API}/slots/{slot['id']}/close", json={"option_id": o2}, headers=owner).json()
        assert done["decided_option_id"] == o2
        reminders = c.get(f"{API}/reminders", headers=owner).json()
        assert any(r["kind"] == "slot_not_booked" for r in reminders)


def test_solo_owner_decides_without_voting():
    with TestClient(create_app()) as c:
        owner = _login(c, "o-solo@t.test")
        space = _trip(c, owner)
        slot = _slot(c, owner, space, ("Only choice",))
        done = c.post(f"{API}/slots/{slot['id']}/close", json={}, headers=owner)
        assert done.status_code == 200 and done.json()["status"] == "decided"
        slot2 = _slot_two = c.post(f"{API}/travel-spaces/{space}/slots", json={"title": "Day trip"}, headers=owner).json()
        for t in ("Cruise", "Hike"):
            c.post(f"{API}/slots/{slot2['id']}/options", json={"title": t}, headers=owner)
        s2 = c.get(f"{API}/travel-spaces/{space}/slots", headers=owner).json()[1]
        assert c.post(f"{API}/slots/{slot2['id']}/close", json={"option_id": s2["options"][0]["id"]}, headers=owner).status_code == 200


def test_vote_change_after_decision_asks_owner_and_leaving_drops_votes():
    with TestClient(create_app()) as c:
        owner, a, b = (_login(c, f"{n}-d@t.test") for n in ("o", "a", "b"))
        space = _trip(c, owner)
        _join(c, owner, space, a)
        _join(c, owner, space, b)
        slot = _slot(c, owner, space)
        o1, o2 = [o["id"] for o in slot["options"]]
        for h, o in ((a, o1), (b, o1)):
            c.post(f"{API}/slots/{slot['id']}/vote", json={"option_id": o}, headers=h)
        c.post(f"{API}/slots/{slot['id']}/close", json={}, headers=owner)
        c.post(f"{API}/slots/{slot['id']}/vote", json={"option_id": o2}, headers=a)
        notes = c.get(f"{API}/notifications", headers=owner).json()
        assert any(n["kind"] == "slot_vote_changed" for n in notes)
        reopened = c.post(f"{API}/slots/{slot['id']}/reopen", headers=owner).json()
        assert reopened["status"] == "open" and reopened["voted"] == 2
        # b leaves: their vote disappears
        leave = c.post(f"{API}/travel-spaces/{space}/leave", headers=b)
        assert leave.status_code in (200, 204), leave.text
        after = c.get(f"{API}/travel-spaces/{space}/slots", headers=owner).json()[0]
        assert after["voted"] == 1


def test_booked_label_after_linking_booking():
    with TestClient(create_app()) as c:
        owner = _login(c, "o-book@t.test")
        space = _trip(c, owner)
        slot = _slot(c, owner, space)
        c.post(f"{API}/slots/{slot['id']}/close", json={"option_id": slot["options"][0]["id"]}, headers=owner)
        b = c.post(f"{API}/bookings", json={"provider": "Hotel A", "category": "accommodation", "travel_space_id": space}, headers=owner)
        assert b.status_code in (200, 201), b.text
        r = c.post(f"{API}/slots/{slot['id']}/book", json={"booking_id": b.json()["id"]}, headers=owner).json()
        assert r["label"] == "Booked"


def test_suggest_a_provider_listing_to_a_trip():
    with TestClient(create_app()) as client:
        owner = _login(client, "sug-owner@travelos.test")
        space = _trip(client, owner)
        body = {"kind": "stay", "title": "Hotel Sacher", "provider": "Booking.com", "url": "https://www.booking.com/hotel/x",
                "estimated_cost": "180", "currency": "eur"}
        first = client.post(f"{API}/travel-spaces/{space}/suggest", json=body, headers=owner)
        assert first.status_code == 201, first.text
        second = client.post(f"{API}/travel-spaces/{space}/suggest", json={**body, "title": "Pension Wild"}, headers=owner)
        slot = second.json()
        assert len(slot["options"]) == 1 and slot["id"] != first.json()["id"]  # every tile is its own decision
        opt = slot["options"][0]
        assert opt["provider"] == "Booking.com" and opt["currency"] == "EUR" and opt["price_observed_at"]
        bad = client.post(f"{API}/travel-spaces/{space}/suggest", json={**body, "url": "javascript:alert(1)"}, headers=owner)
        assert bad.status_code == 422
        stranger = _login(client, "sug-stranger@travelos.test")
        assert client.post(f"{API}/travel-spaces/{space}/suggest", json=body, headers=stranger).status_code in (403, 404)


def test_space_reports_how_many_travellers_are_going():
    with TestClient(create_app()) as c:
        owner, guest = (_login(c, f"{n}-tc@t.test") for n in ("o", "g"))
        space = _trip(c, owner)

        def count():
            return next(s for s in c.get(f"{API}/travel-spaces", headers=owner).json() if s["id"] == space)["travellers"]

        assert count() == 1  # solo
        _join(c, owner, space, guest, "viewer")  # one joined member
        assert count() == 2
        c.post(f"{API}/travel-spaces/{space}/invites", json={"invitee_name": "Sam"}, headers=owner)  # one invited, not yet joined
        assert count() == 3
        assert c.get(f"{API}/travel-spaces/{space}", headers=owner).json()["travellers"] == 3
