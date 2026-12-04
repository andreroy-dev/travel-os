# AI planner
> Describe a trip in your own words and get a draft of stays and days to vote on, built from real listings. Nothing is booked.

## What it does (for users)
- On a trip, the **Plan with AI** tile opens a screen. Type a request such as "5 days in Lisbon from 2027-05-10, food and walking". The planner turns it into a **brief** (where, dates, travellers, budget, pace, interests) that you check.
- **Draft the plan** adds open decisions to the trip: one "Where to stay" decision and one decision per day with a short theme. Each has up to three options, each with a provider and a link (live listings with price where a live provider is on, otherwise provider link cards).
- Nothing is booked or charged. The group votes in Decisions as usual. Running the draft again adds nothing that already exists.
- A day with no listing behind it is left out rather than invented. Drafts are limited to 14 days and need start and end dates (taken from the request or the trip).
- Not built yet: voice entry, the free allowance and paywall, and an "iterate" step to refine a draft.

## How it works
- `POST /planner/brief` (any signed-in user; with `travel_space_id` the caller must be a contributor). With the model gateway on, one call (task `planner_brief`) extracts the brief as JSON; otherwise a simple rule pulls the destination, an ISO date and "N days". Code then validates everything: destination required (422 "Say where you want to go."), dates swapped if reversed, length capped at 14 days, travellers 1 to 20, budget and pace limited to the allowed values, up to 6 interests. Missing values fall back to the traveller's profile and trip dates. It writes nothing.
- `POST /travel-spaces/{id}/planner/draft` (contributor or above) re-validates the brief, then builds slots in code. The model (task `planner_draft`) only suggests day themes; if it is off or its answer is not a list of the right length, themes come from interests. Options come from `registry.search` (live) then `registry.cards` (links); the provider query carries the destination country (so only providers serving it are used) and the traveller's home currency. Live options keep `provider_id`, `external_id` and the query, so the price watch re-checks them. A slot is created only when it has at least one sourced option. Slots whose title already exists on the trip are skipped. Options are saved as Proposed with the note to check the provider. An audit entry records the draft.
- **AI firewall:** the model sees only the typed request and the profile's planning fields (country, budget, pace, interests, party, group size) for the brief, and only destination, day count, interests and pace for themes. Never names, email, ids, documents, bookings or the ledger. Output is checked in code, and the model cannot write anything itself.
- Model calls go through the gateway, so caps, the kill switch and usage logging apply.

## Screens and components
- `apps/mobile/app/planner/[id].tsx`, opened from the "Plan with AI" tile in `components/SpaceHub.tsx`.

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | /planner/brief | Turn a request into a validated brief | Signed-in user |
| POST | /travel-spaces/{id}/planner/draft | Save the brief as open decisions with sourced options | Contributor and above |

## Data
No new tables. Uses `slots`, `slot_options`, `audit_logs` and `ai_usages` (tasks `planner_brief`, `planner_draft`).

## Settings
The `AI_*` and `OPENAI_API_KEY` settings, see [AI companion](ai-companion.md). Live options also depend on provider keys (`LITEAPI_API_KEY`, `VIATOR_API_KEY`, `TRAVELPAYOUTS_TOKEN`, `GOOGLE_PLACES_API_KEY`).

## Tests
`apps/api/tests/test_planner.py` (brief validation, proposals-only and repeatable draft, dates and role checks, firewall prompt check).

## History
- 0b16c83 2026-12-04 Planner brief and draft (PRD v4 A9).
- (uncommitted) 2026-12-05 Provider queries use the destination country and home currency; live options are price-watched.

## Related
[Decisions and voting](decisions-and-voting.md), [Discover and providers](discover-and-providers.md), [AI companion](ai-companion.md)

*Last reviewed: 2026-12-05 against commit 2d3348c + uncommitted.*
