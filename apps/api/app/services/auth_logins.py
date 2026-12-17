"""The person's Supabase Auth login: the part of an account that lives outside our database.

Needs SUPABASE_URL and SUPABASE_SERVICE_KEY. Without them (development, or a server on dev sign-in)
there is no login we can reach, so both functions leave things as they are.
"""

import logging
from urllib.parse import quote

import httpx

from app.core.config import get_settings
from app.core.errors import AppError

log = logging.getLogger(__name__)


def _enabled() -> bool:
    cfg = get_settings()
    return bool(cfg.supabase_url and cfg.supabase_service_key)


def _call(method: str, login_id: str) -> httpx.Response:
    cfg = get_settings()
    key = cfg.supabase_service_key
    return httpx.request(
        method,
        f"{cfg.supabase_url.rstrip('/')}/auth/v1/admin/users/{quote(login_id, safe='')}",
        headers={"Authorization": f"Bearer {key}", "apikey": key},
        timeout=15,
    )


def delete(login_id: str | None) -> None:
    """Delete the login. Raises when Supabase did not confirm it, so the caller can keep the account."""
    if not login_id:
        return
    if not _enabled():
        log.error("account deleted but its login was not: SUPABASE_URL and SUPABASE_SERVICE_KEY are not both set")
        return
    failed = AppError(502, "Could not delete your sign-in just now, so nothing was deleted. Try again shortly.")
    try:
        response = _call("DELETE", login_id)
    except httpx.HTTPError as exc:
        log.error("login delete failed: %s", type(exc).__name__)
        raise failed from exc
    # 404: already gone, for example when an earlier try got this far.
    if response.status_code >= 400 and response.status_code != 404:
        log.error("login delete rejected: %s", response.status_code)
        raise failed


def is_deleted(login_id: str) -> bool:
    """True only when Supabase says the login is gone. An access token outlives its login by up to an hour."""
    if not _enabled():
        return False
    try:
        return _call("GET", login_id).status_code == 404
    except httpx.HTTPError as exc:
        log.warning("login check failed: %s", type(exc).__name__)
        return False
