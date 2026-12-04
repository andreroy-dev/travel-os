"""One-way calendar export of a trip as an .ics file (wireframe J8). Nothing is read back from the calendar."""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import ItineraryItem, TravelSpace


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _utc(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def _day(value: date) -> str:
    return value.strftime("%Y%m%d")


def _fold(line: str) -> list[str]:
    """RFC 5545 asks for lines of at most 75 octets; continuation lines start with a space."""
    raw = line.encode()
    if len(raw) <= 75:
        return [line]
    out, current = [], b""
    for char in line:
        piece = char.encode()
        if len(current) + len(piece) > (75 if not out else 74):
            out.append(current.decode())
            current = b""
        current += piece
    out.append(current.decode())
    return [out[0]] + [" " + chunk for chunk in out[1:]]


def trip_calendar(session: Session, space: TravelSpace, now: datetime | None = None) -> str:
    stamp = _utc(now or datetime.now(UTC))
    items = session.scalars(
        select(ItineraryItem)
        .where(ItineraryItem.travel_space_id == space.id)
        .order_by(ItineraryItem.starts_on, ItineraryItem.starts_at)
    ).all()
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Travel OS//Trip export//EN",
        "CALSCALE:GREGORIAN",
        f"X-WR-CALNAME:{_escape(space.title)}",
    ]
    for item in items:
        if item.starts_at is None and item.starts_on is None:
            continue
        lines += ["BEGIN:VEVENT", f"UID:{item.id}@travel-os", f"DTSTAMP:{stamp}"]
        if item.starts_at is not None:
            lines.append(f"DTSTART:{_utc(item.starts_at)}")
            end = item.ends_at or (item.starts_at + timedelta(hours=1))
            lines.append(f"DTEND:{_utc(end)}")
        else:
            lines.append(f"DTSTART;VALUE=DATE:{_day(item.starts_on)}")
            # An all-day event ends the day after its last day.
            lines.append(f"DTEND;VALUE=DATE:{_day((item.ends_on or item.starts_on) + timedelta(days=1))}")
        lines.append(f"SUMMARY:{_escape(item.title)}")
        if item.location_label:
            lines.append(f"LOCATION:{_escape(item.location_label)}")
        lines.append(f"STATUS:{'CONFIRMED' if item.status.value != 'planned' else 'TENTATIVE'}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    folded = [piece for line in lines for piece in _fold(line)]
    return "\r\n".join(folded) + "\r\n"
