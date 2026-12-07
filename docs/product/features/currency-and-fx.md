# Currency and FX

> Amounts keep their own currency. A converted total is shown only as an extra, from published rates.

> **2026-12-08:** Home currency has its own page (`/currency`). Picking a currency only changes a draft; the stored value changes only when **Save** is pressed (`PUT /preferences` with `home_currency` alone). Cause of the INR-back-to-USD reset: the old onboarding home-country step overwrote the currency with the country's default; onboarding is removed, and nothing else sends `home_currency` unless the person saves it. A test (`test_partial_saves_keep_the_chosen_currency`) covers that other saves leave it untouched.

## What it does
- Expenses, ledger entries and living costs are stored in the currency entered. Totals add amounts per currency and never silently convert (see [Shared expense ledger](shared-expense-ledger.md)).
- The Tools screen can convert an amount, and living totals can show a total in the traveller's home currency.
- If no rate can be loaded, the converted total is left out and the response lists the currencies that were missing.

## How it works
- `apps/api/app/services/fx.py` loads the European Central Bank table from Frankfurter (base EUR) and keeps one saved row (`FxSnapshot`, id 1). The saved table is reused for one hour; after that it refreshes. If the refresh fails, the last saved table is returned flagged `stale`; with no table at all, nothing is converted.
- `convert()` returns per-currency lines, a total in the home currency, the rate date, and a note.
- Currency codes are validated (`ensure_currency`).

## API
`GET /api/v1/tools/fx/convert` and the living expenses endpoint's home-currency total (see [API reference](../api-reference.md)).

## Data
`fx_snapshots` (one row). See [Data model](../data-model.md).

## Related
[Tools](tools.md), [Living abroad](living-abroad.md), [Personal expenses](personal-expenses.md), [Shared expense ledger](shared-expense-ledger.md)

*Last reviewed: : 2026-12-08 against commit 4433f1c (plus uncommitted changes)*
