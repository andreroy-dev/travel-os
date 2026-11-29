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
from app.models.entities import (  # noqa: E402
    Booking,
    BookingCategory,
    BookingSourceKind,
    EmailClassification,
    EmailRecord,
    ItineraryItem,
    User,
)
from app.services.ingest import InboundMessage, ingest_message  # noqa: E402

FLIGHT = (
    "Your trip to Vienna is booked",
    "Airline: Austrian Airlines\nBooking reference: ABC123\nPNR number ABC123\n"
    "Departure flight OS 872 from Delhi (DEL) to Vienna (VIE) on 12 Mar 2099.\nTotal price EUR 640.00",
)


def _login(client, email):
    r = client.post("/api/v1/auth/dev-login", json={"email": email, "display_name": "T"}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _user_id(email):
    with Session(get_engine()) as s:
        return s.scalar(select(User.id).where(User.email == email))


def _ingest(user_id, external_id, subject, body):
    with Session(get_engine()) as s:
        result = ingest_message(
            s,
            user_id,
            InboundMessage(
                external_id=external_id,
                subject=subject,
                body=body,
                source=BookingSourceKind.gmail,
                received_at=datetime.now(UTC),
            ),
        )
        s.commit()
        return result


def test_unfiled_booking_notifies_and_adds_with_one_tap():
    with TestClient(create_app()) as client:
        h = _login(client, "pending-a@travelos.test")
        uid = _user_id("pending-a@travelos.test")
        result = _ingest(uid, "gmail:p1", *FLIGHT)
        assert result.status == "imported"

        notes = client.get("/api/v1/notifications", headers=h).json()
        assert any(n["kind"] == "booking_pending" for n in notes)

        pending = client.get("/api/v1/bookings/pending", headers=h).json()
        assert len(pending) == 1 and pending[0]["travel_space_id"] is None

        filed = client.post(
            f"/api/v1/bookings/{pending[0]['id']}/add-to-itinerary", json={}, headers=h
        ).json()
        assert filed["created_space"] is True
        assert client.get("/api/v1/bookings/pending", headers=h).json() == []
        notes = client.get("/api/v1/notifications", headers=h).json()
        assert all(n["read_at"] for n in notes if n["kind"] == "booking_pending")
        with Session(get_engine()) as s:
            item = s.scalar(select(ItineraryItem).where(ItineraryItem.booking_id == uuid.UUID(pending[0]["id"])))
            assert str(item.travel_space_id) == filed["travel_space_id"]


def test_dismiss_removes_from_pending():
    with TestClient(create_app()) as client:
        h = _login(client, "pending-b@travelos.test")
        uid = _user_id("pending-b@travelos.test")
        _ingest(uid, "gmail:p2", *FLIGHT)
        pending = client.get("/api/v1/bookings/pending", headers=h).json()
        assert client.post(f"/api/v1/bookings/{pending[0]['id']}/dismiss-pending", headers=h).status_code == 204
        assert client.get("/api/v1/bookings/pending", headers=h).json() == []


def test_add_all_groups_nearby_bookings_into_one_trip():
    with TestClient(create_app()) as client:
        h = _login(client, "pending-c@travelos.test")
        uid = _user_id("pending-c@travelos.test")
        _ingest(uid, "gmail:p3", *FLIGHT)
        back = FLIGHT[1].replace("ABC123", "XYZ789").replace("12 Mar 2099", "20 Mar 2099")
        _ingest(uid, "gmail:p4", "Your flight home is booked", back)
        filed = client.post("/api/v1/bookings/pending/add-all", headers=h).json()
        assert len(filed) == 2
        assert len({f["travel_space_id"] for f in filed}) == 1


def test_skipped_mail_is_read_again_when_rules_catch_it():
    with TestClient(create_app()) as client:
        _login(client, "pending-d@travelos.test")
        uid = _user_id("pending-d@travelos.test")
        with Session(get_engine()) as s:
            s.add(
                EmailRecord(
                    user_id=uid,
                    external_id="gmail:old",
                    subject=FLIGHT[0],
                    classification=EmailClassification.ignored,
                )
            )
            s.commit()
        result = _ingest(uid, "gmail:old", *FLIGHT)
        assert result.status == "imported"
        with Session(get_engine()) as s:
            assert s.scalar(select(Booking).where(Booking.user_id == uid, Booking.category == BookingCategory.flight))
