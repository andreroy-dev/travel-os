# Shared Expense Ledger
> Split trip costs with your group Splitwise-style, see only your own balance in each currency, and settle up in part or in full.

## What it does (for users)
- On a group trip, anyone with the right role can add a trip expense: what it was for, the amount, the currency, who paid and how it is split (equally, by percent, by exact amounts or by shares).
- **One tile per person (2026-12-08):** Settle up shows one tile per person, even when they owe in two currencies (one line per currency on the tile, e.g. EUR and INR). Tapping it opens that person's amounts, each with **Mark paid** (records the full amount) and **Part payment** (amount field). Tiles only multiply with more people, never with more currencies.
- **Personal or group expense (2026-12-08):** the New expense sheet starts with **Group expense / Personal expense**. A personal expense asks for no payer or split; it is saved as your own expense on the trip (`POST /living/expenses`) and counts in your spending, not in the group balances. A group expense splits as before. Editing and booking splits stay group expenses.
- **A booking is split once (2026-12-08):** only the person who added a booking (flight, stay or activity) sees "Split this with the group", and only until it has been split. The API refuses a second split (409) and a split by anyone else (403).
- **Spending overview (2026-12-08):** Money > Spending overview shows only your own spending on the trip, per currency: your personal expenses plus your part of each shared expense (see Personal expenses).
- **Group total (2026-12-08):** a sum icon at the top right of Money opens "Group total": everything split between people on the trip, whoever paid, per currency. Personal expenses (anyone's) are not included. Every member, including viewers, can see it. It comes from `group_total` on `GET /travel-spaces/{id}/ledger`.
- Your balance card says "all settled up", "Nothing to settle yet", "You are owed X" or "You owe X", per currency.
- Each person sees only their own position. Expenses you are not in still show, dimmed, with a note that you are not part of them.
- "Settle up" opens an amount field filled with the full balance; change it to pay part. You then record "I paid" or "they paid me". Payments are visible only to the two people involved, and can be undone.
- The Activity tab lists your payments and a timeline of everything that happened.

- **Date and category:** the expense sheet has category chips with icons (Eating out, Groceries, Stay, Activities, Flights, Getting around, Shopping, Fees, Other) and a Date picker (default today).
- **Editing:** tap your own expense (or any, as owner) to open it in the same sheet and change what, amount, date, category, payer or split. Saving sends `PATCH`.
- **Splits are visible to the person who added an expense,** even when they are not part of the split.

## How it works
- **Currencies:** every expense stays in the currency it was paid in. Balances are kept per currency, so EUR 200 and ZAR 2,009 owed to the same person are two separate debts. Nothing is converted.
- **Adding** (editor or owner): payer must be on the trip (422). Equal split defaults to all members. Split people must be on the trip, at most 30 (`MAX_SHARES`). For percent, exact and shares modes, people with 0 or no value are left out and negatives are refused. Exact amounts allow 2 decimals and must add up to the amount ("The amounts add up to X, not Y."). Percent must total 100 within 0.01. Percent and shares use largest-remainder rounding and equal split gives the extra cents to the first shares, so cents never go missing (`services/money.py`).
- **Storing:** the expense row carries `ledger_amount` (equal to the amount), `fx_rate` 1 and `fx_date` "same"; the `ledger_amount` marks it as a shared expense. One `ExpenseSplit` row per person holds `member_user_id` and `ledger_amount`.
- **Deleting an expense:** only the person who added it or the trip owner (403 otherwise); 404 if it is not a shared expense on that trip.
- **Balances:** debts are netted pairwise per currency (debtor, creditor), minus recorded payments. Because payments can be any amount, partial settle-up works.
- **Payments:** two different people, both on the trip; the caller must be the payer or the receiver (403). Delete is allowed to the payer, the receiver, the recorder or the trip owner.
- **What each person sees:** the splits list of an expense only if you are in it; `your_share` and `your_effect` for you; payments involving you; a timeline of at most 100 entries.
- **Only on group trips:** the hub tiles are hidden unless the trip is a group.
- **Known gaps:**
  - `fx_rate` and `fx_date` are stored but carry no meaning ("same").
  - The older `ledger_currency` column on trips (migration `b8e2a6c4d0f7`, "trip currency, rate fixed at entry") is no longer used.
  - `services/settlement.py` is not seen used by the ledger.
  - Shared expenses also appear in the personal expenses list for the trip (see Personal expenses).

## Screens and components
- `apps/mobile/app/ledger/[id].tsx`: "Your balance" card, per-currency cards with each person and "Settle up" (amount field, confirm, "Record: I paid" or "Record: they paid me"); "Add expense" opens `components/ExpenseSheet.tsx` (owner or editor only; also used to edit) with category chips, "Paid by" chips, split tabs Equally / % / Amounts / Shares and per-person inputs; tabs "Trip expenses" and "Activity"; expense rows ("you lent", "you borrowed", Delete when allowed); empty state "No trip expenses yet ... Your own private spending stays in Expenses."
- Hub tiles "Expenses" and "Trip expenses" in `components/SpaceHub.tsx`.

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/travel-spaces/{id}/ledger` | Members, per-currency balances, expenses, your payments, timeline, `group_total` (all shared expenses per currency) | Viewer and above |
| GET | `/travel-spaces/{id}/ledger/bookings/{booking_id}` | `{split, can_split, member_ids}` for a booking (`member_ids` = the people it can be split between) | Viewer and above |
| POST | `/travel-spaces/{id}/ledger/expenses` | Add a shared expense (201). With `booking_id`: 403 unless you added the booking, 409 if already split | Editor and above |
| DELETE | `/travel-spaces/{id}/ledger/expenses/{expense_id}` | Delete an expense | The adder or the owner |
| POST | `/travel-spaces/{id}/ledger/payments` | Record a payment between two people (201) | The payer or the receiver |
| DELETE | `/travel-spaces/{id}/ledger/payments/{payment_id}` | Undo a payment | Payer, receiver, recorder or owner |

## Data
- `Expense` with ledger fields (paid_by, ledger_amount, fx_rate, fx_date, booking_id, refund_pending), `ExpenseSplit` (member_user_id, ledger_amount, name), `LedgerPayment` (from, to, amount, currency, paid_on). Models are in `apps/api/app/models/living.py`.
- Migrations: `b8e2a6c4d0f7` (ledger payments table, ledger columns on expenses and splits), `e9c3b7a5d1f2` (is_group, payment currency).

## Settings
n/a. `MAX_SHARES = 30` is a constant in code.

## Tests
- `apps/api/tests/test_ledger.py`: group total counts every split and no personal expenses; each person sees only their own position; cents never leak on uneven splits; balances per currency; an expense without you still shows but flagged; payments clear debt and are private to the two people; roles and strangers; only the adder or owner deletes an expense; inviting marks the trip as a group; a booking is split once and only by its owner; split by percent, exact and shares; the activity feed marks expenses you are not in.

## History
- d27a666 2026-12-06 UI/UX plan build: shared expense sheet with category chips, editing (PATCH), smaller buttons; splits visible to the adder.
- fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.
- ca2fab3 2026-11-29 Add the shared expense ledger.
- 62c3d66 2026-11-29 Add group vs solo trips and a Splitwise-style Trip expenses screen.
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.
- d6f6ada 2026-12-02 Make invite links personal and single-use, and have everyone join as a viewer until the owner sets their role.
- 662e5b6 2026-12-02 Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile.

## Offline and safe retries

- Adding an expense with no connection saves it on the phone and shows "Saved on this phone, it will sync". It sends when the phone is back online (see the Sync screen from the Home banner).
- Every ledger write carries an `Idempotency-Key`. The server stores the first answer in `idempotency_keys` (same transaction as the write) and replays it for a repeat, so a retry after a lost reply never adds the expense or payment twice. Reusing a key for a different kind of change returns 409.
- Not queued: deleting, settling up and other screens; they need a connection.

## Related
- [Personal expenses](personal-expenses.md)
- [Trip members and roles](trip-members-and-roles.md)
- [Activity feed](activity-feed.md)
- [Currency and FX](currency-and-fx.md)
- [Travel Spaces](travel-spaces.md)
- [Booking reviews](booking-reviews.md)

*Last reviewed: 2026-12-08 against commit 4433f1c (plus uncommitted changes).*
