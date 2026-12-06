import os
import tempfile
from datetime import UTC, date, datetime, timedelta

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
    TravelSpace,
    TravelSpaceStatus,
    User,
)
from app.services.pending import (  # noqa: E402
    create_space_for,
    file_booking,
    review_questions,
)
from app.services.space_status import roll_status  # noqa: E402

API = "/api/v1"
TODAY = date(2026, 12, 2)


def _at(d: date) -> datetime:
    return datetime(d.year, d.month, d.day, 10, tzinfo=UTC)


def _space(status, start, end):
    return TravelSpace(title="T", status=status, start_date=start, end_date=end)


def test_past_upcoming_trip_rolls_to_completed():
    space = _space(TravelSpaceStatus.upcoming, date(2026, 10, 16), date(2026, 10, 20))
    assert roll_status(space, TODAY) is True
    assert space.status == TravelSpaceStatus.completed


def test_upcoming_trip_covering_today_becomes_active():
    space = _space(TravelSpaceStatus.upcoming, TODAY - timedelta(days=1), TODAY + timedelta(days=3))
    assert roll_status(space, TODAY) is True
    assert space.status == TravelSpaceStatus.active


def test_traveller_choices_stay_put():
    done = _space(TravelSpaceStatus.completed, date(2026, 10, 16), date(2026, 10, 20))
    assert roll_status(done, TODAY) is False and done.status == TravelSpaceStatus.completed
    paused = _space(TravelSpaceStatus.paused, TODAY - timedelta(days=1), TODAY + timedelta(days=3))
    assert roll_status(paused, TODAY) is False and paused.status == TravelSpaceStatus.paused
    early = _space(TravelSpaceStatus.active, TODAY + timedelta(days=2), TODAY + timedelta(days=5))
    assert roll_status(early, TODAY) is False and early.status == TravelSpaceStatus.active


def test_planning_trip_turns_active_on_day_one():
    space = _space(TravelSpaceStatus.planning, TODAY + timedelta(days=7), TODAY + timedelta(days=12))
    assert roll_status(space, TODAY) is False and space.status == TravelSpaceStatus.planning
    assert roll_status(space, TODAY + timedelta(days=7)) is True and space.status == TravelSpaceStatus.active
    undated = _space(TravelSpaceStatus.planning, None, None)
    assert roll_status(undated, TODAY) is False


def test_review_questions_flag_past_and_long_bookings():
    past = Booking(starts_at=_at(date(2026, 10, 16)), ends_at=_at(date(2026, 10, 18)))
    assert any("in the past" in q for q in review_questions(past, TODAY))
    long = Booking(starts_at=_at(TODAY + timedelta(days=5)), ends_at=_at(TODAY + timedelta(days=171)))
    assert any("166 nights" in q for q in review_questions(long, TODAY))
    undated = Booking(starts_at=None)
    assert review_questions(undated, TODAY) == ["We couldn't read a date. When is this?"]
    fine = Booking(starts_at=_at(TODAY + timedelta(days=5)), ends_at=_at(TODAY + timedelta(days=8)))
    assert review_questions(fine, TODAY) == []


def _user(s: Session, email: str) -> User:
    user = User(email=email, display_name="S")
    s.add(user)
    s.flush()
    return user


def _booking(s, user, start, end, place="Lisbon"):
    b = Booking(
        user_id=user.id,
        category=BookingCategory.accommodation,
        provider="Hotel",
        source=BookingSourceKind.gmail,
        starts_at=_at(start),
        ends_at=_at(end),
        location_label=place,
    )
    s.add(b)
    s.flush()
    return b


def test_trip_from_past_booking_is_completed_and_long_span_ignored():
    with TestClient(create_app()):
        with Session(get_engine()) as s:
            user = _user(s, "sync-a@travelos.test")
            today = datetime.now(UTC).date()
            past = _booking(s, user, today - timedelta(days=47), today - timedelta(days=44))
            space = create_space_for(s, user.id, past)
            assert space.status == TravelSpaceStatus.completed
            bad = _booking(s, user, today + timedelta(days=10), today + timedelta(days=176))
            trip = create_space_for(s, user.id, bad)
            assert trip.status == TravelSpaceStatus.planning
            assert trip.end_date == trip.start_date  # the 166-night end date is not trusted
            s.rollback()


def test_filing_a_far_booking_does_not_stretch_a_trip():
    with TestClient(create_app()):
        with Session(get_engine()) as s:
            user = _user(s, "sync-b@travelos.test")
            today = datetime.now(UTC).date()
            first = _booking(s, user, today + timedelta(days=10), today + timedelta(days=14))
            space = create_space_for(s, user.id, first)
            file_booking(s, user.id, first, space)
            far = _booking(s, user, today + timedelta(days=12), today + timedelta(days=200))
            file_booking(s, user.id, far, space)
            assert (space.end_date - space.start_date).days <= 45
            s.rollback()


def test_dashboard_rolls_stale_trip_and_pending_has_questions():
    with TestClient(create_app()) as c:
        r = c.post(f"{API}/auth/dev-login", json={"email": "sync-c@travelos.test", "display_name": "C"})
        h = {"Authorization": f"Bearer {r.json()['access_token']}"}
        today = datetime.now(UTC).date()
        with Session(get_engine()) as s:
            user = s.scalar(select(User).where(User.email == "sync-c@travelos.test"))
            stale = TravelSpace(
                user_id=user.id,
                title="Old trip",
                status=TravelSpaceStatus.upcoming,
                start_date=today - timedelta(days=47),
                end_date=today - timedelta(days=40),
            )
            s.add(stale)
            _booking(s, user, today + timedelta(days=3), today + timedelta(days=169))
            s.commit()
            stale_id = str(stale.id)
        c.get(f"{API}/dashboard", headers=h)
        spaces = c.get(f"{API}/travel-spaces", headers=h).json()
        assert all(sp["status"] != "upcoming" for sp in spaces if sp["id"] == stale_id)
        pending = c.get(f"{API}/bookings/pending", headers=h).json()
        assert pending and any("166 nights" in q for q in pending[0]["questions"])
