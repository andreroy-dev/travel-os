# Personal Expenses
> Log your own spending by trip or by month, keep every currency separate, and see a converted total only when you ask for one.

## What it does (for users)
- The Expenses screen switches between a Trip view and a Monthly view. A hero card shows what you have spent so far, one line per currency.
- Tap the hero card for "Total in <your home currency>": each currency with the rate used, a note and the rate date.
- "Booked in advance" shows what the trip's bookings already cost. "By category" breaks spending down by category, each with its icon.
- Add an expense with what, amount, currency (defaults to your home currency), category chips (Eating out, Groceries, Stay, Activities, Flights, Getting around, Shopping, Fees, Other; from `lib/categories.ts`) and date. On a group trip the sheet has no "split with" field; a link "Paid for others too? Split it in Money" opens the trip ledger's add sheet instead. The Money page's own sheet also offers **Personal expense** (saved here, not split) next to **Group expense**. Older expenses keep their "split with" names and older categories still show with their own label.
- The Monthly view shows your budget ("Budget X · Y left") and recurring costs.
- **Budget progress (trip view):** if the trip has a budget (`GET /trip-budgets`), the hero shows a progress bar, "of <budget>", the daily average so far against the daily target, and days left (`lib/budget.ts`, computed from trip dates). Over budget turns the bar coral. Only spend in the budget's currency counts.
- **Group balance (group trips):** a card from the shared ledger shows who owes whom and a "Record settlement" button that opens the trip ledger. It says payment happens outside the app and nothing moves money.

- **Date:** the Add expense sheet has a Date picker (default today), so past spending can be logged on the right day and month.

## How it works
- **Your spending only (2026-12-08).** `GET /living/expenses`, `/living/summary` and `/living/exchange` now count only what the caller spent on the trip: their personal expenses in full, plus their own part (split) of each shared expense, even when they paid the whole bill. Shared expenses they are not part of, and other people's personal expenses, are left out. What they owe is already inside their splits, so it is not added again. On a group trip, a booking that was split counts through its splits; the caller's own priced bookings that were never split (for example flights only they paid for) are counted in full as their spending, shown in the list as "from your booking" (no delete: manage them under Bookings). Cancelled bookings drop out. **The trip budget is per person:** `GET /trip-budgets` returns the caller's own budget, so two people on one trip can each have a different one. Amounts stay in their own currency. The expense list's `amount` is the caller's part.
- **Totals add what you entered.** `GET /living/summary` returns month totals per currency (expenses, recurring costs, combined, budget, remaining) with the note "Totals add the amounts you entered. Nothing is converted or estimated."
- **Conversion** (`GET /living/exchange`) is for display only. It converts each currency into `UserPreference.home_currency` (default USD) with the latest rates; `scope=trip` can add booked costs from non-cancelled bookings (`include_bookings`). A missing rate shows no total rather than a guess.
- **Rates** (`services/fx.py`): the table comes from the Frankfurter service (base EUR, 10 second timeout) and is cached in one `FxSnapshot` row for one hour (`TTL`). If a refresh fails, the last saved table is used and flagged `stale`; with no saved table there is no conversion. The screen then says "Rate date ... last saved table, the refresh did not succeed".
- **Adding:** name 1 to 200 characters, amount above zero, 3-letter currency, and a date (422 "An expense needs the date you paid it."). Up to 12 "split with" names (422 beyond that); they split evenly with cents handled by `even_split`.
- **Deleting:** checks ownership through `owned()`: a record on a trip follows the trip's rules, a record with no trip is private to its creator.
- **Recurring costs:** need a start date; end date is optional.
- **Monthly budget:** one per user, trip, year and month (`PUT /living/budget`, set from the Local life screen). The Expenses screen only displays it.
- **Known gaps:**
  - `GET /living/expenses` filters by trip, not by user. Shared-ledger expenses (which carry `ledger_amount`) and other members' expenses on the trip can show in this list. The month totals do filter by user.
  - Receipt scan picks an image but does not read it: "The picture is not read. Type the amount from the receipt."
  - "Split with" is free text, not tied to trip members.

## Screens and components
- `apps/mobile/app/expenses.tsx`: Trip / Monthly switch, trip chips (non-archived trips), hero card and "Total in" sheet, Booked in advance card (trip view), By category card, list of 8 with "Show all N", expense rows with delete and "Shares: ..." line, "Add expense" sheet, receipt picker. Uses a local cache so it shows last data offline.
- `apps/mobile/app/living/[id].tsx`: sets the monthly budget (see Living abroad).

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/living/summary?travel_space_id&year&month` | Month totals per currency, budget, remaining | Viewer and above |
| GET | `/living/expenses?travel_space_id` | Expenses, newest first, with splits | Viewer and above |
| POST | `/living/expenses` | Add an expense | Editor and above on a trip; owner of a private record |
| DELETE | `/living/expenses/{record_id}` | Delete (204) | As per ownership rules |
| GET | `/living/exchange?travel_space_id&scope=trip\|month&include_bookings=true` | Totals converted to home currency | Viewer and above |
| GET / POST / DELETE | `/living/recurring` | Recurring costs | Editor and above for writes |
| PUT | `/living/budget` | Set a monthly budget (year 2000 to 2100, month 1 to 12, amount above 0) | Editor and above |

## Data
- `Expense` (user_id, travel_space_id, name 200, category, amount, currency, spent_on, plus ledger fields; see Shared expense ledger), `ExpenseSplit` (name 120, amount), `RecurringCost`, `MonthlyBudget` (unique per user, trip, year, month), `FxSnapshot` (one row).
- Categories (`CostCategory`): rent, deposit, utilities, groceries, transport, fitness, entertainment, other.
- Migrations: `f2fb84cb8af7` (expenses, splits, budgets, recurring costs), `b8e2a6c4d0f7` (ledger columns). The migration for `refund_pending` was not identified.

## Settings
n/a. The rate source URL and the one-hour cache time are constants in `services/fx.py`.

## Tests
- `apps/api/tests/test_living.py`: currencies stay separate and a month is full when active; records sum what was entered and do not invent a booking.
- `apps/api/tests/test_fx.py`: conversion into the home currency, a missing currency gives no invented total, rates refresh after an hour, fresh rates are not fetched again.
- `apps/api/tests/test_e2e_sanity.py`: expense create and list.

## History
- d27a666 2026-12-06 UI/UX plan build: category chips with icons; on group trips splitting moves to the shared ledger.
- fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.
- d719058 2026-11-24 Fix bugs found in a full sanity pass and add an end-to-end test of every module.
- 8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.

## Related
- [Shared expense ledger](shared-expense-ledger.md)
- [Currency and FX](currency-and-fx.md)
- [Living abroad](living-abroad.md)
- [Bookings](bookings.md)
- [Travel Spaces](travel-spaces.md)

## 2026-12-22: opened from a trip

Opened with `?space=<trip>` (from a trip hub tile), Expenses is locked to that trip: the trip picker is hidden (`apps/mobile/lib/spaceLock.ts`). Opened without it, the picker still shows.

*Last reviewed: 2026-12-22 (commit pending) · trip lock from `?space=`. Previously 2026-12-08 against commit 424e1c0 (plus uncommitted changes).*
