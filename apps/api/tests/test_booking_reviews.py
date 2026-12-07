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
from app.models.entities import BookingSourceKind, TripMember, TripRole, User  # noqa: E402
from app.services.ingest import InboundMessage, ingest_message  # noqa: E402

FLIGHT = (
    "Your trip to Vienna is booked",
    "Airline: Austrian Airlines\nBooking reference: AB1234\nPNR number AB1234\n"
    "Departure flight OS 872 from Delhi (DEL) to Vienna (VIE) on 12 Mar 2099.\nTotal price EUR 640.00",
)
CANCELLED = (
    "Your booking has been cancelled",
    "Airline: Austrian Airlines\nBooking reference: AB1234\nYour reservation has been cancelled.",
)
RESCHEDULED = (
    "Your flight has been rescheduled",
    "Airline: Austrian Airlines\nBooking reference: AB1234\n"
    "Your flight OS 872 from Delhi (DEL) to Vienna (VIE) is rescheduled to 14 Mar 2099.",
)
UNKNOWN_CANCEL = (
    "Reservation cancelled",
    "Airline: Austrian Airlines\nBooking reference: ZZ9999\nYour reservation has been cancelled.",
)


def _login(client, email):
    r = client.post("/api/v1/auth/dev-login", json={"email": email, "display_name": email.split("@")[0]}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}


def _uid(email):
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


def _trip_with_flight(client, tag):
    """An owner's trip with the flight filed on it, plus an editor member."""
    owner, editor = f"owner-{tag}@travelos.test", f"editor-{tag}@travelos.test"
    h = {"owner": _login(client, owner), "editor": _login(client, editor)}
    sid = client.post("/api/v1/travel-spaces", json={"title": f"Vienna {tag}"}, headers=h["owner"]).json()["id"]
    with Session(get_engine()) as s:
        s.add(TripMember(travel_space_id=uuid.UUID(sid), user_id=_uid(editor), role=TripRole.editor))
        s.commit()
    result = _ingest(_uid(owner), f"gmail:{tag}:confirm", *FLIGHT)
    assert result.status == "imported"
    booking_id = str(result.booking_id)
    filed = client.post(
        f"/api/v1/bookings/{booking_id}/add-to-itinerary", json={"travel_space_id": sid, "for_everyone": True}, headers=h["owner"]
    )
    assert filed.status_code == 200
    return h, sid, booking_id, _uid(owner)


def _booking(client, headers, booking_id):
    return client.get(f"/api/v1/bookings/{booking_id}", headers=headers).json()


def test_cancellation_waits_for_a_decision_and_keep_leaves_the_booking():
    with TestClient(create_app()) as client:
        h, sid, booking_id, owner_id = _trip_with_flight(client, "rv1")
        result = _ingest(owner_id, "gmail:rv1:cancel", *CANCELLED)
        assert result.status == "needs_review"
        assert _booking(client, h["owner"], booking_id)["status"] == "confirmed"

        notes = client.get("/api/v1/notifications", headers=h["owner"]).json()
        assert any(n["kind"] == "booking_review" and "cancelled" in n["title"] for n in notes)

        reviews = client.get("/api/v1/reviews", headers=h["owner"]).json()
        assert len(reviews) == 1
        review = reviews[0]
        assert review["kind"] == "cancellation" and review["match"] == "strong"
        assert review["booking_id"] == booking_id and review["can_decide"] is True

        # The same email again is not a second prompt.
        assert _ingest(owner_id, "gmail:rv1:cancel", *CANCELLED).status == "duplicate"

        kept = client.post(f"/api/v1/reviews/{review['id']}/keep", headers=h["owner"])
        assert kept.status_code == 200 and kept.json()["status"] == "kept"
        assert _booking(client, h["owner"], booking_id)["status"] == "confirmed"
        assert client.get("/api/v1/reviews", headers=h["owner"]).json() == []
        again = client.post(f"/api/v1/reviews/{review['id']}/apply", json={}, headers=h["owner"])
        assert again.status_code == 409


def test_members_see_but_only_the_owner_decides_and_linked_costs_follow():
    with TestClient(create_app()) as client:
        h, sid, booking_id, owner_id = _trip_with_flight(client, "rv2")
        expense = client.post(
            f"/api/v1/travel-spaces/{sid}/ledger/expenses",
            json={"name": "Flight", "category": "transport", "amount": "640.00", "currency": "EUR", "spent_on": "2099-03-12",
                  "booking_id": booking_id},
            headers=h["owner"],
        )
        assert expense.status_code == 201, expense.text
        _ingest(owner_id, "gmail:rv2:cancel", *CANCELLED)

        seen = client.get("/api/v1/reviews", headers=h["editor"]).json()
        assert len(seen) == 1 and seen[0]["can_decide"] is False and seen[0]["linked_expenses"] == 1
        refused = client.post(f"/api/v1/reviews/{seen[0]['id']}/apply", json={}, headers=h["editor"])
        assert refused.status_code == 403

        stranger = _login(client, "stranger-rv2@travelos.test")
        assert client.post(f"/api/v1/reviews/{seen[0]['id']}/keep", headers=stranger).status_code == 404

        applied = client.post(
            f"/api/v1/reviews/{seen[0]['id']}/apply", json={"expense": "refund_pending"}, headers=h["owner"]
        )
        assert applied.status_code == 200, applied.text
        assert _booking(client, h["owner"], booking_id)["status"] == "cancelled"
        ledger = client.get(f"/api/v1/travel-spaces/{sid}/ledger", headers=h["owner"]).json()
        row = next(e for e in ledger["expenses"] if e["name"] == "Flight")
        assert row["refund_pending"] is True and row["booking_id"] == booking_id

        # The editor hears about it.
        notes = client.get("/api/v1/notifications", headers=h["editor"]).json()
        assert any(n["kind"] == "booking_review" and "cancelled" in n["title"] for n in notes)
        # A second cancellation email for a booking already cancelled asks nothing.
        assert _ingest(owner_id, "gmail:rv2:cancel-again", *CANCELLED).status == "duplicate"


def test_removing_linked_costs():
    with TestClient(create_app()) as client:
        h, sid, booking_id, owner_id = _trip_with_flight(client, "rv3")
        client.post(
            f"/api/v1/travel-spaces/{sid}/ledger/expenses",
            json={"name": "Flight", "category": "transport", "amount": "640.00", "currency": "EUR", "spent_on": "2099-03-12",
                  "booking_id": booking_id},
            headers=h["owner"],
        )
        _ingest(owner_id, "gmail:rv3:cancel", *CANCELLED)
        review = client.get("/api/v1/reviews", headers=h["owner"]).json()[0]
        client.post(f"/api/v1/reviews/{review['id']}/apply", json={"expense": "remove"}, headers=h["owner"])
        ledger = client.get(f"/api/v1/travel-spaces/{sid}/ledger", headers=h["owner"]).json()
        assert not any(e["name"] == "Flight" for e in ledger["expenses"])


def test_change_shows_old_and_new_then_applies():
    with TestClient(create_app()) as client:
        h, sid, booking_id, owner_id = _trip_with_flight(client, "rv4")
        before = _booking(client, h["owner"], booking_id)
        result = _ingest(owner_id, "gmail:rv4:change", *RESCHEDULED)
        assert result.status == "needs_review"
        assert _booking(client, h["owner"], booking_id)["starts_at"] == before["starts_at"]

        review = client.get("/api/v1/reviews", headers=h["owner"]).json()[0]
        assert review["kind"] == "modification"
        start = next(c for c in review["changes"] if c["field"] == "starts_at")
        assert "12 Mar 2099" in start["old"] and "14 Mar 2099" in start["new"]

        client.post(f"/api/v1/reviews/{review['id']}/apply", json={}, headers=h["owner"])
        after = _booking(client, h["owner"], booking_id)
        assert after["status"] == "modified" and after["starts_at"].startswith("2099-03-13T18:30")  # 14 Mar, 00:00 in Delhi


def test_unmatched_email_lets_the_traveller_pick_the_booking():
    with TestClient(create_app()) as client:
        h, sid, booking_id, owner_id = _trip_with_flight(client, "rv5")
        assert _ingest(owner_id, "gmail:rv5:unknown", *UNKNOWN_CANCEL).status == "needs_review"
        review = client.get("/api/v1/reviews", headers=h["owner"]).json()[0]
        assert review["match"] == "none" and review["booking_id"] is None
        # Members of the trip do not see an unmatched review.
        assert client.get("/api/v1/reviews", headers=h["editor"]).json() == []
        blocked = client.post(f"/api/v1/reviews/{review['id']}/apply", json={}, headers=h["owner"])
        assert blocked.status_code == 422

        picked = client.post(
            f"/api/v1/reviews/{review['id']}/match", json={"booking_id": booking_id}, headers=h["owner"]
        ).json()
        assert picked["match"] == "picked" and picked["travel_space_id"] == sid
        client.post(f"/api/v1/reviews/{review['id']}/apply", json={}, headers=h["owner"])
        assert _booking(client, h["owner"], booking_id)["status"] == "cancelled"
