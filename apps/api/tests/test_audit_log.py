import os
import tempfile
import uuid
from datetime import UTC, datetime

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import AuditLog, BookingSourceKind, TripMember, TripRole, User  # noqa: E402
from app.services.ingest import InboundMessage, ingest_message  # noqa: E402

API = "/api/v1"


def _login(client, email):
    r = client.post(f"{API}/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _uid(email):
    with Session(get_engine()) as s:
        return s.scalar(select(User.id).where(User.email == email))


def _entries(entity_id):
    with Session(get_engine()) as s:
        return [a.action for a in s.scalars(select(AuditLog).where(AuditLog.entity_id == uuid.UUID(entity_id)).order_by(AuditLog.created_at))]


def _trip(client, h):
    return client.post(f"{API}/travel-spaces", json={"title": "Audit trip", "kind": "holiday"}, headers=h).json()["id"]


def test_booking_writes_each_leave_one_entry():
    with TestClient(create_app()) as client:
        h = _login(client, "audit-a@travelos.test")
        space = _trip(client, h)
        b = client.post(
            f"{API}/bookings",
            json={"category": "accommodation", "provider": "Hotel X", "travel_space_id": space},
            headers=h,
        ).json()
        assert _entries(b["id"]) == ["created"]
        client.patch(f"{API}/bookings/{b['id']}", json={"provider": "Hotel Y"}, headers=h)
        assert _entries(b["id"]) == ["created", "updated"]
        client.patch(f"{API}/bookings/{b['id']}", json={"provider": "Hotel Y"}, headers=h)
        assert _entries(b["id"]) == ["created", "updated"]  # no change, no entry
        feed = client.get(f"{API}/travel-spaces/{space}/activity", headers=h).json()
        assert feed[0]["action"] == "updated" and feed[0]["actor_name"] == "audit-a"
        client.delete(f"{API}/bookings/{b['id']}", headers=h)
        assert _entries(b["id"]) == ["created", "updated", "deleted"]


def test_member_changes_are_recorded():
    with TestClient(create_app()) as client:
        owner = _login(client, "audit-o@travelos.test")
        _login(client, "audit-m@travelos.test")
        space = _trip(client, owner)
        mid = _uid("audit-m@travelos.test")
        with Session(get_engine()) as s:
            s.add(TripMember(travel_space_id=uuid.UUID(space), user_id=mid, role=TripRole.viewer))
            s.commit()
        client.patch(f"{API}/travel-spaces/{space}/members/{mid}", json={"role": "editor"}, headers=owner)
        client.delete(f"{API}/travel-spaces/{space}/members/{mid}", headers=owner)
        assert _entries(str(mid)) == ["role_changed", "removed"]


def test_pending_add_and_dismiss_are_recorded():
    flight = (
        "Your trip to Vienna is booked",
        "Airline: Austrian Airlines\nBooking reference: AUD123\nPNR number AUD123\n"
        "Departure flight OS 872 from Delhi (DEL) to Vienna (VIE) on 12 Mar 2099.\nTotal price EUR 640.00",
    )
    with TestClient(create_app()) as client:
        h = _login(client, "audit-p@travelos.test")
        uid = _uid("audit-p@travelos.test")
        with Session(get_engine()) as s:
            ingest_message(s, uid, InboundMessage(external_id="gmail:a1", subject=flight[0], body=flight[1], source=BookingSourceKind.gmail, received_at=datetime.now(UTC)))
            s.commit()
        pending = client.get(f"{API}/bookings/pending", headers=h).json()
        bid = pending[0]["id"]
        client.post(f"{API}/bookings/{bid}/add-to-itinerary", json={}, headers=h)
        assert _entries(bid) == ["filed"]
        client.post(f"{API}/bookings/{bid}/dismiss-pending", headers=h)
        assert _entries(bid) == ["filed", "dismissed"]
