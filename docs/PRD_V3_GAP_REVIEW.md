# PRD v3 vs the codebase: gap review

Reviewed 4 December 2026 against `main`-line branch `testing-fixes-dec2` (commit `c5d0acd`).
Sources: `Travel OS — PRD v3 (Final).pdf`, `Travel OS — PRD v3 Addendum.docx`, the repo and `docs/product/`.
Status: **Done** (built and tested), **Partial** (built, with known holes), **Missing** (not in code).

## Health checks run

| Check | Result |
|---|---|
| API test suite (`uv run pytest`) | 147 passed |
| Mobile type check (`tsc --noEmit`) | No errors |
| Mobile lint | **Cannot run.** `eslint` is not a dependency of `apps/mobile` (`package.json` has `"lint": "expo lint"` but no `eslint` package, and `eslint.config.js` imports `eslint/config`). Fix: `npx expo install eslint eslint-config-expo` then re-run. |
| Existing end-to-end tests | `test_e2e_sanity.py`, `test_sync_sanity.py` pass. No mobile UI tests exist, so screens and animations are checked by hand only. |

## Release 1: core foundation

| PRD item | Status | Notes |
|---|---|---|
| Auth, profile, home and residency country | Done | Supabase auth, usernames, `user_preferences`. |
| Travel Spaces with states, stays, journeys | Done | Statuses move by date (Dec 2 fix). |
| Saved places | Partial | Saved links exist; no edit, no delete button, notes and trip hidden. |
| Manual bookings | Done | |
| Gmail with multi-account | Partial | Works; Dec 2 sanity checks added. AI question step deliberately deferred. |
| Forwarding address | Done | SPF/DKIM checks present. |
| Share extension | **Missing** | No iOS share extension. |
| Upload ingestion (PDF, screenshot) | Done | Extraction pipeline with pending-booking review. |
| Barcode and .pkpass ingestion | **Missing** | No BCBP or pkpass parsing in API or app. |
| Booking identity and dedup | Done | |
| Document vault, encryption, masking, grants, retention, biometric lock | Done | Phase 3b. |
| Audit log | Done | |
| Unified itinerary | Done | |
| Adaptive dashboard | Done | Includes "Day N in <place>" (Dec 2). |
| Initial AI assistant | Done | gpt-4o-mini, 30 requests per user per day. |
| Onboarding captures preferences | **Partial, top priority** | 247-line `onboarding.tsx` collects little; most preference entry sits in the cluttered profile (`TravelProfile.tsx`). |

## Release 2: discovery and collaboration

| PRD item | Status | Notes |
|---|---|---|
| Destination, activity, stay discovery | Partial | Saved links plus Booking.com, Airbnb and Google Hotels search links. No live feed. |
| "Where should I go?" and cold-start recommendations | **Missing** | |
| Provider framework and capability matrix | Partial | `ProviderAdapter` scaffold with nothing registered. `docs/PROVIDER_APIS.md` researched candidates (LiteAPI, Viator, Google Places first). |
| Comparison, affiliate readiness | Partial | Booking.com affiliate ID only; the 2025 network change may invalidate `aid=`. |
| Outlook | **Missing** | |
| Calendar read | **Missing** | No EventKit or expo-calendar. |
| Invitation-only shared Spaces, roles | Done | Owner, editor, contributor, viewer. Personal single-use invites (Dec 2). |
| Presence | **Missing** | |
| Suggestions and voting | Done | Decisions with ties, owner call and reminders. |
| Not-booked nudge | Done | `slot_not_booked`. |
| Whoever-books-pays and expense ledger | Done | Four split types, per-currency balances, partial settle-up. |
| Guest participants in a split | **Missing** | PRD marks it proposed. |
| Decisions synced with live stays and activities | **Missing** | Decisions have free-text options only; no provider, link, image or rating field. |

## Releases 3 to 6

| PRD item | Status | Notes |
|---|---|---|
| Contextual assistant, natural-language itinerary | Partial | Assistant exists; conversational actions limited. |
| Weather, notifications | Partial | Expo push and inbox builder exist; weather minimal. |
| Long stay (monthly budgets, recurring, visa days, coworking) | Done / Partial | `living`, `visa_days`, `stay_coverage` present; local events and neighbourhood research thin. |
| Memories (photo picker, map, albums, journals) | Partial | Memories screen and map exist; AI recap and authorised photo sync not verified. |
| Travel wallet, documents, receipts, multi-currency | Done | |
| Offline documents and maps | Partial | Document offline exists; offline maps missing. |
| Pre-departure checklist (passport validity, insurance, card notice) | Partial | Checklist exists, coverage of every PRD item unverified. |

## Releases 7 and 8

Monetisation (premium, sponsored listings, conversion tracking) and Community (trip posts, join requests, public journals) are **Missing** by design. No analytics or error tracking (PostHog, Sentry) is wired either; worth adding before real users.

## Fixes needed, ordered

1. **Onboarding redesign** (the user's stated first change). Collect profile preferences there, then trim `TravelProfile.tsx` to a compact summary.
2. **Restore mobile lint** (see above) so style and hooks errors surface.
3. **Add error and usage tracking** (Sentry or similar) before wider testing.
4. **Mark-as-booked UX:** "Mark as booked" in decisions asks for a pasted booking id. Replace with a picker.
5. **Past-trip cleanup:** existing trips with bad dates from the 16 October sync are not rewritten. Add a one-tap "fix dates" or edit them.
6. **Ledger form gaps:** no date or category picker on a new expense.
7. **Dead code:** `services/settlement.py` and trip `ledger_currency` appear unused; remove or document.
8. **Affiliate link check:** verify the Booking.com `aid=` still tracks.
9. **Missing ingestion:** pkpass, barcode, share extension (Release 1 items still open).
10. **Animation and design pass:** `components/motion.tsx` and `ui.tsx` give a base; no screen has been performance-checked on device. Do this per screen alongside the onboarding work.

## Suggested order after onboarding

Core flow checks on device (sign-in, create trip, forward a booking, Gmail sync, invite and join, add split expense, wallet document), then provider-synced decisions (LiteAPI and Viator first), then pkpass and barcode.
