"""Error tracking: Sentry when SENTRY_DSN is set, plain logging always.

No personal data is sent: Sentry's default PII capture is off, request bodies and
headers are dropped, and the user is identified only by the opaque id the app adds.
"""

import logging

from app.core.config import get_settings

log = logging.getLogger("travel_os")


def _scrub(event, _hint):
    request = event.get("request") or {}
    for key in ("data", "cookies", "headers", "query_string"):
        request.pop(key, None)
    return event


def init_error_tracking() -> bool:
    dsn = (get_settings().sentry_dsn or "").strip()
    if not dsn:
        return False
    import sentry_sdk

    sentry_sdk.init(
        dsn=dsn,
        environment=get_settings().environment,
        send_default_pii=False,
        traces_sample_rate=0.0,
        before_send=_scrub,
    )
    return True


def report_client_error(user_id, message: str, stack: str | None, app_version: str | None) -> None:
    """An error the phone app caught. Logged, and sent to Sentry as a message if it is on."""
    log.error("client error user=%s version=%s: %s\n%s", user_id, app_version, message, stack or "")
    if (get_settings().sentry_dsn or "").strip():
        import sentry_sdk

        with sentry_sdk.new_scope() as scope:
            scope.set_user({"id": str(user_id)})
            scope.set_tag("source", "mobile")
            scope.set_extra("stack", (stack or "")[:4000])
            sentry_sdk.capture_message(f"[mobile] {message[:300]}", level="error")
