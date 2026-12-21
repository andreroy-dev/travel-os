# Tools
> A packing list, a trip budget, who owes what, clocks and a currency converter, all in one screen per trip.

> **2026-12-08:** Tools is split into three profile rows: Packing, Clocks and Converter (`/tools?part=packing|clocks|converter`). The trip budget and the Shares card are no longer here; the trip budget is set and shown only in Expenses (`Set trip budget` button on the trip scope).

## What it does (for users)
- **Packing** and **Documents to bring**: two tick lists per trip. Tap an item to mark it packed; add items with a name and a type.
- **From your past trips (2026-12-22).** When Packing is locked to a trip, it suggests items you packed on other trips, leaving out anything already on this list (case-insensitive). Trips of similar length rank first. Tap **Add** to put one on this list.
- **Trip budget**: save one amount and currency for a trip. The screen compares it to what the trip has cost so far (logged expenses plus prepaid bookings, converted to your home currency) and shows what is left and a per-day figure.
- **Shares**: the other people's shares on split expenses that include your name, grouped by person and currency.
- **Clocks**: the current time in your profile time zone and in any zone saved on the trip's bookings.
- **Converter**: convert an amount between two currencies at the published rate.

## How it works
- **Trip required.** Packing, budget and shares are per trip. The screen lists the user's non-archived trips as chips and opens the one passed in (`?space=`), else the first. With no trips the lists stay empty. **2026-12-22:** with `?space=` the screen is locked to that trip: the trip chips and trip picker are hidden (`lib/spaceLock.ts`).
- **Packing.** Kind is `packing` or `document`; any other value returns 422 "Choose packing or a document checklist." Labels are trimmed, 1 to 200 characters. Items are shared by everyone in the trip (follows trip membership; viewers can read, editors and above can add, tick and delete, because write requests need editor). The app has no delete or rename button for items, only add and tick.
- **Budget.** `PUT /trip-budgets` upserts the caller's budget for the trip (amount greater than 0, up to 12 digits and 2 decimals; currency 3 letters, upper-cased). `GET` returns the amount as text and the currency, or nulls. The remaining figure is shown only when the budget currency equals the home currency of the converted spend; the per-day figure divides the budget evenly across the trip's start to end dates, inclusive.
- **Spend** comes from `GET /living/exchange?scope=trip` (see [Currency and FX](currency-and-fx.md) and [Living abroad](living-abroad.md)).
- **Shares / settlement** (`services/settlement.py`). For each expense in the trip, shares are counted only if the caller's display name is one of the split names (case-insensitive). Other people's shares are summed per name and currency. Expenses without the caller's name are counted in `skipped`. The response states the assumption that the caller paid the full amount. Currencies are never mixed. This is a view of shares, not a ledger with payments; the full ledger is in [Shared expense ledger](shared-expense-ledger.md).
- **Converter.** `GET /fx/convert` needs an amount above zero (else 422 "Enter an amount greater than zero."). It converts one amount with the cached ECB table. When no rate table can be loaded, the result has no total and a note.
- **Clocks** are computed on the phone from IANA zone names; an invalid zone shows its name instead of a time.

Known gaps:
- `GET /trip-budgets` selects the first budget row for the trip, not the caller's, while `PUT` is per user. With several members saving a budget, a member can be shown another member's figure.
- No edit or delete for packing items in the app, no categories, no sharing of packed state per person (one `packed` flag per item).
- Settlement uses names typed into splits, not member accounts; a name spelled differently from the display name is treated as someone else, so the expense is skipped.
- The model docstring says "no estimated cost of living" on purpose; the tools do not estimate anything.

## Screens and components
- `apps/mobile/app/tools.tsx`: the whole screen (trip chips, budget card, shares card, two checklists, clocks, converter sheet, item sheet, budget sheet). The "To pack" and "Documents to bring" lists appear only when they have items; otherwise an empty state shows.
- Entry points: Profile row "Packing and clocks", the trip hub (`components/SpaceHub.tsx`) and the home situation card (`components/HomeSituation.tsx`).
- Shared pieces: `CurrencyPicker` (`components/Pickers`), `Sheet`, `lib/cache` (`loadCached`).

## API
All paths are under `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/packing?travel_space_id=` | List items for a trip | Trip members |
| POST | `/packing` | Add an item (`travel_space_id`, `label`, `kind`) | Trip editors and owner |
| PATCH | `/packing/{item_id}` | Set `packed` | Trip editors and owner |
| DELETE | `/packing/{item_id}` | Delete an item (no button in the app) | Trip editors and owner |
| GET | `/packing/suggestions?travel_space_id=&limit=` | Items packed on other trips and not yet on this list (default 12, max 30) (2026-12-22) | Trip members |
| GET | `/trip-budgets?travel_space_id=` | Read the trip budget | Trip members |
| PUT | `/trip-budgets` | Save the caller's budget | Trip editors and owner |
| GET | `/fx/convert?amount=&from_currency=&to_currency=` | Convert one amount | Signed-in user |
| GET | `/settlement?travel_space_id=` | Shares owed to the caller | Trip members |

## Data
`apps/api/app/models/tools.py`:
- `packing_items`: user_id, travel_space_id (cascade), kind, label, packed, created_at.
- `trip_budgets`: user_id, travel_space_id (cascade), amount numeric(12,2), currency, created_at; unique on (user_id, travel_space_id).
Settlement reads `expenses` and `expense_splits` (see [Shared expense ledger](shared-expense-ledger.md)). Migration: `f2fb84cb8af7_long_stay_money_memories_wallet_tools.py`.

## Settings
None specific. The converter uses the FX table (see [Currency and FX](currency-and-fx.md)); the home currency and time zone come from the user's saved preferences.

## Tests
- `apps/api/tests/test_tools.py`: settlement counts only splits that include the payer; packing and budget are saved, the converter returns a total from a stubbed rate table, and the settlement endpoint reports the other person's share.
- `apps/api/tests/test_e2e_sanity.py`: all-modules run.

## History
- e757d8b 2026-12-16 Empty state, lists hidden when empty, symbols, checkbox labels for screen readers.
- `fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.`
- `d719058 2026-11-24 Fix bugs found in a full sanity pass and add an end-to-end test of every module.`
- `8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.`

## Related
[Currency and FX](currency-and-fx.md), [Living abroad](living-abroad.md), [Shared expense ledger](shared-expense-ledger.md), [Trip members and roles](trip-members-and-roles.md), [Time zones](time-zones.md), [Travel spaces](travel-spaces.md)

*Last reviewed: 2026-12-22 (commit pending) · trip-locked screen (`?space=`), packing suggestions from past trips (`GET /packing/suggestions`). Previously 2026-12-16 against commit e757d8b.*
