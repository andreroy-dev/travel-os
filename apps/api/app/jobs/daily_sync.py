"""Nightly Gmail sync: each inbox is read soon after its owner's local midnight.

A GitHub Actions workflow calls POST /api/v1/jobs/daily-sync every 15 minutes
(see app/api/v1/routes/jobs.py); it can also be run by hand. Each run:
  1. syncs every connected Gmail inbox whose owner has passed local midnight since
     its last sync (mail since that sync, so nothing is read twice);
  2. saves one summary per person, pushed in their morning rather than at midnight;
  3. when Google refused access, saves a "Reconnect Gmail" notice instead;
  4. sends the pushes that are now due.

    uv run python -m app.jobs.daily_sync          # what is due now
    uv run python -m app.jobs.daily_sync --all    # every connected inbox, now (testing)

Two runs never sync the same inbox at once: each takes a Postgres advisory lock.
"""

import argparse
import logging
import uuid
from collections import defaultdict
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.core.database import get_engine
from app.core.errors import AppError
from app.models.entities import (
    Integration,
    IntegrationProvider,
    IntegrationStatus,
    Notification,
    User,
    UserPreference,
)
from app.services.forwarding import purge_held
from app.services.gmail import sync_gmail
from app.services.push import HOLD_KEY, queue_push
from app.services.timezones import is_valid_zone, local_date

log = logging.getLogger(__name__)

SUMMARY_KIND = "nightly_summary"
RECONNECT_KIND = "gmail_reconnect"
MORNING = 8  # local hour the overnight summary is pushed
EVENING = 22  # after this, a push waits for the next morning


@dataclass
class RunStats:
    synced: int = 0
    failed: int = 0
    skipped: int = 0
    pushed: int = 0
    purged: int = 0
    prices_checked: int = 0
    prices_changed: int = 0
    deadline_reminders: int = 0
    imported: dict[uuid.UUID, int] = field(default_factory=lambda: defaultdict(int))
    review: dict[uuid.UUID, int] = field(default_factory=lambda: defaultdict(int))


def _zone(name: str | None) -> ZoneInfo:
    return ZoneInfo(name if is_valid_zone(name) else "UTC")


def _is_due(integration: Integration, zone: ZoneInfo, now: datetime) -> bool:
    """Not yet synced since the owner's latest local midnight."""
    if integration.last_synced_at is None:
        return True
    return local_date(integration.last_synced_at, zone.key) < now.astimezone(zone).date()


def push_time(zone: ZoneInfo, now: datetime) -> datetime:
    """Now during the day; otherwise the owner's next morning."""
    local = now.astimezone(zone)
    if MORNING <= local.hour < EVENING:
        return now
    morning = local.replace(hour=MORNING, minute=0, second=0, microsecond=0)
    if local.hour >= EVENING:
        morning += timedelta(days=1)
    return morning.astimezone(UTC)


def candidates(session: Session) -> list[tuple[Integration, ZoneInfo]]:
    rows = session.execute(
        select(Integration, UserPreference.timezone)
        .outerjoin(UserPreference, UserPreference.user_id == Integration.user_id)
        .where(
            Integration.provider == IntegrationProvider.gmail,
            Integration.status == IntegrationStatus.connected,
            Integration.token_ciphertext.is_not(None),
        )
        .order_by(Integration.last_synced_at.asc().nulls_first())
    ).all()
    return [(integration, _zone(tz)) for integration, tz in rows]


@contextmanager
def account_lock(engine: Engine, integration_id: uuid.UUID) -> Iterator[bool]:
    """Postgres advisory lock on one inbox, held on its own connection. Always granted on sqlite."""
    if engine.dialect.name != "postgresql":
        yield True
        return
    key = (integration_id.int >> 64) - (1 << 63)  # fits a signed bigint
    with engine.connect() as conn:
        got = bool(conn.execute(text("select pg_try_advisory_lock(:k)"), {"k": key}).scalar())
        try:
            yield got
        finally:
            if got:
                conn.execute(text("select pg_advisory_unlock(:k)"), {"k": key})


def sync_due(session: Session, now: datetime, everyone: bool = False) -> RunStats:
    stats = RunStats()
    engine = session.get_bind()
    zones: dict[uuid.UUID, ZoneInfo] = {}
    session.info[HOLD_KEY] = True  # per-booking pushes would land at midnight
    try:
        for integration, zone in candidates(session):
            if not everyone and not _is_due(integration, zone, now):
                continue
            with account_lock(engine, integration.id) as got:
                if not got:
                    stats.skipped += 1
                    continue
                session.refresh(integration)  # another run may have just synced it
                if integration.status != IntegrationStatus.connected or (
                    not everyone and not _is_due(integration, zone, now)
                ):
                    stats.skipped += 1
                    continue
                zones[integration.user_id] = zone
                _sync_one(session, integration, zone, now, stats)
    finally:
        session.info.pop(HOLD_KEY, None)
    for user_id, zone in zones.items():
        _save_summary(session, user_id, zone, now, stats)
    session.commit()
    return stats


def _sync_one(
    session: Session, integration: Integration, zone: ZoneInfo, now: datetime, stats: RunStats
) -> None:
    user = session.get(User, integration.user_id)
    if user is None:
        return
    try:
        results = sync_gmail(
            session, user, account_id=integration.id, since=integration.last_synced_at
        )
    except AppError as exc:
        stats.failed += 1
        # sync_gmail has already saved the error status when Google refused the token.
        if integration.status == IntegrationStatus.error:
            _owe(
                session,
                user.id,
                RECONNECT_KIND,
                "Reconnect Gmail",
                exc.detail,
                push_time(zone, now),
            )
            session.commit()
        else:
            log.warning("Gmail sync failed for %s: %s", integration.id, exc.detail)
        return
    except Exception:  # noqa: BLE001 - one inbox must not stop the others
        session.rollback()
        stats.failed += 1
        log.exception("Gmail sync crashed for %s", integration.id)
        return
    stats.synced += 1
    for result in results:
        if result.status == "imported":
            stats.imported[user.id] += 1
        elif result.status == "needs_review":
            stats.review[user.id] += 1


def _save_summary(
    session: Session, user_id: uuid.UUID, zone: ZoneInfo, now: datetime, stats: RunStats
) -> None:
    imported, review = stats.imported.get(user_id, 0), stats.review.get(user_id, 0)
    if not imported and not review:
        return
    parts = []
    if imported:
        parts.append(f"{imported} new booking{'s' if imported != 1 else ''}")
    if review:
        parts.append(f"{review} email{'s' if review != 1 else ''} to check")
    body = " and ".join(parts) + " from Gmail overnight."
    _owe(session, user_id, SUMMARY_KIND, "Your trips were updated", body, push_time(zone, now))


def _owe(
    session: Session, user_id: uuid.UUID, kind: str, title: str, body: str, when: datetime
) -> None:
    session.add(Notification(user_id=user_id, kind=kind, title=title, body=body, push_at=when))


def send_owed_pushes(session: Session, now: datetime) -> int:
    """Push the notifications whose time has come; ones already read are dropped quietly."""
    owed = session.scalars(
        select(Notification).where(Notification.push_at.is_not(None), Notification.push_at <= now)
    ).all()
    sent = 0
    for note in owed:
        if note.read_at is None:
            queue_push(session, note.user_id, note.title, note.body, note.kind, note.travel_space_id)
            sent += 1
        note.push_at = None
    session.commit()
    return sent


def run(session: Session, now: datetime | None = None, everyone: bool = False) -> RunStats:
    now = now or datetime.now(UTC)
    stats = sync_due(session, now, everyone)
    stats.pushed = send_owed_pushes(session, now)
    stats.purged = purge_held(session, now)
    try:
        from app.services.slots import vote_deadline_reminders

        stats.deadline_reminders = vote_deadline_reminders(session, now.date())
    except Exception:  # noqa: BLE001
        log.exception("vote deadline reminders failed")
        session.rollback()
    # Keep prices saved on trips current; a failure here never stops the inbox sync.
    try:
        from app.services import price_watch

        watch = price_watch.run(session, now)
        stats.prices_checked, stats.prices_changed = watch.checked, watch.changed
    except Exception:  # noqa: BLE001
        log.exception("price watch failed")
        session.rollback()
    return stats


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--all", action="store_true", help="sync every connected inbox now")
    args = parser.parse_args()
    with Session(get_engine(), expire_on_commit=False) as session:
        stats = run(session, everyone=args.all)
    print(
        f"Synced {stats.synced} inboxes ({stats.failed} failed, {stats.skipped} skipped); "
        f"{sum(stats.imported.values())} bookings imported; {stats.pushed} pushes sent."
    )


if __name__ == "__main__":
    main()
