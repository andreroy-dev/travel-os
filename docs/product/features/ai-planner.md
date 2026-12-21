# AI planner
> Describe a trip in your own words and get a draft of stays and days to vote on, built from real listings. Nothing is booked.

## What it does (for users)
- On a trip, the **Plan with AI** tile opens a screen. Type a request such as "5 days in Lisbon from 2027-05-10, food and walking". The planner turns it into a **brief** (where, dates, travellers, budget, pace, interests, and the cities with nights in each) that you check. "3 nights in Lisbon and 2 nights in Porto" shows a Cities row "Lisbon 3n → Porto 2n".
- **Draft the plan** adds open decisions to the trip: one "Where to stay" decision and one decision per day with a short theme. Each has up to three options, each with a provider and a link (live listings with price where a live provider is on, otherwise provider link cards).
- Drafting also saves the cities as the trip's city plan, so every itinerary day shows its city (see [Trip cities](trip-cities.md)).
- Nothing is booked or charged. The group votes in Decisions as usual. Running the draft again adds nothing that already exists.
- A day with no listing behind it is left out rather than invented. Drafts are limited to 14 days and need start and end dates (taken from the request or the trip).
- **Free drafts (2026-12-21, uncommitted).** On Free, a "1 free draft left this month" chip shows in the planner when one is left, and "No free drafts left this month" at zero. When the drafts are used up, a sheet offers Edit by hand, or Get Premium and then retry the draft. When AI is paused, the planner shows a resting card with Edit by hand instead. Details: [Premium and costs](premium-and-costs.md#limit-moments-nudges-and-the-resting-state-2026-12-21-uncommitted).
- Not built yet: voice entry and an "iterate" step to refine a draft.

## How it works
- `POST /planner/brief` (any signed-in user; with `travel_space_id` the caller must be a contributor). With the model gateway on, one call (task `planner_brief`) extracts the brief as JSON; otherwise a simple rule pulls the destination, an ISO date, "N days" and, when the request names two or more "N nights in City", the `stops`. Code then validates everything: destination required (422 "Say where you want to go."), dates swapped if reversed, length capped at 14 days, travellers 1 to 20, budget and pace limited to the allowed values, up to 6 interests, `stops` (city and nights, in order; the destination falls back to the stop names). Missing values fall back to the traveller's profile and trip dates. It writes nothing.
- `POST /travel-spaces/{id}/planner/draft` (contributor or above) re-validates the brief, then builds slots in code. With the model gateway on, the draft first checks the free plan's allowance (`FREE_MONTHLY_DRAFTS`, default 3 a month, Premium unlimited); over the limit the request returns 429 `code: draft_limit`. The model (task `planner_draft`) only suggests day themes, reading the shared city guide for each stop (up to 3 stops, created once per city, see [City guides](city-guides.md)); if it is off or its answer is not a list of the right length, themes come from interests. Options come from `registry.search` (live) then `registry.cards` (links); the provider query carries the destination country (so only providers serving it are used) and the traveller's home currency. Live options keep `provider_id`, `external_id` and the query, so the price watch re-checks them. A slot is created only when it has at least one sourced option. Slots whose title already exists on the trip are skipped. Options are saved as Proposed with the note to check the provider. With `stops`, the draft replaces the trip's planned cities (`trip_cities.replace_plan`) and returns the laid-out `stops`. An audit entry records the draft.
- **AI firewall:** the model sees only the typed request and the profile's planning fields (country, budget, pace, interests, party, group size) for the brief, and only destination, day count, interests and pace for themes. Never names, email, ids, documents, bookings or the ledger. Output is checked in code, and the model cannot write anything itself. City guides are general knowledge about a city (neighbourhoods, costs, must-sees), generated from the city name and country only, and hold no user data.
- Model calls go through the gateway, so caps, the kill switch and usage logging apply.

## Screens and components
- `apps/mobile/app/planner/[id].tsx`, opened from the "Plan with AI" tile in `components/SpaceHub.tsx`. The draft limit sheet, the resting card and the draft chip come from `components/paywall/moments.tsx` (`DraftLimitSheet`, `AiResting`, `NudgeChip`) and `AiLimitCard` for the AI limit.

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | /planner/brief | Turn a request into a validated brief | Signed-in user |
| POST | /travel-spaces/{id}/planner/draft | Save the brief as open decisions with sourced options | Contributor and above |

## Data
Uses `city_guides` (shared, one row per city; see [City guides](city-guides.md)), `slots`, `slot_options`, `audit_logs` and `ai_usages` (tasks `planner_brief`, `planner_draft`).

## Settings
The `AI_*`, `ANTHROPIC_*` and `OPENAI_API_KEY` settings, see [AI companion](ai-companion.md). `FREE_MONTHLY_DRAFTS` (default 3) sets the free drafts a month. Live options also depend on provider keys (`LITEAPI_API_KEY`, `VIATOR_API_KEY`, `TRAVELPAYOUTS_TOKEN`, `GOOGLE_PLACES_API_KEY`).

## Tests
`apps/api/tests/test_planner.py` (brief validation, proposals-only and repeatable draft, dates and role checks, firewall prompt check, free draft limit with 429 `draft_limit`); `apps/api/tests/test_city_guides.py` (city guides); `apps/api/tests/test_trip_days.py` (the draft saves the city plan).

## History
- 0b16c83 2026-12-04 Planner brief and draft (PRD v4 A9).
- 4d3d46f 2026-12-05 Provider queries use the destination country and home currency; live options are price-watched.
- 2403f9a 2026-12-07 Brief carries the cities with nights; the draft saves them as the trip's city plan.

## Related
[Decisions and voting](decisions-and-voting.md), [Trip cities](trip-cities.md), [Discover and providers](discover-and-providers.md), [AI companion](ai-companion.md)

*Last reviewed: 2026-12-21 (uncommitted, after 8b0a118) · draft limit sheet, free-draft chip and resting card in the planner. Previously 2026-12-21 · 0bfd87b: free draft limit (3 a month, 429 `draft_limit`), city guides read by the draft, `city_guides` table. Earlier: 2026-12-16 against the confirm/booked itinerary change.*

> **2026-12-16, itinerary-direct change:** the itinerary no longer depends on decisions. Picks (AI or Discover "Push to itinerary") are plain itinerary items carrying their provider listing and open that page to book; any member can remove them; "Make a decision" is the separate path and notifies the group ("<name> has pushed a thing to be decided"). Only stays, flights and activities are bookable; restaurants are never. One-city trips need no city to decide.

## Choosing picks (2026-12-16)

The draft's picks carry default times (stay 15:00, activity 10:30, food 19:30). In the companion each pick is a checkbox; only ticked picks are pushed.
