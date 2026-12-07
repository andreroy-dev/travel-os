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


def test_trip_suggestion_is_named_by_the_user_and_files_its_bookings():
    with TestClient(create_app()) as client:
        h = _login(client, "suggest-a@travelos.test")
        uid = _user_id("suggest-a@travelos.test")
        _ingest(uid, "gmail:s1", *FLIGHT)
        back = FLIGHT[1].replace("ABC123", "XYZ789").replace("12 Mar 2099", "20 Mar 2099")
        _ingest(uid, "gmail:s2", "Your flight home is booked", back)

        suggestions = client.get("/api/v1/trips/suggestions", headers=h).json()
        assert len(suggestions) == 1
        trip = suggestions[0]
        assert trip["booking_count"] == 2
        assert trip["start_date"] == "2099-03-12" and trip["end_date"] == "2099-03-20"
        assert trip["suggested_title"]

        made = client.post(
            "/api/v1/trips/suggestions/accept",
            json={"booking_ids": trip["booking_ids"], "title": "Vienna with Sam"},
            headers=h,
        )
        assert made.status_code == 201
        assert {f["travel_space_title"] for f in made.json()} == {"Vienna with Sam"}
        assert client.get("/api/v1/trips/suggestions", headers=h).json() == []
        assert client.get("/api/v1/bookings/pending", headers=h).json() == []
        spaces = client.get("/api/v1/travel-spaces", headers=h).json()
        assert [s["title"] for s in spaces] == ["Vienna with Sam"]
        assert spaces[0]["start_date"] == "2099-03-12"


def test_accepting_someone_elses_or_filed_bookings_is_refused():
    with TestClient(create_app()) as client:
        h1 = _login(client, "suggest-b@travelos.test")
        h2 = _login(client, "suggest-c@travelos.test")
        _ingest(_user_id("suggest-b@travelos.test"), "gmail:s3", *FLIGHT)
        ids = client.get("/api/v1/trips/suggestions", headers=h1).json()[0]["booking_ids"]
        refused = client.post(
            "/api/v1/trips/suggestions/accept", json={"booking_ids": ids, "title": "Mine"}, headers=h2
        )
        assert refused.status_code == 409
        assert client.get("/api/v1/trips/suggestions", headers=h1).json() != []


def test_space_can_be_created_with_only_a_name_or_an_approximate_month():
    with TestClient(create_app()) as client:
        h = _login(client, "suggest-d@travelos.test")
        a = client.post("/api/v1/travel-spaces", json={"title": "Someday"}, headers=h)
        assert a.status_code == 201 and a.json()["start_date"] is None
        b = client.post(
            "/api/v1/travel-spaces", json={"title": "Maybe June", "approx_month": "2099-06"}, headers=h
        )
        assert b.json()["approx_month"] == "2099-06"
        bad = client.post(
            "/api/v1/travel-spaces", json={"title": "x", "approx_month": "June"}, headers=h
        )
        assert bad.status_code == 422
        dated = client.post(
            "/api/v1/travel-spaces",
            json={"title": "Dated", "start_date": "2099-07-01", "approx_month": "2099-06"},
            headers=h,
        )
        assert dated.json()["approx_month"] is None


def test_pending_booking_records_party_size_and_whether_more_bookings_are_needed():
    from tests.test_trip_members import _setup

    with TestClient(create_app()) as client:
        h, emails, sid = _setup(client, "pend-party")
        owner = h["owner"]
        everyone = {str(_user_id(emails[r])) for r in ("owner", "editor", "contrib", "viewer")}
        made = client.post(
            "/api/v1/bookings",
            json={"category": "flight", "provider": "Air One", "starts_at": "2099-03-12T08:00:00Z",
                  "details": {"passengers": ["A", "B"]}},
            headers=owner,
        )
        bid = made.json()["id"]
        row = next(r for r in client.get("/api/v1/bookings/pending", headers=owner).json() if r["id"] == bid)
        assert row["party_size"] == 2
        # a second booking: filed for everyone, so nothing more is needed
        other = client.post(
            "/api/v1/bookings",
            json={"category": "accommodation", "provider": "Hotel", "starts_at": "2099-03-12T14:00:00Z"},
            headers=owner,
        ).json()["id"]
        filed = client.post(
            f"/api/v1/bookings/{other}/add-to-itinerary",
            json={"travel_space_id": sid, "for_everyone": True},
            headers=owner,
        ).json()
        assert filed["trip_size"] == 4 and filed["party_size"] == 4 and filed["needs_more_bookings"] is False
        assert set(client.get(f"/api/v1/bookings/{other}", headers=owner).json()["traveller_ids"]) == everyone
        # filed for two of four people: another booking is needed
        some = [str(_user_id(emails[r])) for r in ("owner", "editor")]
        filed = client.post(
            f"/api/v1/bookings/{bid}/add-to-itinerary",
            json={"travel_space_id": sid, "traveller_ids": some},
            headers=owner,
        ).json()
        assert filed["party_size"] == 2 and filed["needs_more_bookings"] is True
