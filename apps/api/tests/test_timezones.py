import os
import tempfile
from datetime import UTC, date, datetime

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import get_engine  # noqa: E402
from app.jobs.backfill_timezones import backfill  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.entities import (  # noqa: E402
    Booking,
    BookingCategory,
    BookingSourceKind,
    ItineraryItem,
    User,
)
from app.services.ingest import InboundMessage, ingest_message  # noqa: E402
from app.services.timezones import (  # noqa: E402
    local_date,
    localize,
    zone_for_iata,
    zone_for_place,
    zones_for_booking,
)


def wall(*args):
    return datetime(*args, tzinfo=UTC)


def test_iata_and_place_lookups():
    assert zone_for_iata("lhr") == "Europe/London"
    assert zone_for_iata("KTM") == "Asia/Kathmandu"
    assert zone_for_iata("ZZZ") is None
    assert zone_for_place("Hotel Lisboa Plaza, Lisbon, Portugal") == "Europe/Lisbon"
    assert zone_for_place("Heathrow (LHR)") == "Europe/London"
    assert zone_for_place("Somewhere Nice") is None


def test_india_half_hour_and_nepal_quarter_hour():
    assert localize(wall(2099, 3, 12, 9, 0), "Asia/Kolkata") == wall(2099, 3, 12, 3, 30)
    assert localize(wall(2099, 3, 12, 9, 0), "Asia/Kathmandu") == wall(2099, 3, 12, 3, 15)


def test_daylight_saving_week():
    # London moves to BST on the last Sunday of March.
    before = localize(wall(2026, 3, 28, 12, 0), "Europe/London")
    after = localize(wall(2026, 3, 30, 12, 0), "Europe/London")
    assert before.hour == 12 and after.hour == 11


def test_unknown_zone_keeps_wall_clock():
    moment = wall(2099, 1, 1, 22, 0)
    assert localize(moment, None) == moment
    assert localize(moment, "Not/AZone") == moment
    assert local_date(moment, None) == date(2099, 1, 1)


def test_overnight_flight_lands_next_local_day():
    start, end = zones_for_booking(
        "flight", {"origin_code": "LHR", "destination_code": "JFK"}, None
    )
    assert (start, end) == ("Europe/London", "America/New_York")
    departs = localize(wall(2099, 6, 1, 21, 30), start)  # 20:30 UTC
    arrives = localize(wall(2099, 6, 2, 0, 30), end)  # 04:30 UTC, 7h later
    assert (arrives - departs).total_seconds() == 8 * 3600
    assert local_date(arrives, end) == date(2099, 6, 2)
    # Late evening in Delhi is still the same day locally, though UTC says otherwise.
    late = localize(wall(2099, 6, 1, 23, 0), "Asia/Kolkata")
    assert late.date() == date(2099, 6, 1) and local_date(late, "Asia/Kolkata") == date(2099, 6, 1)
    early = localize(wall(2099, 6, 2, 2, 0), "Asia/Kolkata")
    assert early.date() == date(2099, 6, 1) and local_date(early, "Asia/Kolkata") == date(
        2099, 6, 2
    )


def _user(session, email):
    user = session.scalar(select(User).where(User.email == email))
    return user


def test_imported_flight_is_stored_as_utc_with_both_zones():
    with TestClient(create_app()) as client:
        client.post("/api/v1/auth/dev-login", json={"email": "tz@example.com", "display_name": "T"})
    with Session(get_engine()) as s:
        user = _user(s, "tz@example.com")
        ingest_message(
            s,
            user.id,
            InboundMessage(
                external_id="tz-1",
                subject="Your trip to Vienna is booked",
                body=(
                    "Airline: Austrian Airlines\nBooking reference: TZQ123\n"
                    "Departure flight OS 872 from Delhi (DEL) to Vienna (VIE) on 12 Mar 2099.\n"
                    "Total price EUR 640.00"
                ),
                source=BookingSourceKind.gmail,
                received_at=datetime.now(UTC),
            ),
        )
        s.commit()
        booking = s.scalar(select(Booking).where(Booking.user_id == user.id))
        assert booking.timezone == "Asia/Kolkata"
        # Midnight in Delhi is 18:30 UTC the day before; the trip day stays local.
        assert booking.starts_at.replace(tzinfo=UTC) == wall(2099, 3, 11, 18, 30)
        assert booking.end_timezone == "Europe/Vienna"
        assert booking.start_day == date(2099, 3, 12)
        item = s.scalar(select(ItineraryItem).where(ItineraryItem.booking_id == booking.id))
        assert item.starts_on == date(2099, 3, 12)
        assert item.end_timezone == "Europe/Vienna"


def test_backfill_rereads_old_imports_and_skips_manual():
    with TestClient(create_app()) as client:
        client.post("/api/v1/auth/dev-login", json={"email": "bf@example.com", "display_name": "T"})
    with Session(get_engine()) as s:
        user = _user(s, "bf@example.com")
        old = Booking(
            user_id=user.id,
            category=BookingCategory.flight,
            provider="Old Air",
            source=BookingSourceKind.gmail,
            starts_at=wall(2099, 5, 1, 9, 0),
            details={"origin_code": "KTM", "destination_code": "DEL"},
        )
        manual = Booking(
            user_id=user.id,
            category=BookingCategory.flight,
            provider="Typed Air",
            source=BookingSourceKind.manual,
            starts_at=wall(2099, 5, 1, 9, 0),
            details={"origin_code": "KTM"},
        )
        s.add_all([old, manual])
        s.commit()
        assert backfill(s, dry_run=True)[0] >= 1
        s.refresh(old)
        assert old.timezone is None
        backfill(s)
        s.refresh(old)
        s.refresh(manual)
        assert old.timezone == "Asia/Kathmandu" and old.end_timezone == "Asia/Kolkata"
        assert old.starts_at.replace(tzinfo=UTC) == wall(2099, 5, 1, 3, 15)
        assert manual.timezone is None
        assert manual.starts_at.replace(tzinfo=UTC) == wall(2099, 5, 1, 9, 0)
