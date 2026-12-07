import os
import tempfile
import uuid
from datetime import datetime

os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from sqlalchemy import create_engine, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.models.entities import (  # noqa: E402
    Base,
    Booking,
    BookingCategory,
    BookingSourceKind,
    EmailClassification,
    User,
)
from app.services.booking_details import TRAVEL_CATEGORIES, field_catalog, rekind_details  # noqa: E402
from app.services.extraction import extract_booking  # noqa: E402
from app.services.ingest import InboundMessage, ingest_message  # noqa: E402

BUS_SUBJECT = "MakeMyTrip bus e-ticket for booking id -NU2114212040428"
BUS_BODY = """Your bus ticket is confirmed
Booking ID: -NU2114212040428
Operator: Shri Abinesh Roadways Ticket Number: TK88123 (Operator PNR: 55120)
Bangalore to Chennai
Journey Date: 09 Dec'26
Boarding Point: Majestic Bus Stand, Boarding Time: 10:30 PM
Dropping Point: Koyambedu, Dropping Time: 05:45 AM
Seat No: L4, U4
Bus Type: A/C Sleeper (2+1)
Cancellation policy: free cancellation before 08 Dec 2026 10:30 PM
Total fare: INR 1,450
"""


def _session() -> tuple[Session, uuid.UUID]:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    session = Session(engine)
    user = User(email="t@example.com", display_name="T")
    session.add(user)
    session.commit()
    return session, user.id


def test_makemytrip_bus_ticket_is_a_bus_not_a_flight():
    b = extract_booking(BUS_SUBJECT, BUS_BODY, EmailClassification.confirmation)
    assert b.category == BookingCategory.bus
    assert b.confirmation_reference == "NU2114212040428"
    assert b.provider == "Shri Abinesh Roadways" or (b.details or {}).get("operator") == "Shri Abinesh Roadways"
    details = b.details or {}
    assert "flight_number" not in details
    assert "PM05" not in str(details)
    assert b.starts_at.replace(tzinfo=None) == datetime(2026, 12, 9, 22, 30)
    # Overnight: arrives the next morning.
    assert b.ends_at.replace(tzinfo=None) == datetime(2026, 12, 10, 5, 45)


def test_arrival_time_before_departure_rolls_to_next_day():
    body = "Bus ticket\nJourney Date: 14 Jan 2027\nDeparture: 23:15\nArrival: 06:00\n"
    b = extract_booking("Your bus booking", body, EmailClassification.confirmation)
    assert b.category == BookingCategory.bus
    assert b.starts_at.replace(tzinfo=None) == datetime(2027, 1, 14, 23, 15)
    assert b.ends_at.replace(tzinfo=None) == datetime(2027, 1, 15, 6, 0)


def test_train_and_ferry_are_recognised():
    train = extract_booking("IRCTC train e-ticket", "PNR 4512\nTrain No: 12658\nDate of Journey: 03 Feb 2027", EmailClassification.confirmation)
    assert train.category == BookingCategory.train
    ferry = extract_booking("Your ferry booking", "Ferry crossing Dover to Calais\nDeparture date: 3 March 2027", EmailClassification.confirmation)
    assert ferry.category == BookingCategory.ferry


def test_flight_is_still_a_flight():
    body = "Your flight booking\nAirline: IndiGo\nFlight 6E 512 from BLR to DEL\nDeparture: 12 March 2027 06:10\nPNR: X7YQ2P"
    b = extract_booking("IndiGo flight booking confirmation", body, EmailClassification.confirmation)
    assert b.category == BookingCategory.flight


def test_invoice_does_not_move_the_ticket_dates_or_type():
    session, uid = _session()
    ingest_message(session, uid, InboundMessage("g-1", BUS_SUBJECT, BUS_BODY, BookingSourceKind.gmail))
    invoice = "Invoice\nBooking ID: NU2114212040428\nInvoice date: 05 Dec 2026\nAmount paid: INR 1,450"
    ingest_message(session, uid, InboundMessage("g-2", "MakeMyTrip invoice for your booking", invoice, BookingSourceKind.gmail))
    session.commit()
    bookings = list(session.scalars(select(Booking)))
    assert len(bookings) == 1
    booking = bookings[0]
    assert booking.category == BookingCategory.bus
    assert booking.starts_at.replace(tzinfo=None).date().isoformat() == "2026-12-09"
    assert booking.ends_at.replace(tzinfo=None) > booking.starts_at.replace(tzinfo=None)


def test_changing_type_drops_flight_only_details():
    details = {"flight_number": "PM05", "airline": "Shri Abinesh Roadways", "origin": "Bangalore", "segments": [{"flight_number": "PM05"}]}
    result = rekind_details("flight", "bus", details)
    assert result == {"operator": "Shri Abinesh Roadways", "origin": "Bangalore"}


def test_catalog_groups_travel_kinds():
    groups = {row["category"]: row["group"] for row in field_catalog()}
    assert {c for c, g in groups.items() if g == "travel"} == set(TRAVEL_CATEGORIES)
    assert groups["accommodation"] == "accommodation"


def test_forwarded_ticket_with_bold_asterisks():
    body = (
        "---------- Forwarded message ---------\n"
        "*Your bus ticket is confirmed*\n"
        "Booking ID: *-NU2114212040428*\n"
        "* Shri Abinesh Roadways *Ticket Number: TK88123 (Operator PNR: 55120)\n"
        "Journey Date: *09 Dec'26*\n"
        "Boarding Point: Majestic, Boarding Time: *09:30 PM*\n"
        "Dropping Point: Mapusa, Dropping Time: *08:00 AM*\n"
    )
    b = extract_booking("Fwd: " + BUS_SUBJECT, body, EmailClassification.confirmation)
    assert b.category == BookingCategory.bus
    assert b.confirmation_reference == "NU2114212040428"
    assert (b.details or {}).get("operator") == "Shri Abinesh Roadways"
    assert b.starts_at.replace(tzinfo=None) == datetime(2026, 12, 9, 21, 30)
    assert b.ends_at.replace(tzinfo=None) == datetime(2026, 12, 10, 8, 0)


def test_bus_seats_are_read_and_fill_the_seat_list():
    b = extract_booking(BUS_SUBJECT, BUS_BODY, EmailClassification.confirmation)
    assert b.details["seat"] == "L4, U4"
    assert b.seats == ["L4", "U4"]
    session, uid = _session()
    ingest_message(session, uid, InboundMessage("g-seat", BUS_SUBJECT, BUS_BODY, BookingSourceKind.gmail))
    session.commit()
    booking = session.scalars(select(Booking)).one()
    assert [s["seat"] for s in booking.seats] == ["L4", "U4"]


def test_train_berth_and_coach_seats_are_read():
    body = "IRCTC train e-ticket\nPNR 4512\nTrain No: 12658\nDate of Journey: 03 Feb 2027\nCoach/Berth: S4/23, S4/24\n"
    b = extract_booking("IRCTC train e-ticket", body, EmailClassification.confirmation)
    assert b.category == BookingCategory.train
    assert b.seats == ["S4/23", "S4/24"]
    euro = "Your train booking\nDeparture: 12 April 2027 08:01\nCoach: 7\nSeat: 64\nSeat: 65\n"
    t = extract_booking("Eurostar train ticket", euro, EmailClassification.confirmation)
    assert t.seats == ["64", "65"]
    assert t.details["carriage"] == "7"


def test_ferry_and_cruise_seats_are_read():
    ferry = extract_booking(
        "Your ferry booking",
        "Ferry crossing Dover to Calais\nDeparture date: 3 March 2027\nSeats: 112A and 112B\n",
        EmailClassification.confirmation,
    )
    assert ferry.category == BookingCategory.ferry
    assert ferry.seats == ["112A", "112B"]
    cruise = extract_booking(
        "Your cruise booking confirmation",
        "Cruise departs 10 May 2027\nShip: Aurora\nCabin: 8124\nSeat No: 14\n",
        EmailClassification.confirmation,
    )
    assert cruise.category == BookingCategory.cruise
    assert cruise.details["seat"] == "14"
    assert cruise.seats == ["14"]


def test_a_seat_count_is_not_a_seat():
    b = extract_booking("Your bus booking", "Bus ticket\nJourney Date: 14 Jan 2027\nNo. of Seats: 2\n", EmailClassification.confirmation)
    assert b.seats == []
    assert "seat" not in b.details
