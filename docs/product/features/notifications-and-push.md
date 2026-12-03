# Notifications and push

> An in-app inbox plus phone pushes for bookings, reviews, reminders and the morning summary.

## What it does (for users)
- A notifications screen lists everything that needs your attention. Tapping one marks it read and opens the right tab.
- Phone push alerts arrive for new items when notifications are allowed on the phone and switched on in Profile.
- Reminders cover upcoming flights and check-ins, open itinerary gaps, visa stay limits, expiring documents and trip votes.
- Imports overnight are bundled into one morning note, see [Nightly sync and morning summary](nightly-sync-and-morning-summary.md).

## How it works
- `notify()` saves a notification row (user, kind, title, body) and queues a push. Kinds seen in code: booking_import, booking_pending, import_needs_review, booking_review, nightly_summary, gmail_reconnect, forward_sender, forward_rejected, forward_gmail_confirm, flight_tomorrow, check_in_tomorrow, open_gap, plus slot_* and member_joined from the voting and members features.
- Push: the app asks for permission once, gets an Expo push token (needs an EAS project id) and sends it to `POST /push-tokens`. The server sends through Expo's push service after the database commit (so a rolled-back change sends nothing), with sound and the notification kind as data. Failures are logged and swallowed; the call has a 5 second timeout. Only tokens beginning `ExponentPushToken[` or `ExpoPushToken[` are used.
- Pushes are skipped when `PUSH_ENABLED` is off, and held during the nightly sync run. A notification can carry `push_at`, meaning a push is still owed; the nightly job sends it once due if still unread.
- `GET /reminders` computes reminders from bookings, stay gaps, visa stays, documents and slots, and writes a notification for any not already present as unread. It also returns them to the app, which schedules a local note at 09:00 on the day (`apps/mobile/lib/notify.ts`), once per reminder.
- In the app, tapping a notification routes by kind: booking_pending, import_needs_review to Home; booking_import, slot_*, member_joined to Trips; any other kind to Home.
- Foreground pushes show a banner with no sound or badge.
- Known gaps:
  - No endpoint to mark all read or delete notifications was found.
  - Push is only registered on native; web does nothing.
  - Reminder content rules were read only in outline (`services/reminders.py`).

## Screens and components
`apps/mobile/app/notifications.tsx`, `apps/mobile/lib/push.ts` (registration), `apps/mobile/lib/notify.ts` (local reminder scheduling).

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /notifications | List own notifications, newest first | Signed-in user |
| POST | /notifications/{notification_id}/read | Mark read | Owner of the notification |
| GET | /reminders | Compute reminders and file new ones | Signed-in user |
| POST | /push-tokens | Save phone push token (204) | Signed-in user |

Under `/api/v1`, in `routes/inbox.py` and `routes/account.py`.

## Data
`notifications` (kind, title, body, read_at, push_at), `push_tokens` (token, platform). Migration `a7d2e9c4f1b3_notification_push_at`.

## Settings
`PUSH_ENABLED` (API); the per-user `notifications_enabled` preference; an EAS project id in the mobile app config.

## Tests
`apps/api/tests/test_push.py`, `test_daily_sync.py`.

## History
- 6a4372d 2026-11-29 Send push notifications for new booking notes, register phones for push, and add a notification inbox.
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.

## Related
[Nightly sync and morning summary](nightly-sync-and-morning-summary.md), [Pending bookings](pending-bookings.md), [Booking reviews](booking-reviews.md), [Email forwarding](email-forwarding.md), [Decisions and voting](decisions-and-voting.md), [Visa day tracking](visa-day-tracking.md), [Wallet and documents](wallet-and-documents.md)

*Last reviewed: 2026-12-02 against commit 662e5b6.*
