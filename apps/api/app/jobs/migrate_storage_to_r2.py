"""Copy every stored file from Supabase Storage to Cloudflare R2.

Reads each file key the database knows about (wallet files, photo originals and previews), downloads the
object from the Supabase bucket and uploads the same bytes to R2 under the same key. Wallet files stay
encrypted exactly as they are. Keys already in R2 are skipped, so it is safe to run again. Nothing is
deleted from Supabase; remove the old bucket yourself once you have checked the copy.

Needs both the SUPABASE_* and R2_* settings. Dry run by default.

    python -m app.jobs.migrate_storage_to_r2            # list what would be copied
    python -m app.jobs.migrate_storage_to_r2 --apply    # copy it
"""

import argparse

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_engine
from app.models.memories import MemoryPhoto
from app.models.wallet import TravelDocument
from app.services import document_files, object_store

CONTENT_TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
                 ".heic": "image/heic", ".mp4": "video/mp4", ".mov": "video/quicktime"}


def stored_keys(session: Session) -> list[str]:
    keys: set[str] = set()
    for column in (TravelDocument.file_key, MemoryPhoto.file_key, MemoryPhoto.thumb_key):
        keys.update(k for k in session.scalars(select(column).where(column.is_not(None))).all() if k)
    return sorted(keys)


def migrate(session: Session, apply: bool = False) -> dict[str, int]:
    """Returns counts: copied (or would copy), skipped (already in R2), missing (not in Supabase), bytes."""
    if not (document_files._supabase() and object_store.enabled()):
        raise SystemExit("Set both the SUPABASE_* and R2_* settings first.")
    out = {"copied": 0, "skipped": 0, "missing": 0, "bytes": 0}
    for key in stored_keys(session):
        if object_store.head(key) is not None:
            out["skipped"] += 1
            continue
        response = httpx.get(document_files._object_url(key), headers=document_files._headers(), timeout=120)
        if response.status_code in (400, 404):
            out["missing"] += 1
            continue
        response.raise_for_status()
        out["copied"] += 1
        out["bytes"] += len(response.content)
        if apply:
            suffix = "." + key.rsplit(".", 1)[-1].lower() if "." in key else ""
            object_store.put(key, response.content, CONTENT_TYPES.get(suffix, "application/octet-stream"))
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="Actually copy the files.")
    args = parser.parse_args()
    with Session(get_engine()) as session:
        result = migrate(session, apply=args.apply)
    verb = "Copied" if args.apply else "Would copy"
    print(f"{verb} {result['copied']} files ({result['bytes'] / 1024 / 1024:.1f} MB); "
          f"{result['skipped']} already in R2; {result['missing']} not found in Supabase.")
    if not args.apply:
        print("Dry run. Add --apply to copy.")


if __name__ == "__main__":
    main()
