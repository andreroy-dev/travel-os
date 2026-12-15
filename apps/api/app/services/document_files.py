"""Private storage for uploaded travel documents (passport scans, insurance PDFs, permits).

Files are encrypted per user (services/doc_crypto.py) before they are stored, and only served through an authenticated endpoint to their owner or a person the owner granted. Two backends:
- local disk under UPLOAD_DIR/documents/<user id>/ (development, tests);
- a private Supabase Storage bucket, used when SUPABASE_URL and SUPABASE_SERVICE_KEY are set
  (hosted servers lose local disk on every deploy, so production must use this);
- a private Cloudflare R2 bucket (services/object_store.py), used when the R2_* settings are set. It takes
  precedence for new files; a file not yet copied from Supabase is still read from there.
"""

import logging
import shutil
import uuid
from pathlib import Path

import httpx

from app.core.config import get_settings
from app.core.errors import AppError
from app.services import doc_crypto, object_store

log = logging.getLogger(__name__)

MAX_BYTES = 15 * 1024 * 1024
ALLOWED = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/heic": ".heic",
    "image/heif": ".heif",
    "image/webp": ".webp",
}


def _root() -> Path:
    return Path(get_settings().upload_dir).resolve() / "documents"


def _kind(raw: bytes, declared: str | None, name: str) -> str:
    """Trust the file's own bytes over the declared type where we can."""
    if raw.startswith(b"%PDF"):
        return "application/pdf"
    if raw.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if raw.startswith(b"\x89PNG"):
        return "image/png"
    if raw[4:12] in (b"ftypheic", b"ftypheix", b"ftypmif1", b"ftyphevc"):
        return "image/heic"
    if raw.startswith(b"RIFF") and raw[8:12] == b"WEBP":
        return "image/webp"
    raise AppError(415, "Upload a PDF or a photo (JPG, PNG, HEIC).")


def _r2() -> bool:
    return object_store.enabled()


def _supabase() -> bool:
    cfg = get_settings()
    return bool(cfg.supabase_url and cfg.supabase_service_key)


def _remote() -> bool:
    return _r2() or _supabase()


def _object_url(key: str) -> str:
    cfg = get_settings()
    return f"{cfg.supabase_url.rstrip('/')}/storage/v1/object/{cfg.storage_bucket}/{key}"


def _headers() -> dict[str, str]:
    key = get_settings().supabase_service_key
    return {"Authorization": f"Bearer {key}", "apikey": key}


def _ensure_bucket() -> None:
    """Create the private bucket when the project does not have it yet."""
    cfg = get_settings()
    try:
        r = httpx.post(
            f"{cfg.supabase_url.rstrip('/')}/storage/v1/bucket",
            json={"id": cfg.storage_bucket, "name": cfg.storage_bucket, "public": False},
            headers=_headers(),
            timeout=30,
        )
        log.warning("storage bucket create: %s", r.status_code)
    except httpx.HTTPError as exc:
        log.warning("storage bucket create failed: %s", exc)


def _put(key: str, raw: bytes, content_type: str = "application/octet-stream") -> None:
    if _r2():
        try:
            object_store.put(key, raw, content_type)
        except Exception as exc:  # boto raises many types; the caller only needs "storage failed"
            log.error("r2 upload failed: %s", exc)
            raise AppError(502, "File storage is unavailable (upload). Try again shortly.") from exc
        return

    def send() -> httpx.Response:
        return httpx.post(
            _object_url(key), content=raw, headers={**_headers(), "Content-Type": "application/octet-stream"}, timeout=30
        )

    try:
        response = send()
        if response.status_code in (400, 404) and "not found" in response.text.lower():
            _ensure_bucket()
            response = send()
    except httpx.HTTPError as exc:
        log.error("storage upload failed: %s", exc)
        raise AppError(502, "File storage is unavailable (upload). Try again shortly.") from exc
    if response.status_code >= 400:
        log.error("storage upload rejected: %s %s", response.status_code, response.text[:300])
    _check(response, "upload")


def _check(response: httpx.Response, action: str) -> None:
    if response.status_code >= 400:
        raise AppError(502, f"File storage is unavailable ({action}). Try again shortly.")


def save(user_id: uuid.UUID, raw: bytes, declared: str | None, name: str) -> tuple[str, str, int]:
    if not raw:
        raise AppError(422, "That file is empty.")
    if len(raw) > MAX_BYTES:
        raise AppError(413, "Files can be up to 15 MB.")
    content_type = _kind(raw, declared, name)
    size = len(raw)
    raw = doc_crypto.encrypt_bytes(user_id, raw)
    key = f"{user_id.hex}/{uuid.uuid4().hex}{ALLOWED[content_type]}"
    if _remote():
        _put(key, raw)
    else:
        (_root() / user_id.hex).mkdir(parents=True, exist_ok=True)
        (_root() / key).write_bytes(raw)
    return key, content_type, size


def read(key: str) -> bytes:
    return doc_crypto.decrypt_bytes(uuid.UUID(key.split("/")[0]), _read_raw(key))


def _read_raw(key: str) -> bytes:
    if _r2():
        try:
            data = object_store.get(key)
        except Exception as exc:
            log.error("r2 download failed: %s", exc)
            raise AppError(502, "File storage is unavailable (download). Try again shortly.") from exc
        if data is not None:
            return data
        if not _supabase():
            raise AppError(404, "That file is no longer available.")
    if _remote():
        response = httpx.get(_object_url(key), headers=_headers(), timeout=30)
        if response.status_code == 404:
            raise AppError(404, "That file is no longer available.")
        _check(response, "download")
        return response.content
    path = (_root() / key).resolve()
    if _root() not in path.parents or not path.is_file():
        raise AppError(404, "That file is no longer available.")
    return path.read_bytes()


def delete(key: str | None) -> None:
    if not key:
        return
    if _r2():
        try:
            object_store.delete(key)
        except Exception as exc:
            log.warning("r2 delete failed: %s", exc)
    if _supabase():
        try:
            httpx.delete(_object_url(key), headers=_headers(), timeout=30)
        except httpx.HTTPError:
            pass
    if _remote():
        return
    path = (_root() / key).resolve()
    if _root() in path.parents:
        path.unlink(missing_ok=True)


def delete_all(user_id: uuid.UUID) -> None:
    """Remove every file a user uploaded (account deletion)."""
    if _r2():
        try:
            object_store.delete_prefix(f"{user_id.hex}/")
        except Exception as exc:
            log.warning("r2 delete_all failed: %s", exc)
    if _supabase():
        cfg = get_settings()
        base = cfg.supabase_url.rstrip("/")
        try:
            listing = httpx.post(
                f"{base}/storage/v1/object/list/{cfg.storage_bucket}",
                json={"prefix": user_id.hex, "limit": 1000},
                headers=_headers(),
                timeout=30,
            )
            names = [f"{user_id.hex}/{item['name']}" for item in listing.json()] if listing.status_code < 400 else []
            if names:
                httpx.request(
                    "DELETE",
                    f"{base}/storage/v1/object/{cfg.storage_bucket}",
                    json={"prefixes": names},
                    headers=_headers(),
                    timeout=30,
                )
        except (httpx.HTTPError, ValueError, KeyError):
            pass
        return
    shutil.rmtree(_root() / user_id.hex, ignore_errors=True)
