"""Shared trip photos: the original file, byte for byte, plus a small preview for grids.

Originals are never recompressed, resized or stripped, so a download is identical to what
was uploaded (same bytes, same SHA-256). Storage is the same private bucket as wallet files
(local disk in development, Supabase Storage on a hosted server) under a `photos/` prefix.
Photos are shared with trip members, so unlike wallet files they are not encrypted per user;
the bucket is private and files are only served through the authenticated API.
"""

import hashlib
import uuid
from pathlib import Path

from app.core.config import get_settings
from app.core.errors import AppError
from app.services import document_files

EXTENSIONS = {"image/jpeg": ".jpg", "image/png": ".png", "image/heic": ".heic", "image/webp": ".webp",
              "video/mp4": ".mp4", "video/quicktime": ".mov"}


def sniff(raw: bytes) -> str:
    """The real type of a photo from its bytes."""
    if raw.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if raw.startswith(b"\x89PNG"):
        return "image/png"
    if raw[4:12] in (b"ftypheic", b"ftypheix", b"ftypmif1", b"ftyphevc", b"ftypheim", b"ftypheis"):
        return "image/heic"
    if raw.startswith(b"RIFF") and raw[8:12] == b"WEBP":
        return "image/webp"
    if raw[4:8] == b"ftyp":
        return "video/quicktime" if raw[8:12] == b"qt  " else "video/mp4"
    raise AppError(415, "Share photos as JPG, PNG, HEIC or WebP, or videos as MP4 or MOV.")


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def is_video(content_type: str) -> bool:
    return content_type.startswith("video/")


def check_size(raw: bytes, video_limit: int | None = None) -> None:
    """Photos are capped at `photo_max_bytes`. A video is judged against `video_limit` (the person's allowance)."""
    if not raw:
        raise AppError(422, "That file is empty.")
    if sniff(raw).startswith("video/"):
        if video_limit is not None and len(raw) > video_limit:
            mb = video_limit // (1024 * 1024)
            raise AppError(413, f"Videos can be up to {mb} MB on your plan.", "video_too_large")
    elif len(raw) > get_settings().photo_max_bytes:
        raise AppError(413, "Photos can be up to 40 MB.")


def save_original(space_id: uuid.UUID, raw: bytes, content_type: str) -> str:
    key = f"photos/{space_id.hex}/{uuid.uuid4().hex}{EXTENSIONS[content_type]}"
    _store(key, raw)
    return key


def save_thumb(space_id: uuid.UUID, raw: bytes) -> str:
    if sniff(raw) not in ("image/jpeg", "image/png", "image/webp") or len(raw) > 2 * 1024 * 1024:
        raise AppError(422, "The preview must be a small JPG, PNG or WebP.")
    key = f"photos/{space_id.hex}/t-{uuid.uuid4().hex}.jpg"
    _store(key, raw)
    return key


def _store(key: str, raw: bytes) -> None:
    if document_files._remote():
        document_files._put(key, raw, _type_of_key(key))
    else:
        path = document_files._root() / key
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)


_TYPES = {ext: kind for kind, ext in EXTENSIONS.items()}


def _type_of_key(key: str) -> str:
    return _TYPES.get(Path(key).suffix.lower(), "application/octet-stream")


def read(key: str) -> bytes:
    return document_files._read_raw(key)


def delete(*keys: str | None) -> None:
    for key in keys:
        document_files.delete(key)
