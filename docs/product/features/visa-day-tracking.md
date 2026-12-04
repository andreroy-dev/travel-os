# Visa Day Tracking
> Count the days you have stayed against a limit you choose, such as the Schengen 90/180 rule or a fixed visa allowance.

## What it does (for users)
- Start a stay log from the Visa tab of the Living screen. Choose a **90/180 log** (Schengen arithmetic) or a **countdown** with a number of allowed days.
- Starting a log records an entry today. The log then shows days counted, days left, and how many days over if you pass the limit.
- Home, the Travel Wallet and the Living screen show the tightest log. Reminders warn when 7 days or fewer are left, and when the log is over.
- Every count carries a note: it counts days in the log you entered, is not an entry decision and does not replace official immigration advice.

## How it works
- **What is counted** (`apps/api/app/services/visa_days.py`). Days present are counted inclusively: entry day and exit day both count. A stay with no exit date counts up to the day being asked about. Overlapping stays count each day once.
- **Schengen 90/180 (`schengen_90_180`).** The limit is fixed at 90. The window is the 180 days ending on the day asked (first day = that day minus 179). Any `allowed_days` sent is ignored and stored as null.
- **Countdown (`countdown`).** Counts all logged days up to the day asked against `allowed_days`. Creating a countdown without `allowed_days` returns 422 "A countdown needs the number of days you are allowed." `allowed_days` must be 1 to 3660.
- **Result fields:** `used_days`, `limit_days`, `remaining_days` (can be negative), `over_by`, `window_start` (only for 90/180), `as_of`, `counting` ("inclusive"), `disclaimer`.
- **The rule is arithmetic only.** Nothing looks up your nationality, the country you are in, or visa-exemption agreements. `country_code` is stored (two letters, upper-cased) but not used in counting.
- **Which day is "today".** The log endpoints use the server's UTC date. Reminders and the Home card use the caller's local date (X-Timezone header, then saved time zone, then UTC; see [Time zones](time-zones.md)).
- **Reminders** (`stay_reminders`, shown by `GET /reminders`): 0 to 7 days left gives "Stay days in your log"; below 0 gives "Day count exceeded".
- **Permissions.** Logs and stays are private to the user who made them. They are not tied to a trip and are not shared with trip members. A log id that belongs to someone else returns 404. Deleting a log deletes its stays.
- **Account export** includes visa logs and stays (`services/account_data.py`).

Known gaps:
- Entries are only created as "entered today". The mobile app cannot set an exit date, add an earlier entry, or edit or delete a log. The API supports a custom entry date, an exit date and deleting a log.
- The Wallet and the main Living card show only the first log in the list, not the tightest. Home picks the tightest.
- There is no API to edit or delete a single stay, and no way to list logs for a given trip.
- `allowed_days` is not validated against the `country_code`.

## Screens and components
- `apps/mobile/app/living/[id].tsx`: Visa tab (a card per log with days counted, days left and the disclaimer), the "Log stay days" sheet with "Start a 90/180 log" and "Start a countdown", and a headline strip on the main card.
- `apps/mobile/app/wallet.tsx`: stay card with a progress bar above the documents.
- `apps/mobile/components/HomeSituation.tsx`: Home "visa" card, highlighted when 7 days or fewer remain.
- `apps/mobile/components/SpaceHub.tsx`: "Local life" or "Visa and costs" entry that opens the Living screen.

## API
All paths are under `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/living/visa-logs` | List the caller's logs with stays and the current count | Signed-in user (own logs) |
| POST | `/living/visa-logs` | Create a log (`label`, `rule`, optional `country_code`, `allowed_days`) | Signed-in user |
| POST | `/living/visa-logs/{log_id}/spans` | Add a stay (`entered_on`, optional `exited_on`); 422 if exit is before entry; returns the log with its new count | Log owner |
| DELETE | `/living/visa-logs/{log_id}` | Delete a log and its stays | Log owner |
| GET | `/living/permit?travel_space_id` | The trip's residence permit with its state (`valid`, `renewal_open`, `expiring`, `expired`), days left and progress, plus `schengen_applies` | Space member |
| PUT | `/living/permit` | Add or change the permit (upsert); 422 if renewal opens after it expires or issue date is not before expiry | Space member |
| DELETE | `/living/permit?travel_space_id` | Remove the permit | Space member |
| GET | `/reminders` | Includes the stay-day reminders and permit renewal reminders | Signed-in user |
| GET | `/dashboard` | Includes `situation.visa` (label, remaining_days, limit_days) | Signed-in user |

## Data
Models `VisaLog` (`visa_logs`: user_id, label, country_code, rule, allowed_days) and `VisaSpan` (`visa_spans`: user_id, visa_log_id, entered_on, exited_on) in `apps/api/app/models/living.py`; `VisaRule` enum values `countdown` and `schengen_90_180`. Created in migration `f2fb84cb8af7_long_stay_money_memories_wallet_tools.py`. Both tables cascade on user delete; spans cascade on log delete.

## Residence permit
When you live somewhere on a residence permit, the 90/180 count does not apply. Add the permit (valid-until, optional issue date, optional renewal-opens date, default 90 days before expiry) on the Living screen. While it is valid the Schengen counter is hidden (the log is kept); once it expires the counter returns. State comes only from the dates you enter, with no lookups. Renewal and expiry reminders arrive in the Deadlines notification topic. Table `residence_permits` (migration `b2c6d0e4f8a3`), one per user and trip. Logic in `apps/api/app/services/permits.py`; tests in `apps/api/tests/test_residence_permit.py`.

## Settings
None.

## Tests
- `apps/api/tests/test_living.py`: a 90/180 log with a 10-day stay returns 10 used, 80 remaining and the "not an entry decision" disclaimer; a countdown counts only logged days.
- `apps/api/tests/test_dashboard_situation.py`: the Home visa card.

## History
- `fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.`
- `8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.`
- `662e5b6 2026-12-02 Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile.`

## Related
[Living abroad](living-abroad.md), [Home dashboard](home-dashboard.md), [Wallet and documents](wallet-and-documents.md), [Time zones](time-zones.md), [Notifications and push](notifications-and-push.md)

*Last reviewed: 2026-12-04 against commit 351f5bc + uncommitted.*
