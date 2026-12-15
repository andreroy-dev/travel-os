# Notifications and push

> An in-app inbox plus phone pushes for bookings, reviews, reminders and the morning summary.

## What it does (for users)
- The priming screen (`notify-prime.tsx`) now shows an animated example notification, tagged "Example", before the system prompt. It still appears after the first trip is created.
- A notifications screen lists everything that needs your attention, grouped Today and Earlier with an unread dot. Filter chips: All, Votes, Bookings, Money. **Mark all read** clears the unread count. Tapping one marks it read and opens the right tab. Tapping a push about a price change, a sold-out option, a vote deadline or a decision opens that trip's Decisions; other pushes open the notifications screen.
- **Notification settings** (Profile): per trip, switch New suggestions, Votes, Decisions, Not booked yet and Deadlines on or off. Booking changes are always on. A muted topic creates no notification at all.
- **Quiet hours:** a start and end time (24-hour, in your time zone, can span midnight). Alerts inside the window are saved in the inbox and their push waits until the window ends.
- Phone push alerts arrive for new items when notifications are allowed on the phone and switched on in Profile.
- **When the app asks:** never at launch. After you create your first trip, and only if the phone has not been asked yet, a "Get reminders that matter" screen explains what you would get (leave-by times, price drops, votes from your group) with "Turn on notifications" and "Not now". "Turn on" shows the system prompt and saves the answer as `notifications_enabled`. "Not now" keeps the system prompt unused, and Notification settings then shows "Turn on notifications on this phone".
- Trip alerts: a price on a decision option changed, an option sold out, a vote closes tomorrow (only if you have not voted), a decision was opened, reopened or booked.
- Reminders cover upcoming flights and check-ins, open itinerary gaps, visa stay limits, expiring documents and trip votes.
- Imports overnight are bundled into one morning note, see [Nightly sync and morning summary](nightly-sync-and-morning-summary.md).

## How it works
- `notify()` saves a notification row (user, kind, title, body) and queues a push. Kinds seen in code: booking_import, booking_pending, import_needs_review, booking_review, nightly_summary, gmail_reconnect, forward_sender, forward_rejected, forward_gmail_confirm, flight_tomorrow, check_in_tomorrow, open_gap, plus slot_* (slot_new, slot_option, slot_vote_changed, slot_decided, slot_reopened, slot_booked, slot_tie, slot_not_booked), price_changed, option_unavailable, deadline and member_joined from the voting, price watch and members features.
- Push: at launch the app registers only if permission was already granted (`registerForPush(token, enabled, ask)` asks only when `ask` is true, from the priming screen). It gets an Expo push token (needs an EAS project id) and sends it to `POST /push-tokens`. The server sends through Expo's push service after the database commit (so a rolled-back change sends nothing), with sound and the notification kind as data. Failures are logged and swallowed; the call has a 5 second timeout. Only tokens beginning `ExponentPushToken[` or `ExpoPushToken[` are used.
- Pushes are skipped when `PUSH_ENABLED` is off, and held during the nightly sync run. A notification can carry `push_at`, meaning a push is still owed; the nightly job sends it once due if still unread.
- `GET /reminders` computes reminders from bookings, stay gaps, visa stays, documents and slots, and writes a notification for any not already present as unread. It also returns them to the app, which schedules a local note at 09:00 on the day (`apps/mobile/lib/notify.ts`), once per reminder.
- In the app, tapping a notification routes by kind: booking_pending, import_needs_review to Home; booking_import, slot_*, member_joined to Trips; any other kind to Home.
- Foreground pushes show a banner with no sound or badge.
- Topic mapping (`services/notification_prefs.py`): slot_option, price_changed and option_unavailable are suggestions; slot_new, slot_tie, slot_vote_changed are votes; slot_decided and slot_reopened are decisions; slot_not_booked is not_booked; deadline is deadlines. `notify(..., travel_space_id)` checks the per-trip mute, then `notifications_enabled` (saved, no push), then quiet hours (`push_at` set to the end of the window; `send_owed_pushes` sends it). Inbox groups: votes, bookings, money, other (`group_of(kind)`); price_changed and option_unavailable are under votes, slot_booked and deadline under bookings.
- Known gaps:
  - No endpoint to delete notifications.
  - Push is only registered on native; web does nothing.
  - Reminder content rules were read only in outline (`services/reminders.py`).

## Screens and components
`apps/mobile/app/notifications.tsx` (inbox with Today and Earlier headings, a symbol per type and a "Nothing new" empty state), `app/notification-settings.tsx`, `app/notify-prime.tsx` (priming screen, a modal), `apps/mobile/lib/push.ts` (registration and `pushNotAskedYet()`), `apps/mobile/lib/notify.ts` (local reminder scheduling).

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /notifications | List own notifications, newest first | Signed-in user |
| GET | /notifications?group=&space_id=&unread= | Filtered list; each item has `travel_space_id` and `group` | Signed-in user |
| GET | /notifications/unread-count | `{unread}` | Signed-in user |
| POST | /notifications/read-all | Mark every notification read, returns `{unread: 0, marked}` | Signed-in user |
| GET, PUT | /travel-spaces/{id}/notification-settings | Per-trip topic switches (own, any member) | Trip member |
| POST | /notifications/{notification_id}/read | Mark read | Owner of the notification |
| GET | /reminders | Compute reminders and file new ones | Signed-in user |
| POST | /push-tokens | Save phone push token (204) | Signed-in user |

Under `/api/v1`, in `routes/inbox.py` and `routes/account.py`.

## Data
`notifications` (kind, title, body, read_at, push_at, travel_space_id), `space_notification_prefs` (user, trip, five topic booleans), `user_preferences.quiet_start/quiet_end`, `push_tokens` (token, platform). Migrations `a7d2e9c4f1b3_notification_push_at`, `a1b5c9d3e7f2_notification_prefs_and_settings`.

## Settings
`PUSH_ENABLED` (API); the per-user `notifications_enabled` preference; an EAS project id in the mobile app config.

## Tests
`apps/api/tests/test_push.py` (push data carries the trip id), `test_daily_sync.py`, `test_settings_notifications.py` (groups, filters, read-all, mute, quiet hours), `test_price_watch.py` (price and deadline alerts).

## History
- (uncommitted) 2026-12-16 Inbox: day headings, symbols instead of emoji, empty state.
- d27a666 2026-12-06 UI/UX plan build: permission is no longer asked at launch; priming screen after the first trip; button in Notification settings.
- 6a4372d 2026-11-29 Send push notifications for new booking notes, register phones for push, and add a notification inbox.
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.

## Related
[Nightly sync and morning summary](nightly-sync-and-morning-summary.md), [Pending bookings](pending-bookings.md), [Booking reviews](booking-reviews.md), [Email forwarding](email-forwarding.md), [Decisions and voting](decisions-and-voting.md), [Visa day tracking](visa-day-tracking.md), [Wallet and documents](wallet-and-documents.md)

*Last reviewed: 2026-12-16 against commit 77b82d4 (plus uncommitted changes).*
