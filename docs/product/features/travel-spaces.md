# Travel Spaces
> One home for everything about a trip: dates, bookings, stays, people and costs, from a first idea to a finished journey.

## What it does (for users)
- A Travel Space is a trip, a long stay or a move abroad. You create one by giving it a name; everything else (dates, destination) can wait.
- You can say the trip is "Just me" or "With others". Group-only features (shared expenses, people, decisions, activity) only appear on trips marked as a group.
- If you do not know the dates yet, pick an approximate month ("Still planning? Pick a month").
- The trip hub shows a hero line ("In 12 days", "Day 3 of 10", "Around March", "No dates yet"), quick actions (Add booking, Import) and at most six tiles for the main areas of the trip (Money is always first: the shared ledger on a group trip, the spending overview on a solo trip; Plan with AI is hidden when AI is off). The other areas sit behind "More", which opens a "More for this trip" sheet. The "..." menu holds edit, merge, archive and restore for the owner, and a single "Leave trip" for other members.
- Trips can be archived (hidden from the list, nothing deleted) and restored later. Two trips can be merged into one.
- **Free trip limit (2026-12-21, d67e6c1).** On the free plan, five active trips is the most. A sixth is refused (402, `code: trip_limit`). The Trips tab and the new-trip wizard then show a trip limit sheet: archive a finished trip inline and retry, or Get Premium for unlimited trips. Archiving only hides the trip; nothing is deleted.
- The trip status follows the dates on its own: Planning until the first day of the trip, Active from that day, Completed after the last.
- A trip is made of cities: every itinerary day shows the city you are in, and a Cities card ("Goa 3n · Mumbai 2n") edits the planned ones. Cities come from bookings by themselves and from the plan you make in the wizard or with the AI planner. See [Trip cities](trip-cities.md).

- **Trip type badge (2026-12-07).** Inside a trip, a small pill next to the status ("Planning") says what kind of trip it is: **Group trip** or **Solo trip**, plus Long stay, Move, Open-ended or Work for those kinds (e.g. "Group trip · Work").

## How it works
- **Kinds:** holiday, long_stay, relocation, open_ended, business, other. **Statuses:** planning, active, paused, completed, archived (`upcoming` still exists in the enum for older rows but is no longer produced).
- **Status from dates** (`services/space_status.py`): no start date or a start after today gives planning; end before today gives completed; otherwise active. Reads roll statuses forward and save any change. Planning, upcoming and active trips are rolled (an old upcoming trip becomes planning or active); paused, completed and archived are never changed automatically, and an active trip never goes back to planning.
- **Creating:** the creator becomes an owner `TripMember`. The destination is found or created by name and country code. `approx_month` ("YYYY-MM") is only kept when there is no start date. Dates must be in order.
- **Editing (PATCH):** needs editor role. `title`, `kind` and `status` cannot be set to null (422). Setting `is_group` to false on a trip with more than one member row fails with 409 "This trip already has other people on it."
- **Archive and restore:** owner only. Archive sets status to archived and deletes nothing. `DELETE /travel-spaces/{id}` does the same as archive (204). Restore sets the status back from the dates.
- **Merge:** the owner of both trips can bring one trip (`from_space_id`) into another. It moves the source owner's bookings, stays, journeys, itinerary items and conversations, and saved places (a saved place already at that location in the target is dropped). Target dates widen to cover both trips, the target takes the source destination if it has none, and the source is archived. Same trip on both sides gives 422.
- **Permissions:** reads need viewer, writes need editor, owner-only actions are listed in the API table. A non-member gets 404; a member with too low a role gets 403.
- **Changing dates on a trip with an itinerary (2026-12-21):** `PATCH /travel-spaces/{id}` that changes `start_date` or `end_date` on a trip with planned items answers 409 with code `itinerary_exists` and the text "Hey, you already have an itinerary in place for this. Are you sure you want to change your dates?" and changes nothing, unless the body has `clear_itinerary: true`. Then the planned items (itinerary items not linked to a booking, stay or journey) are deleted, and the trip's open AI chats are closed with `closed_reason` `dates_changed` (they stay readable; see [AI chat history](ai-chat-history.md)). Bookings, stays, journeys and their itinerary rows stay. Logic in `services/date_reset.py`. The app uses `lib/tripDates.ts` `patchTrip`, which shows a confirm alert ("Keep dates" or "Change dates") and resends with `clear_itinerary`; used by `FixDates.tsx` and `app/new-space.tsx` (edit form). Trips with no planned items change dates without a prompt.
- **Calendars (2026-12-21):** the date range picker (`DateRangeField`) always opens on the current month (or the earliest allowed month if later), rings today, and shows a **Today** link when another month is on screen. The trip calendar (`SpaceCalendar`) starts from today's month when the trip is up to a year ahead.
- **Bookings outside the trip:** a booking never sets or shrinks a trip's dates; the trip can be longer than its bookings. `GET /travel-spaces/{id}/date-suggestion` (owner) returns a suggestion only when a live booking (cancelled ignored) starts before the trip or ends after it: the trip's dates widened just enough to cover every booking, with `bookings` = how many fall outside. Otherwise, or when the trip has no dates, `{suggestion: null}`. The trip page shows "A booking falls outside this trip" (`FixDates.tsx`) with an "Extend to …" button that applies it through `PATCH /travel-spaces/{id}`. Nothing changes until the tap.
- **Cities:** see [Trip cities](trip-cities.md). The wizard sends `cities` (with `nights` when there are several) on create; bookings add and update their own cities; `GET /days` gives each day's city.
- **Overnight travel nights** on the trip page use a neutral ⇢ icon, whatever the transport.
- **Summary:** `GET /travel-spaces/{id}/summary` returns the live hub counts, plus a document count (documents in this trip or with no trip) and booked costs.
- **Known gaps:**
  - Merge does not move members, decision slots, shared-ledger expenses or invites, and it is not written to the activity feed.
  - `ledger_currency` on the model is a legacy column and is not used.
  - Saved places and destinations have their own routes (see Map and Discover).

## Screens and components
- `apps/mobile/app/(tabs)/trips.tsx`: the **Travel Spaces** page (tab title too): list of trips with a filter, an archived view with restore and Connect Gmail. The plus button turns (rotates) and opens two options below it: "Join a Trip with an Invite Link" (opens `/join`) and "Create a New Trip" (opens `/new-space`). The old join row and its "Hide these" row are gone.
- `apps/mobile/components/paywall/moments.tsx`: `TripLimitSheet` (and `finishedTrips`), shown from `app/(tabs)/trips.tsx` and `app/new-space.tsx`.
- `apps/mobile/app/new-space.tsx`: the name-first create form ("Just me" / "With others" toggle at creation only, one Trip dates calendar (first tap the start, second tap the end) with "Not decided yet", month pills when there is no start date). It shows Gmail-based trip suggestions on create, and is reused in edit mode (PATCH).
- `apps/mobile/app/merge-space.tsx`: pick a trip to bring into the current one (archived trips included).
- `apps/mobile/app/spaces/[id].tsx` and `apps/mobile/components/SpaceHub.tsx`: the hub. Tiles are Expenses, Trip expenses, People, Decisions, Activity, Map, Packing, Documents, Memories and Local life / Visa and costs. The last uses "Local life" for long_stay, relocation, open_ended trips or any trip longer than 21 days. An archived trip shows "Hidden from your trips. Everything inside it is kept."
- **Trip-scoped tiles (2026-12-22).** Map opens the trip's itinerary (`/map?space=<id>&mode=itinerary`). Documents opens `/wallet?space=<id>`. Packing, Expenses and New booking opened with `?space=` are locked to that trip (`lib/spaceLock.ts`): the trip picker is hidden.

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/travel-spaces?archived=false` | List trips you own or have joined (`archived=true` lists only archived), ordered by start date then created | Signed-in user |
| POST | `/travel-spaces` | Create a trip (also adds the owner member) | Signed-in user |
| GET | `/travel-spaces/{id}` | One trip | Viewer and above |
| PATCH | `/travel-spaces/{id}` | Edit title, kind, status, dates, summary, approx month, destination, is_group | Editor and above |
| POST | `/travel-spaces/{id}/merge` | Merge `from_space_id` into this trip | Owner of both trips |
| DELETE | `/travel-spaces/{id}` | Archive (204) | Owner |
| POST | `/travel-spaces/{id}/archive` | Archive (204) | Owner |
| POST | `/travel-spaces/{id}/restore` | Restore an archived trip | Owner |
| GET | `/travel-spaces/{id}/summary` | Hub counts, documents, booked costs | Viewer and above |
| GET, POST, PUT | `/travel-spaces/{id}/cities` | The trip's cities in order; add one planned city (409 if already on the trip); replace the planned cities | Viewer / Editor |
| GET | `/travel-spaces/{id}/days` | Each day of the trip with its city, and the dated stops | Viewer and above |
| PATCH, DELETE | `/travel-spaces/{id}/cities/{city_id}` | Edit or remove a planned city (409 for a booked one) | Editor and above |

## Data
- Model `TravelSpace` (table `travel_spaces`): id, user_id (creator), title (200), kind, status, start_date, end_date, destination_id, summary, approx_month (String 7), ledger_currency (legacy, unused), is_group, created_at, updated_at.
- `TripCity` (table `trip_cities`): the cities on the trip; see [Trip cities](trip-cities.md).
- `TripMember` links people to a trip (see Trip members and roles). The creator is always treated as owner even without a member row.
- Migrations in `apps/api/migrations/versions`: `c767c642008b` (initial), `a7d1f5b9c3e6` (approx_month), `e9c3b7a5d1f2` (is_group), `b8e2a6c4d0f7` (ledger_currency), `b8d4f2a6c3e7` (trip_cities), `c3e7a9d1f4b2` (trip city nights).

## New-trip wizard
Creating a trip is three steps: how you are starting (booked, planning or both, stored as `start_mode`), where and when (Domestic or International, worked out against your home country: International first asks "More than one country?" and picks one country or several as chips; every trip then asks "Going to more than one city?": one city is a searchable list of the cities of your home country (Domestic) or of the chosen countries (International), several cities is an ordered list with nights per city (`CityPlan`); choosing several countries means several cities; typed names are accepted; then Fixed dates (start and end in one calendar, `DateRangeField`: the first tap sets the start, the second the end), Flexible month or Open-ended, and a trip currency that defaults to the destination's; the cities are posted as `cities`, with `nights` when there is more than one, and the planned nights may not exceed the trip's nights. A trip made from a booking suggestion starts with the booking's city or country already chosen), then name it and optionally create a personal invite link. `GET /travel-spaces/preview` tells the screen what the trip will start as (Planning before its start date or without dates, Active or Completed from its dates), the length in days, whether Schengen applies and the suggested currency (`services/countries.py`). The server applies the same rule on create. `start_mode` only changes the wording of the wizard's final summary; it does not change the trip's status, screens or any logic. Editing a trip keeps the single form, with one "Trip dates" range field. Migration `c3d7e1f5a9b4`; tests in `apps/api/tests/test_trip_wizard.py`.

## Settings
n/a. No environment variables are specific to this feature.

## Tests
- `apps/api/tests/test_trip_members.py`: access rules by role on trips.
- `apps/api/tests/test_date_reset_and_chat_history.py`: the 409 `itinerary_exists` warning on a date change, `clear_itinerary` removing planned items but keeping booking, stay and journey items and closing open chats, and no warning when nothing is planned.
- `apps/api/tests/test_stay_coverage.py`: restoring an archived trip sets the status from the dates.
- `apps/api/tests/test_trip_wizard.py` and `test_sync_sanity.py`: a future trip stays Planning and rolls to Active on its start date.
- `apps/api/tests/test_trip_cities.py`: cities from bookings and the cities endpoints.
- `apps/api/tests/test_e2e_sanity.py` and `test_v1_connections.py`: end-to-end create, read and hub calls.

## History
- 2026-12-21 (be164ad) Date changes on a trip with an itinerary ask first and can clear it; calendars open on today.
- 2403f9a 2026-12-07 Wizard asks about several countries and cities, lists cities instead of states, one-box date range; Route card replaced by per-day cities.
- b33cc9a 2026-12-07 Planning until the start date then Active; Domestic/International wizard step; trip cities and the Route card.
- d27a666 2026-12-06 UI/UX plan build: hub shows six tiles plus a More sheet; one Leave trip action for members.
- 0e99b1b 2026-11-10 Add Travel OS with Gmail booking import and typed booking details.
- 3daa776 2026-11-23 Prepare Travel OS for a hosted launch with real sign-in and trip coverage.
- fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.
- d719058 2026-11-24 Fix bugs found in a full sanity pass and add an end-to-end test of every module.
- 9482baa 2026-11-25 Connect several Gmail inboxes, fix gallery photos in Memories, use the traveller's local date.
- 8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.
- 95d589e 2026-11-29 Add mobile screens for people, invite sharing and joining, shared decisions with voting, and the activity feed, with hub tiles and notification routes.
- 10a3593 2026-11-29 Make creating a trip effortless: name-only form, modal dates with approximate month, and Gmail-based trip suggestions.
- 62c3d66 2026-11-29 Add group vs solo trips and a Splitwise-style Trip expenses screen.
- 662e5b6 2026-12-02 Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile.

## Related
- [Trip cities](trip-cities.md)
- [Itinerary and stay gaps](itinerary-and-stay-gaps.md)
- [Journeys and stays](journeys-and-stays.md)
- [Trip members and roles](trip-members-and-roles.md)
- [Invites](invites.md)
- [Home dashboard](home-dashboard.md)
- [Bookings](bookings.md)
- [Trip suggestions](trip-suggestions.md)
- [Map](map.md)

**2026-12-08:** `TravelSpaceOut.travellers` reports how many people are going (members including the owner, plus unused personal invites).

**2026-12-22:** `TravelSpaceOut.has_cities` says whether the trip has city stops. The list and single-trip responses set it, and the Share hub uses it.

*Last reviewed: 2026-12-22, 5b54c2f · `has_cities` on the trip response. Previously 2026-12-22, 18b3dab · trip-scoped tiles and locks. Previously 2026-12-21 · be164ad.*

## 2026-12-17: trip phases

The trip space now has three layouts, picked from the trip dates: Planning, On the trip and Memories. Every trip response carries `trip_phase`. The phase is separate from the trip's `status`, which is unchanged. See [Trip phases](trip-phases.md).

## 2026-12-21: trip limit sheet (d67e6c1)

Creating a sixth active trip on the free plan returns 402 with `code: trip_limit`. The Trips tab and the new-trip wizard show `TripLimitSheet` (archive a finished trip inline and retry, or Get Premium). See [Premium and costs](premium-and-costs.md).

*Last reviewed: 2026-12-21 (d67e6c1) · trip limit sheet and `trip_limit` code. Previously 2026-12-17 against commit f1e46bd.*
