"""Scheduled jobs triggered over HTTP.

The free Render web service has no scheduler, so a GitHub Actions workflow
(.github/workflows/daily-sync.yml) calls this endpoint every 15 minutes. The call wakes
the service if it was asleep. The workflow proves who it is with a short-lived GitHub
OIDC token, so no shared secret is stored anywhere.
"""

import logging
from functools import lru_cache

import jwt
from fastapi import APIRouter, BackgroundTasks, Header
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_engine
from app.core.errors import AppError
from app.jobs import daily_sync

router = APIRouter()
log = logging.getLogger(__name__)

GITHUB_ISSUER = "https://token.actions.githubusercontent.com"
AUDIENCE = "travel-os-daily-sync"
ALLOWED_EVENTS = {"schedule", "workflow_dispatch"}


@lru_cache
def _jwks() -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{GITHUB_ISSUER}/.well-known/jwks", cache_keys=True)


def verify_github_token(token: str, repository: str) -> dict:
    """The claims of a GitHub Actions OIDC token from `repository`'s main branch, or AppError."""
    try:
        key = _jwks().get_signing_key_from_jwt(token).key
        claims = jwt.decode(token, key, algorithms=["RS256"], audience=AUDIENCE, issuer=GITHUB_ISSUER)
    except jwt.PyJWTError as exc:
        raise AppError(401, "Not allowed.") from exc
    if claims.get("repository", "").lower() != repository.lower():
        raise AppError(403, "Not allowed.")
    if claims.get("ref") != "refs/heads/main" or claims.get("event_name") not in ALLOWED_EVENTS:
        raise AppError(403, "Not allowed.")
    return claims


def _run_sync(everyone: bool) -> None:
    with Session(get_engine(), expire_on_commit=False) as session:
        stats = daily_sync.run(session, everyone=everyone)
    log.info(
        "Daily sync: %s synced, %s failed, %s skipped, %s pushes sent",
        stats.synced,
        stats.failed,
        stats.skipped,
        stats.pushed,
    )


@router.post("/jobs/daily-sync", status_code=202)
def trigger_daily_sync(background: BackgroundTasks, authorization: str | None = Header(default=None)) -> dict:
    """Start the nightly sync (what is due now). It runs after the response is sent."""
    repository = get_settings().daily_sync_repository
    if not repository:
        raise AppError(404, "Not found.")
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise AppError(401, "Not allowed.")
    verify_github_token(token, repository)
    background.add_task(_run_sync, False)
    return {"status": "started"}
