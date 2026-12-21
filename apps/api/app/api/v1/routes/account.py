import re
from typing import Annotated

from fastapi import APIRouter, Header
from pydantic import BaseModel
from datetime import datetime

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbSession, _follow_phone_zone
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import create_access_token
from app.models.entities import AuditLog, PushToken, User, UserPreference
from app.models.wallet import TravelDocument
from app.schemas import (
    DevLoginIn,
    EmailStartIn,
    EmailVerifyIn,
    PreferenceIn,
    PreferenceOut,
    PushTokenIn,
    TokenOut,
    UserOut,
    UserUpdate,
)
from app.services import email_login, usernames
from app.services.account_data import delete_account, export_account
from app.services.validation import ensure_currency, ensure_timezone

router = APIRouter()

_EMAIL = re.compile(r"[^@\s]+@[^@\s.]+(\.[^@\s.]+)+")


@router.post("/auth/dev-login", response_model=TokenOut)
def dev_login(payload: DevLoginIn, session: DbSession) -> TokenOut:
    settings = get_settings()
    if settings.environment != "development" or not settings.dev_login_enabled:
        raise AppError(404, "Not found.")
    email = payload.email.strip().lower()
    user = session.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(email=email, display_name=payload.display_name.strip())
        session.add(user)
        session.flush()
        session.add(UserPreference(user_id=user.id))
    else:
        user.display_name = payload.display_name.strip()
    session.commit()
    return TokenOut(access_token=create_access_token(user.id))


@router.post("/auth/email/start")
def email_start(payload: EmailStartIn, session: DbSession) -> dict:
    """Email a sign-in code. Answers the same whether or not the address already has an account."""
    return email_login.start(session, payload.email)


@router.post("/auth/email/verify")
def email_verify(payload: EmailVerifyIn, session: DbSession) -> dict:
    """Check the emailed code. On success returns a one-time token the app swaps for its session."""
    result = email_login.verify(session, payload.email, payload.code)
    if result["token_hash"] is None:
        settings = get_settings()
        if settings.environment != "development" or not settings.dev_login_enabled:
            raise AppError(503, "Sign-in is not available right now.")
        email = payload.email.strip().lower()
        user = session.scalar(select(User).where(User.email == email))
        if user is None:
            user = User(email=email, display_name=email.split("@")[0])
            session.add(user)
            session.flush()
            session.add(UserPreference(user_id=user.id))
            session.commit()
        result["access_token"] = create_access_token(user.id)
    return result


@router.get("/users/me", response_model=UserOut)
def read_me(user: CurrentUser) -> User:
    return user


@router.patch("/users/me", response_model=UserOut)
def update_me(payload: UserUpdate, user: CurrentUser, session: DbSession) -> User:
    changes = payload.model_dump(exclude_unset=True)
    if changes.get("username_visibility") is not None:
        user.username_visibility = changes["username_visibility"]
    changes.pop("username_visibility", None)
    if "username" in changes:
        raw = changes.pop("username")
        if raw is None or not raw.strip():
            # Everyone has a username: it can be changed, not removed.
            if user.username is not None:
                raise AppError(422, "Pick a username.")
        else:
            name = usernames.normalise(raw)
            if reason := usernames.problem(name):
                raise AppError(422, reason)
            if usernames.taken(session, name, by=user.id):
                raise AppError(409, "That username is taken.")
            user.username = name
    if "display_name" in changes:
        name = (changes.pop("display_name") or "").strip()
        if not name:
            raise AppError(422, "Your name can't be empty.")
        user.display_name = name
    if "contact_email" in changes:
        address = (changes.pop("contact_email") or "").strip().lower()
        if address and not _EMAIL.fullmatch(address):
            raise AppError(422, "That email doesn't look right.")
        user.contact_email = address or None
    for field, value in changes.items():
        setattr(user, field, value)
    try:
        session.commit()
    except IntegrityError as exc:
        # Someone else took the username between the check and the save.
        session.rollback()
        raise AppError(409, "That username is taken.") from exc
    return user


class UsernameCheck(BaseModel):
    username: str
    available: bool
    reason: str | None = None


@router.get("/users/username-check", response_model=UsernameCheck)
def check_username(user: CurrentUser, session: DbSession, name: str = "") -> UsernameCheck:
    """Live check for the username field. With no name, offers a suggestion."""
    if not name.strip():
        suggestion = usernames.suggest(session, user.display_name, user.email) or ""
        return UsernameCheck(username=suggestion, available=bool(suggestion))
    clean = usernames.normalise(name)
    if reason := usernames.problem(clean):
        return UsernameCheck(username=clean, available=False, reason=reason)
    if usernames.taken(session, clean, by=user.id):
        return UsernameCheck(username=clean, available=False, reason="That username is taken.")
    return UsernameCheck(username=clean, available=True)


@router.get("/users/me/export")
def export_me(user: CurrentUser, session: DbSession) -> dict:
    return export_account(session, user)


@router.delete("/users/me", status_code=204)
def delete_me(user: CurrentUser, session: DbSession) -> None:
    delete_account(session, user)


class AccessLogEntry(BaseModel):
    id: str
    kind: str  # documents, roles or accounts
    action: str
    summary: str
    actor: str
    is_you: bool
    at: datetime


_LOG_KINDS = {"document": "documents", "member": "roles", "integration": "accounts"}


@router.get("/users/me/access-log", response_model=list[AccessLogEntry])
def access_log(user: CurrentUser, session: DbSession, kind: str | None = None, limit: int = 100) -> list[AccessLogEntry]:
    """Every grant and change touching the caller's documents, roles and connected accounts, newest first."""
    mine = select(TravelDocument.id).where(TravelDocument.user_id == user.id)
    query = (
        select(AuditLog, User.display_name)
        .outerjoin(User, User.id == AuditLog.actor_id)
        .where(
            AuditLog.entity_type.in_(_LOG_KINDS),
            or_(AuditLog.actor_id == user.id, (AuditLog.entity_type == "document") & AuditLog.entity_id.in_(mine)),
        )
        .order_by(AuditLog.created_at.desc(), AuditLog.id)
        .limit(max(1, min(limit, 200)))
    )
    if kind:
        types = [t for t, label in _LOG_KINDS.items() if label == kind]
        if not types:
            raise AppError(422, "Choose documents, roles or accounts.")
        query = query.where(AuditLog.entity_type.in_(types))
    return [
        AccessLogEntry(
            id=str(row.id), kind=_LOG_KINDS[row.entity_type], action=row.action, summary=row.summary,
            actor="You" if row.actor_id == user.id else (name or "Someone"), is_you=row.actor_id == user.id,
            at=row.created_at,
        )
        for row, name in session.execute(query).all()
    ]


@router.get("/preferences", response_model=PreferenceOut)
def read_preferences(user: CurrentUser, session: DbSession) -> UserPreference:
    preference = session.get(UserPreference, user.id)
    if preference is None:
        preference = UserPreference(user_id=user.id)
        session.add(preference)
        session.commit()
    return preference


@router.put("/preferences", response_model=PreferenceOut)
def update_preferences(
    payload: PreferenceIn,
    user: CurrentUser,
    session: DbSession,
    x_timezone: Annotated[str | None, Header()] = None,
) -> UserPreference:
    ensure_currency(payload.home_currency)
    ensure_timezone(payload.timezone)
    if "home_currency" in payload.model_fields_set:
        # Assigning would mark the field as sent, so only normalise it when the client really sent it.
        payload.home_currency = payload.home_currency.upper()
    preference = session.get(UserPreference, user.id)
    if preference is None:
        preference = UserPreference(user_id=user.id)
        session.add(preference)
    # Only fields the client sent change, so an older app build never wipes the new profile fields.
    sent = payload.model_dump(exclude_unset=True)
    if sent.get("timezone_auto") is None:
        sent.pop("timezone_auto", None)
    for required in ("ai_enabled", "distance_unit", "appearance", "onboarding_done", "checklist_dismissed"):
        if sent.get(required) is None:
            sent.pop(required, None)
    # Quiet hours are a window: both ends, or neither.
    if ("quiet_start" in sent or "quiet_end" in sent) and bool(sent.get("quiet_start")) != bool(sent.get("quiet_end")):
        raise AppError(422, "Set both the start and the end of quiet hours, or neither.")
    # Picking a different zone by hand stops the app following the phone's zone.
    # (Profile echoes the whole preference back, so a changed zone wins over the echoed flag.)
    if "timezone" in sent and sent["timezone"] != preference.timezone:
        sent["timezone_auto"] = False
    for field, value in sent.items():
        setattr(preference, field, value)
    session.commit()
    if sent.get("timezone_auto") is True and "timezone" not in sent:
        # Switching "follow my phone" back on takes the phone's zone now, not on the next request.
        _follow_phone_zone(session, user, x_timezone)
    return preference


@router.post("/push-tokens", status_code=204)
def save_push_token(payload: PushTokenIn, user: CurrentUser, session: DbSession) -> None:
    existing = session.scalar(
        select(PushToken).where(PushToken.user_id == user.id, PushToken.token == payload.token)
    )
    if existing is None:
        session.add(PushToken(user_id=user.id, token=payload.token.strip(), platform=payload.platform))
        session.commit()


@router.get("/auth/config")
def auth_config() -> dict:
    """Tells the app which sign-in methods this server accepts."""
    settings = get_settings()
    return {
        "dev_login": settings.environment == "development" and settings.dev_login_enabled,
        "supabase": bool(settings.supabase_url or settings.supabase_jwt_secret),
        "email_code": True,
    }


@router.get("/health")
def health(session: DbSession) -> dict:
    session.execute(select(1))
    return {"status": "ok", "service": "travel-os"}
