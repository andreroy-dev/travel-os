"""Re-read imported bookings in the local time of the place they happen.

Before zones were stored, an imported booking kept the email's wall-clock time
labelled as UTC. This finds each end's zone from the booking's details and
turns those wall-clock times into real UTC instants. Manual bookings are left
alone: the app sent real instants for those.

    uv run python -m app.jobs.backfill_timezones --dry-run
    uv run python -m app.jobs.backfill_timezones
"""

import argparse

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_engine
from app.models.entities import Booking, BookingSourceKind
from app.services.itinerary_sync import sync_booking_itinerary
from app.services.timezones import localize, zones_for_booking

IMPORTED = (
    BookingSourceKind.gmail,
    BookingSourceKind.forward,
    BookingSourceKind.upload,
    BookingSourceKind.screenshot,
)


def backfill(session: Session, dry_run: bool = False) -> tuple[int, int]:
    """Returns (bookings updated, bookings whose zone is still unknown)."""
    bookings = session.scalars(
        select(Booking).where(Booking.timezone.is_(None), Booking.source.in_(IMPORTED))
    ).all()
    updated = unknown = 0
    for booking in bookings:
        start, end = zones_for_booking(
            booking.category.value, booking.details, booking.location_label
        )
        if not start:
            unknown += 1
            continue
        new_start = localize(booking.starts_at, start)
        new_end = localize(booking.ends_at, end)
        print(
            f"{booking.id} {booking.provider}: {start} → {end}; {booking.starts_at} → {new_start}"
        )
        updated += 1
        if dry_run:
            continue
        booking.timezone, booking.end_timezone = start, end
        booking.starts_at, booking.ends_at = new_start, new_end
        sync_booking_itinerary(session, booking)
    if not dry_run:
        session.commit()
    return updated, unknown


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--dry-run", action="store_true", help="print the changes without saving them"
    )
    args = parser.parse_args()
    with Session(get_engine()) as session:
        updated, unknown = backfill(session, dry_run=args.dry_run)
    verb = "Would update" if args.dry_run else "Updated"
    print(f"{verb} {updated} bookings; {unknown} still have no known zone.")


if __name__ == "__main__":
    main()
