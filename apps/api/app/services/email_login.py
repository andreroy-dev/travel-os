"""Sign in by emailed code, sent by us instead of Supabase.

Flow: start() makes a 6-digit code, stores only a keyed hash, and emails it from our own address.
verify() checks it (constant time, limited attempts, single use, short life) and then asks Supabase's
admin API for a one-time token for that email. The app swaps that token for a normal Supabase session,
so everything after sign-in stays as it was. Codes are never logged, and start() answers the same
whether or not the email already has an account.
"""

import hashlib
import hmac
import html
import logging
import secrets
from datetime import UTC, datetime, timedelta

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.models.auth_codes import EmailCode

log = logging.getLogger(__name__)

CODE_LENGTH = 6
_BAD_CODE = "That code is not right, or it has expired. Check it and try again."


def _norm(email: str) -> str:
    cleaned = email.strip().lower()
    local, _, domain = cleaned.partition("@")
    if not local or "." not in domain or len(cleaned) > 254 or any(c.isspace() for c in cleaned):
        raise AppError(422, "Enter a valid email address.")
    return cleaned


def _hash(email: str, code: str) -> str:
    key = (get_settings().jwt_secret or "").encode()
    return hmac.new(key, f"{email}:{code}".encode(), hashlib.sha256).hexdigest()


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def _send(email: str, code: str, minutes: int) -> None:
    cfg = get_settings()
    safe = html.escape(code)
    body = (
        '<div style="font-family:-apple-system,Helvetica,Arial,sans-serif;max-width:420px;margin:0 auto;padding:24px">'
        '<p style="font-size:16px;color:#1f2a24">Your Vyago sign-in code is</p>'
        f'<p style="font-size:34px;letter-spacing:8px;font-weight:700;color:#1f2a24;margin:8px 0 16px">{safe}</p>'
        f'<p style="font-size:14px;color:#5c6660">It works for {minutes} minutes and only once. '
        "If you did not ask for it, ignore this email: nobody can sign in without the code.</p></div>"
    )
    text = f"Your Vyago sign-in code is {code}. It works for {minutes} minutes and only once. If you did not ask for it, ignore this email."
    response = httpx.post(
        "https://api.resend.com/emails",
        headers={"Authorization": f"Bearer {cfg.resend_api_key}"},
        json={"from": cfg.email_from, "to": [email], "subject": f"{code} is your Vyago code", "html": body, "text": text},
        timeout=15,
    )
    if response.status_code >= 400:
        log.error("login email rejected: %s", response.status_code)
        raise AppError(502, "Could not send the email just now. Try again shortly.")


def start(session: Session, raw_email: str) -> dict:
    cfg = get_settings()
    email = _norm(raw_email)
    now = datetime.now(UTC)
    recent = list(
        session.scalars(
            select(EmailCode).where(EmailCode.email == email, EmailCode.created_at > now - timedelta(hours=1)).order_by(EmailCode.created_at.desc())
        )
    )
    if recent and (now - _aware(recent[0].created_at)).total_seconds() < cfg.email_code_resend_seconds:
        wait = int(cfg.email_code_resend_seconds - (now - _aware(recent[0].created_at)).total_seconds()) + 1
        raise AppError(429, f"Wait {wait} seconds before asking for another code.", "code_cooldown")
    if len(recent) >= cfg.email_code_per_hour:
        raise AppError(429, "Too many codes requested. Try again in an hour.", "code_limit")

    code = "".join(secrets.choice("0123456789") for _ in range(CODE_LENGTH))
    configured = bool(cfg.resend_api_key)
    if not configured and cfg.environment != "development":
        log.error("email sign-in is on but RESEND_API_KEY is not set")
        raise AppError(503, "Email sign-in is not available right now.")
    # Older unused codes for this email stop working: only the newest one counts.
    for old in recent:
        if old.used_at is None:
            old.used_at = now
    session.add(EmailCode(email=email, code_hash=_hash(email, code), expires_at=now + timedelta(minutes=cfg.email_code_ttl_minutes)))
    session.commit()
    result: dict = {"sent": True, "length": CODE_LENGTH, "expires_in": cfg.email_code_ttl_minutes * 60}
    if configured:
        _send(email, code, cfg.email_code_ttl_minutes)
    else:
        # Development only: no email provider, so hand the code back to the tester.
        result["dev_code"] = code
    return result


def _admin_token(email: str) -> str:
    cfg = get_settings()
    if not (cfg.supabase_url and cfg.supabase_service_key):
        raise AppError(503, "Sign-in is not available right now.")
    try:
        response = httpx.post(
            f"{cfg.supabase_url.rstrip('/')}/auth/v1/admin/generate_link",
            headers={"Authorization": f"Bearer {cfg.supabase_service_key}", "apikey": cfg.supabase_service_key},
            json={"type": "magiclink", "email": email},
            timeout=15,
        )
    except httpx.HTTPError as exc:
        log.error("login token request failed: %s", type(exc).__name__)
        raise AppError(502, "Could not sign you in just now. Try again shortly.") from exc
    token = response.json().get("hashed_token") if response.status_code < 400 else None
    if not token:
        log.error("login token rejected: %s", response.status_code)
        raise AppError(502, "Could not sign you in just now. Try again shortly.")
    return token


def verify(session: Session, raw_email: str, code: str) -> dict:
    cfg = get_settings()
    email = _norm(raw_email)
    code = "".join(ch for ch in code if ch.isdigit())
    now = datetime.now(UTC)
    row = session.scalar(
        select(EmailCode)
        .where(EmailCode.email == email, EmailCode.used_at.is_(None))
        .order_by(EmailCode.created_at.desc())
        .limit(1)
    )
    if row is None or _aware(row.expires_at) <= now or row.attempts >= cfg.email_code_max_attempts:
        raise AppError(400, _BAD_CODE, "code_invalid")
    row.attempts += 1
    ok = len(code) == CODE_LENGTH and hmac.compare_digest(_hash(email, code), row.code_hash)
    if not ok:
        session.commit()
        raise AppError(400, _BAD_CODE, "code_invalid")
    row.used_at = now
    session.commit()
    if cfg.supabase_url and cfg.supabase_service_key:
        return {"token_hash": _admin_token(email)}
    # Development without Supabase: the caller issues the API's own dev token instead.
    return {"token_hash": None}


def purge(session: Session) -> int:
    """Delete codes more than a day old."""
    old = session.scalars(select(EmailCode).where(EmailCode.created_at < datetime.now(UTC) - timedelta(days=1))).all()
    for row in old:
        session.delete(row)
    session.commit()
    return len(old)
