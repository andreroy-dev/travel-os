# Living Abroad
> Run a months-long stay from one place: monthly costs and budget, the places you use, notes on your area, local events and your stay-day count.

## What it does (for users)
- Each Travel Space has a "Living in <place>" screen for long stays. It shows your current stay, this month's money, and four sections: Money, Services, Area and Visa.
- **Money.** Log one-off expenses, add monthly costs such as rent or a gym, and set a budget for the month. The month card shows expenses, monthly costs, the combined total and how much of the budget is left.
- **Services.** Save the places you already use (gym, coworking, grocery, cafe and so on). The app does not look anything up for you.
- **Area.** Keep notes on a neighbourhood, and events you found. A safety note is only saved together with the source you name.
- **Visa.** A shortcut to log stay days (see [Visa day tracking](visa-day-tracking.md)).
- Totals add the amounts you typed. Different currencies stay separate and nothing is converted or estimated.

## How it works
- **Access.** Every record belongs to a Travel Space. `owned()` checks trip membership and role, so any member of the space may use these routes; a record without a space stays private to its author. All lookups go through `_space(...)`, which returns 404 if the caller has no access to the trip. (Visa logs are the exception: they are per user, not per trip.)
- **Month totals** (`month_totals` in `services/living_summary.py`). For a year and month, per currency: sum of expenses whose `spent_on` falls in the month, plus every recurring cost active in the month, equals `combined`. A recurring cost is active when it starts on or before the month's last day and has not ended before the month's first day; it counts in full for any active month (no part-month proration). The row also carries `budget` and `remaining` (budget minus combined) when a budget exists in the same currency; otherwise both are null.
- **Expenses.** Need a date (`spent_on`), else 422 "An expense needs the date you paid it." Amount must be above zero with two decimals; currency is three letters, upper-cased. `split_with` may name up to 12 people; the amount is split evenly in cents, the first people taking any leftover cent, and stored as `ExpenseSplit` rows. Deleting an expense removes its splits.
- **Monthly costs.** Need `starts_on`, else 422. `ends_on` is optional.
- **Budget.** `PUT /living/budget` is an upsert keyed on user, space, year, month: setting it again changes the amount and currency.
- **Neighbourhood notes.** A `safety_note` without `safety_source` is refused with 422. The mobile sheet currently writes the same text typed in the "Safety source" box to both fields, and offers only the name and that box.
- **Events.** Need a title and a date. `source_url` must be an http or https address, else 422. The mobile sheet saves today's date as the event date and has no date picker.
- **Exchange view** (`GET /living/exchange`). Converts per-currency totals to the user's home currency using stored rates (see [Currency and FX](currency-and-fx.md)). `scope=trip` includes prepaid booking prices unless `include_bookings=false`; `scope=month` uses the current UTC month. Cancelled bookings drop out.
- **Assistant context.** `assistant_context` feeds this month's non-zero totals and local service names to the [AI companion](ai-companion.md).
- **Home.** The long-stay Home card uses the same monthly totals (see [Home dashboard](home-dashboard.md)).

Known gaps:
- **Your spending only (2026-12-08).** `GET /living/expenses`, `/living/summary` and `/living/exchange` now count only what the caller spent on the trip: their personal expenses in full, plus their own part (split) of each shared expense, even when they paid the whole bill. Shared expenses they are not part of, and other people's personal expenses, are left out. What they owe is already inside their splits, so it is not added again. On a group trip prepaid bookings are not added (their split is). Amounts stay in their own currency. The expense list's `amount` is the caller's part.
- (Superseded by the note above) `GET /living/expenses` returned all expenses of the trip, not only the caller's. For trips with several members this is the shared view; the shared ledger fields (`paid_by`, `ledger_amount`, `fx_rate`, `refund_pending`) exist on the model but are set by the ledger routes, not by this feature (see [Shared expense ledger](shared-expense-ledger.md)).
- The mobile Services sheet offers only five of the eleven service categories the API accepts (gym, coworking, grocery, cafe, other), and no address or notes fields. Neighbourhood notes in the UI have no accommodation, transport, distance or amenities fields, though the API accepts them.
- Neighbourhoods, events and services can be created and deleted but not edited. The API has delete routes for all of them.
- The Visa tab lists every log, but the headline card on the main screen shows only the first one.

## Screens and components
- `apps/mobile/app/living/[id].tsx`: the Living screen. Stay card, month cards with progress bar, "Your places", recurring costs, visa headline (hidden while a residence permit is valid), residence permit card and sheet, tab bar (Money, Services, Area, Visa) and an add sheet for each record type. Costs use the living category chips from `lib/categories.ts` (Eating out, Groceries, Shopping, Rent, Deposit, Bills, Transport, Fitness, Going out, Other).
- `apps/mobile/app/expenses.tsx`: the Expenses screen reached from the month card (trip and month scope, exchange total).
- `apps/mobile/components/MoneyRow.tsx`: one money line with a confirm-before-delete control.
- `apps/mobile/components/Pickers.tsx` (`ChoicePicker`, `CurrencyPicker`) and `Sheet.tsx`: pickers and the bottom sheet.
- `apps/mobile/components/HomeSituation.tsx`: "Local life" card linking here.

## API
All paths are under `/api/v1`. "Space member" means a member of the Travel Space with enough role; see [Trip members and roles](trip-members-and-roles.md).

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/living/summary?travel_space_id&year&month` | Month totals per currency with budget and remaining | Space member |
| GET | `/living/expenses?travel_space_id` | List expenses with splits, newest first | Space member |
| POST | `/living/expenses` | Add an expense (optional `split_with`) | Space member |
| DELETE | `/living/expenses/{record_id}` | Delete an expense | Space member |
| GET | `/living/exchange?travel_space_id&scope&include_bookings` | Totals converted to home currency | Space member |
| GET / POST | `/living/recurring` | List / add monthly costs | Space member |
| DELETE | `/living/recurring/{record_id}` | Delete a monthly cost | Space member |
| PUT | `/living/budget` | Set or change a month's budget | Space member |
| GET / POST | `/living/services` | List / add local services | Space member |
| DELETE | `/living/services/{record_id}` | Delete a service | Space member |
| GET / POST | `/living/neighbourhoods` | List / add neighbourhood notes | Space member |
| DELETE | `/living/neighbourhoods/{record_id}` | Delete a note | Space member |
| GET / POST | `/living/events` | List (by date) / add events | Space member |
| DELETE | `/living/events/{record_id}` | Delete an event | Space member |
| GET / PUT / DELETE | `/living/permit` | Residence permit with state and renewal window (see [Visa day tracking](visa-day-tracking.md)) | Space member |
| GET / POST / DELETE | `/living/visa-logs` ... | Visa logs (covered in [Visa day tracking](visa-day-tracking.md)) | The log's owner |

## Data
Models in `apps/api/app/models/living.py`, created in migration `f2fb84cb8af7_long_stay_money_memories_wallet_tools.py` (ledger columns and `ledger_payments` came later in `b8e2a6c4d0f7_expense_ledger.py` and `e9c3b7a5d1f2_group_trips_and_multi_currency_ledger.py`):
- `RecurringCost`: name, category (`CostCategory`: rent, deposit, utilities, groceries, transport, fitness, entertainment, other), amount, currency, starts_on, ends_on.
- `Expense`: name, category, amount, currency, spent_on, plus ledger fields and `booking_id`.
- `ExpenseSplit`: expense_id, name, amount, member_user_id, ledger_amount.
- `MonthlyBudget`: year, month, amount, currency; unique per user, space, year, month.
- `LocalService`: name, category (`ServiceCategory`), address, notes.
- `NeighbourhoodNote`: name and accommodation, transport, distance, amenities and safety notes, safety_source.
- `LocalEvent`: title, starts_on, place_label, source_url.
- `VisaLog` and `VisaSpan`: see [Visa day tracking](visa-day-tracking.md).

Services: `living_summary.py` (totals) and `money.py` (`month_bounds`, `recurring_is_active`, `add_by_currency`, `even_split`, `weighted_split`, `money_text`).

## Settings
None specific. The exchange view uses the user's home currency preference.

## Tests
- `apps/api/tests/test_living.py`: currencies are never mixed and a recurring cost counts for the whole month; money, services, notes and events sum what was entered and do not create a booking; budget remaining is per currency; a safety note without a source is refused (422); the assistant reply includes the month totals and service names; visa counts.
- `apps/api/tests/test_dashboard_situation.py`: long-stay Home facts.

## History
- d27a666 2026-12-06 UI/UX plan build: money sheet uses the shared living category chips.
- `fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.`
- `8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.`
- `ca2fab3 2026-11-29 Add the shared expense ledger: one trip currency, rate fixed at entry, splits linked to members, balances, suggested settle-up transfers and payments, with a mobile Split costs screen.`
- `62c3d66 2026-11-29 Add group vs solo trips and a Splitwise-style Trip expenses screen with per-currency balances, partial settle-up, per-person views and a payments log. Share invite links that open in Expo Go.`
- `92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.`

## Related
[Home dashboard](home-dashboard.md), [Visa day tracking](visa-day-tracking.md), [Shared expense ledger](shared-expense-ledger.md), [Personal expenses](personal-expenses.md), [Currency and FX](currency-and-fx.md), [Travel spaces](travel-spaces.md), [Trip members and roles](trip-members-and-roles.md), [AI companion](ai-companion.md)

*Last reviewed: 2026-12-06 against commit d27a666.*
