"""Remove trip media once a Trip Pass's download window has closed.

Members have `TRIP_MEDIA_GRACE_DAYS` (30) after a pass ends to download everything. After that, for each
person whose stored media is over their own plan's storage, the newest files on that trip are removed until
they fit. Nobody on Memory Keeper or Premium loses anything they have room for. Dry run by default.

    python -m app.jobs.expire_trip_media            # list what would go
    python -m app.jobs.expire_trip_media --apply    # remove it
"""

import argparse

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_engine
from app.models.memories import TripPass
from app.services import photo_files, plans


def expire(session: Session, apply: bool = False) -> tuple[int, int]:
    """Returns (files, bytes) removed, or that would be removed when not applying."""
    files = size = 0
    for space_id in session.scalars(select(TripPass.travel_space_id)).all():
        for photo in plans.trip_media_to_remove(session, space_id):
            files += 1
            size += photo.file_size
            if apply:
                photo_files.delete(photo.file_key, photo.thumb_key)
                session.delete(photo)
    if apply:
        session.commit()
    return files, size


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="Actually remove the files.")
    args = parser.parse_args()
    with Session(get_engine()) as session:
        files, size = expire(session, apply=args.apply)
    print(f"{'Removed' if args.apply else 'Would remove'} {files} files, {size / 1024**2:.1f} MB.")


if __name__ == "__main__":
    main()
