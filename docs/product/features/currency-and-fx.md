# Currency and FX

> Amounts keep their own currency. A converted total is shown only as an extra, from published rates.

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

*Last reviewed: 2026-12-02 against commit 662e5b6.*
