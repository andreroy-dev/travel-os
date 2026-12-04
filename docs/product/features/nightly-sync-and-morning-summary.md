# Nightly sync and morning summary

> Each night your Gmail is checked for new bookings, and a single morning note tells you what changed.

## What it does (for users)
- Once a day, after your local midnight, every connected Gmail inbox is scanned for new booking emails.
- You get one notification, "Your trips were updated", saying how many new bookings and how many emails need checking. Nothing is sent if nothing changed.
- Phone pushes are held so they arrive between 08:00 and 22:00 your time, never in the middle of the night.
- If Google access to an inbox was removed, you get a "Reconnect Gmail" notification.

## How it works
- Trigger: the GitHub Actions workflow `.github/workflows/daily-sync.yml` runs every 15 minutes (and on manual dispatch). It asks GitHub for an OIDC token with audience `travel-os-daily-sync` and POSTs it to `/api/v1/jobs/daily-sync`. It retries up to 6 times, 20 seconds apart. The call also wakes the API if the host had put it to sleep.
- The API verifies the token against GitHub's public keys: RS256, the issuer GitHub Actions, the audience above, a repository claim matching `DAILY_SYNC_REPOSITORY` (case-insensitive), ref `refs/heads/main`, and event schedule or workflow_dispatch. It answers 202 `{"status":"started"}` and runs the job in the background. It returns 404 if `DAILY_SYNC_REPOSITORY` is unset and 401 without a Bearer token (403 for a wrong repository).
- Due inboxes (`jobs/daily_sync.py`): connected, with a token, and not yet synced since the owner's latest local midnight. The owner's zone comes from their time-zone preference, with UTC as the fallback if it is invalid. Inboxes that have never synced go first.
- A per-inbox lock (Postgres advisory lock; always granted on SQLite) stops two runs syncing the same inbox. A run that does not get the lock counts as skipped.
- Each sync reads from the inbox's last sync date. Individual booking pushes are held during the run, and one summary notification per person is saved instead.
- Push timing: now if the local hour is 8 to 21; otherwise 08:00 local (today if before 8, tomorrow if 22 or later). Owed pushes are sent on later runs when `push_at` is due and the notification is still unread.
- After syncing, the job sends deadline reminders for decisions that close tomorrow (`vote_deadline_reminders`, once per voter who has not voted), runs the price watch on live decision options (`price_watch.run`, see [Decisions and voting](decisions-and-voting.md)), then sends owed pushes and purges held forwarded text older than 7 days (see [Email forwarding](email-forwarding.md)).
- Run by hand: `uv run python -m app.jobs.daily_sync [--all]`.
- A one-off repair, `uv run python -m app.jobs.backfill_timezones [--dry-run]`, re-reads imported bookings with no time zone and turns their clock times into real instants.
- Known gaps:
  - The repository variable `API_URL` must be set in GitHub, otherwise the workflow fails with a message.

## Screens and components
No screen of its own. Results show in the notifications list (`apps/mobile/app/notifications.tsx`).

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | /jobs/daily-sync | Start the sync run (202) | GitHub Actions OIDC token only |

Under `/api/v1`, in `apps/api/app/api/v1/routes/jobs.py`.

## Data
`integrations.last_synced_at`, `notifications` (kinds `nightly_summary`, `gmail_reconnect`, `deadline`, `price_changed`, `option_unavailable`; `push_at`), `slot_options` price fields. Migration `a7d2e9c4f1b3_notification_push_at`.

## Settings
`DAILY_SYNC_REPOSITORY` (API); repository variable `API_URL` (GitHub); `PUSH_ENABLED`; `PRICE_WATCH_MINUTES`, `PRICE_WATCH_MIN_CHANGE_PCT` and the provider keys; plus the Gmail settings in [Gmail inbox sync](gmail-inbox-sync.md).

## Tests
`test_daily_sync.py`, `test_price_watch.py`, `test_jobs_trigger.py`, `test_sync_sanity.py`, `test_timezones.py` in `apps/api/tests`.

## History
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.
- d1fc5f1 2026-12-02 Run the nightly sync from a free GitHub Actions schedule instead of a paid Render cron.
- 662e5b6 2026-12-02 Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile.
- (uncommitted) 2026-12-05 The run also sends vote deadline reminders and checks live option prices; `RunStats` gained `deadline_reminders`.

## Related
[Gmail inbox sync](gmail-inbox-sync.md), [Notifications and push](notifications-and-push.md), [Email forwarding](email-forwarding.md), [Time zones](time-zones.md)

*Last reviewed: 2026-12-05 against commit 2d3348c + uncommitted.*
