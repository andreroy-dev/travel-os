# Itinerary and Stay Gaps
> A day-by-day plan of the whole trip that spots the nights with nowhere to sleep and the moves with no way to get there.

## What it does (for users)
- The itinerary lists everything on a trip in date order: bookings, stays you arranged yourself, journeys and simple plans. You can view it as a list, a calendar or on a map.
- **Suggestions on a day (2026-12-07).** A tile suggested from Discover for a day shows on that day as a small link, "<name> suggested we do this on this day"; tapping it opens the full tile to say go or not ([Decisions and voting](decisions-and-voting.md)). An accepted tile sits on its day like any plan, with **Booked** (locked: it cannot be removed from the plan) or **Not booked yet**. Removing an accepted tile from the plan reopens its decision.
- **Needs your attention (2026-12-07).** Things that need an answer no longer stack above the itinerary. A bell with a count sits beside ••• at the top of the trip; it opens **Needs your attention**: dates to fix, changes found in email, booking clashes and people gaps, plan vs booking conflicts, **Nights still open** (Find a place, I'm staying somewhere, Sorted) and **Travel between places** (Add travel, Sorted). The bell is hidden when nothing is open. In the itinerary itself an open gap or missing travel shows as a one-line chip ("2 nights with nowhere to stay", "No travel to Munich yet") that opens the same sheet. "Find a place" fills in the city you are in on those nights.
- Each day of the itinerary, and the sheet that opens when you tap an item, shows the city you are in ("In Goa", "Goa → Mumbai" on a travel day, "Leaving Mumbai" on the last day) and the next city ahead, from the trip's booked and planned cities (see [Trip cities](trip-cities.md)).
- When you change city between two nights, the app asks how you are getting there ("Travel to Salzburg"). Moving to another hotel in the same city, or staying at your own place, never asks. You can add the travel or dismiss the question.
- **People gaps (group trips):** when a stay covers some members and not others ("There's a stay in Munich booked for Asha and Ben (2 nights, …), but no stay for Cy"), or a flight, train, bus or ferry arrives somewhere for some members only, a card says who has none. **Add Cy to the booking** (when one booking is involved), **Add a booking**, or **Not needed** (hides it for you). Back-to-back nights that leave out the same people are one card, even when the bookings change partway. Solo trips never show these. Tours, activities, car hire and the rest can be for anyone, so they never warn.
- You can add a simple plan (a title and a day) to the trip without making a booking.
- Dismissals are personal: dismissing a gap hides it for you only.

## How it works
- **Source of items:** a booking, stay or journey writes its own itinerary item (`services/itinerary_sync.py`). A cancelled booking removes its item. Booking category maps to kind (flight, accommodation, activity, restaurant; train, bus, car rental, transfer and cruise become transport; insurance becomes reminder; other becomes activity). Status confirmed or modified gives confirmed, completed gives completed, anything else planned. Dates use the local date in the booking's time zone. Stays are titled "Stay: <title>", journeys "origin to destination".
- **Listing:** with a trip, every member sees all items on the trip. Without a trip, only the user's own items. Ordered by `starts_on` then `starts_at`. The calendar view groups by date with an "unscheduled" bucket; the map view splits items with and without coordinates.
- **Plans:** `POST /itinerary/plans` creates an activity item (status planned, one day). The date must fall inside the trip's dates (422 otherwise). It creates no booking. A plan can be deleted, but an item that comes from a booking, stay or journey cannot (409); remove the source instead.
- **Coverage** (`services/stay_coverage.py`, pure date arithmetic, no AI):
  - A night is identified by its start date. An accommodation booking from the 3rd to the 5th covers nights 3 and 4. The last day of the trip has no night.
  - An overnight flight, train, bus or cruise arriving on a later date counts as "transit". Your own stays count as "own_stay". Order of strength: booked, own_stay, transit. Cancelled bookings are ignored.
  - A gap is a run of consecutive uncovered nights (start, end = the morning after, number of nights).
  - A move is a change of city between two consecutive covered nights. Each booked night's city comes from its hotel (`services/trip_cities.py`), compared in a normalised form (case, accents and punctuation ignored). A night with no booked city uses the trip's planned city for that night (`trip_cities.night_cities`), so a planned change of city also asks how you are getting there. A night with no city either way never makes a move. Moves carry `from_city` and `to_city`; nights carry `city`. `has_transport` is true if a transfer, car rental, flight, train, bus or cruise booking starts that day, or a journey departs that day.
  - With no dates, or an end on or before the start, the result is empty. Maximum 400 nights are considered.
  - Gaps and moves you dismissed are filtered out for you.
- **People gaps** (`services/group_coverage.py`, `people_gaps`, no AI): only on trips with two or more members, counting members only. Stays are checked night by night: the people covered are the union of every live stay's travellers that night; nights with the same missing and covered people form runs, and each run lists the stays on its nights. Rides (flight, train, bus, ferry) are grouped by arrival town and day. Each gap has a `key`; dismissing with kind `people` hides it for that user (`_without_dismissed` in `routes/travel.py`). Returned by `GET /days` as `people_gaps`.
- **Stay search:** `GET /travel-spaces/{id}/stay-search` returns provider search links and a disclosure text only. No listings, prices or availability are fetched. 422 if end is not after start, or "Add the city you want to stay in." when there is no city and no destination.
- **Known gaps:**
  - Stay search is links only.
  - Cities are read from hotel addresses without AI, so two spellings of one town ("Bengaluru", "Bangalore") can still show as a move.
  - Existing itinerary rows get their `city` the next time their booking is synced.

## Screens and components
- `apps/mobile/components/TripAlerts.tsx`: `AlertButton` (bell with count, in `SpaceHub`), `tripAlertCount` and `TripAlertsSheet` ("Needs your attention"), which holds FixDates, BookingReviews, BookingChecks, TripConflicts, open nights and missing travel.
- `apps/mobile/components/BookingChecks.tsx`: people gap and booking clash cards, inside the alerts sheet.
- `apps/mobile/app/spaces/[id].tsx`: summary line, gap cards, move cards ("Travel to {city}", "From {city}", Add travel, which opens the journey form with both cities filled in), the city on each itinerary row, the city line on each day (from `GET /travel-spaces/{id}/days`), the Cities card (`components/TripCitiesBar.tsx`) above the summary (not shown on a one-city trip), remove buttons for your own stay, journey and plan, a departure-day note and the empty state "Nothing on the itinerary yet."
- `apps/mobile/components/SpaceCalendar.tsx` (2026-12-21: starts at today's month when the trip is within a year ahead): month grid with a dot for days with something planned, tap a day, nights coloured by status, each month's cities above the grid and a short city name on arrival days.
- `apps/mobile/components/StaySearchSheet.tsx`: city field, "Search providers", disclosure text.
- `apps/mobile/components/StayCard.tsx` and `apps/mobile/app/add-stay.tsx`: show and add an own stay, prefilled from a gap.

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/itinerary?travel_space_id&view=chronological\|calendar\|map` | Itinerary items in the chosen view | Viewer and above on the trip; own items without a trip |
| POST | `/itinerary/plans` | Add a plan (title, starts_on, location_label) | Editor and above |
| DELETE | `/itinerary/plans/{id}` | Remove a plan (409 if from a booking, stay or journey) | Editor and above |
| GET | `/travel-spaces/{id}/coverage` | Night-by-night coverage, gaps and moves (booked and planned city changes) | Viewer and above |
| GET | `/travel-spaces/{id}/days` | Each day's city, the city it came from, the next city | Viewer and above |
| POST | `/travel-spaces/{id}/prompts/dismiss` | Dismiss a gap or move (`kind` gap or move, `key` ISO date), 204 | Viewer and above (personal) |
| GET | `/travel-spaces/{id}/stay-search?start&end&city` | Provider search links and disclosure | Viewer and above |

## Data
- `ItineraryItem` (table `itinerary_items`): user_id, travel_space_id, booking_id, stay_id, journey_id (each unique, cascade), kind, status, title (240), starts_on, ends_on, starts_at, ends_at, timezone, end_timezone, location_label, city (from the booking, migration `b8d4f2a6c3e7`), latitude, longitude. Kinds: flight, accommodation, activity, transport, destination, restaurant, reminder, stay, journey. Statuses: planned, confirmed, completed.
- `PromptDismissal`: unique per (user, space, kind, prompt_key).
- Migrations: `c767c642008b` (initial), `f1a4c8e2b6d0` (end_timezone), `f2fb84cb8af7` (prompt dismissals).

## Settings
n/a. The 400-night limit is a constant in code.

## Tests
- `apps/api/tests/test_booking_people.py`: a member missing from a stay or a flight arrival gets a gap, solo trips get none, dismissing hides it, back-to-back nights with changing stays are one gap.
- `apps/api/tests/test_stay_coverage.py`: a multi-night stay covers until checkout; gaps are grouped by nights; back-to-back stays leave no gap; a friend's place fills a gap; an overnight flight covers its night and a cancelled hotel does not; switching hotels between cities asks how you travel unless travel is booked; two hotels in the same city, or hotels with no city, never ask.
- `apps/api/tests/test_timezones.py`, `test_pending_bookings.py`, `test_booking_reviews.py`: itinerary dates and cancellation effects.

## History
- 2026-12-21 (be164ad) Changing trip dates clears planned itinerary items after a confirm; see [Travel Spaces](travel-spaces.md).
- 34e06d9 2026-12-07 Trip alerts move into a bell and a "Needs your attention" sheet; gaps and missing travel become one-line chips.
- 88e07aa 2026-12-07 People gaps on group trips: members with no stay or ride where the others have one.
- 7801d97 2026-12-07 City line in the item sheet; cities on the calendar.
- 2403f9a 2026-12-07 City line on every day; planned city changes also ask how you get there.
- b33cc9a 2026-12-07 Travel prompts only between different cities; city on itinerary rows.
- 0e99b1b 2026-11-10 Add Travel OS with Gmail booking import and typed booking details.
- 3daa776 2026-11-23 Prepare Travel OS for a hosted launch with real sign-in and trip coverage.
- fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.
- 8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.

## Related
- [Trip cities](trip-cities.md)
- [Travel Spaces](travel-spaces.md)
- [Journeys and stays](journeys-and-stays.md)
- [Bookings](bookings.md)
- [Time zones](time-zones.md)
- [Map](map.md)
- [Discover and providers](discover-and-providers.md)

**Visual refresh (2026-12-04):** trip tabs are teal pills; day pills are teal when active; each item is a white card with a Booked (has a booking), Confirmed or Proposed (planned, dashed coral border) tag; empty days show a dashed coral open-slot card linking to the assistant; Add item and View on map buttons sit under the days. Behaviour and data are unchanged.

## Each person sees their own alerts and days (2026-12-08)
- Alerts about a missing flight, train or stay are written for the person looking at them. If you are the one left out: "You have no flight booked. Kingsuk has a flight to Munich booked (30 Dec), but you don't have one. Do you want to add a booking, or find flights?" with **Add a booking**, **Find flights** (opens Discover on the flight tab for this trip; **Find stays** for a stay), **Add me to <booking>**, **I join later / leave earlier** and **Not needed**. Everyone else still sees the short group wording.
- A member can set the days they are on the trip (`TripMember.arrives_on`/`leaves_on`, edited in the "Your days on this trip" sheet, `PUT /travel-spaces/{id}/members/{member_id}/window`). They are then not expected to have a flight or stay before they arrive or after they leave, only see the itinerary days inside that window, and `GET /itinerary?travel_space_id=` leaves out dated items outside it (their own items stay). Nothing is collected at the start: the window is optional and set from the alert or later.
- Known limit: an arrival is matched by city and day regardless of type, so a train arriving in Munich the same day also covers someone's missing flight. A dismissed ("Not needed") alert stays hidden for that person.

*Last reviewed: 2026-12-21 · be164ad (previously 2026-12-16 against the confirm/booked itinerary change).*

> **2026-12-16, itinerary-direct change:** the itinerary no longer depends on decisions. Picks (AI or Discover "Push to itinerary") are plain itinerary items carrying their provider listing and open that page to book; any member can remove them; "Make a decision" is the separate path and notifies the group ("<name> has pushed a thing to be decided"). Only stays, flights and activities are bookable; restaurants are never. One-city trips need no city to decide.

## Confirm, booked and the tile (2026-12-16)

- Every itinerary row shows its time and one of three looks: dashed (planned), green "Confirmed · not booked yet", fully green "Booked".
- Tapping any row opens the same Discover tile (photos, reviews, booking link). Older decided rows borrow the suggested tile or chosen option.
- On the tile: Confirm / Confirmed toggles `PATCH /itinerary/plans/{id}`; "Confirm booking" attaches an existing booking (`POST .../booking`). A booked pick shows only "Show on map".

## Booked rows open the tile (2026-12-16)
Tapping a booked itinerary row (not a flight) now opens the Discover tile for the place, like an unbooked row, instead of `/bookings/[id]`. The tile shows the green "Booked" bar, a "Your booking" card (provider, category, date, reference, from `GET /bookings/{id}`) and **Booking details ›** to the booking page. Photos, rooms and reviews appear when the row has coordinates or a hotel-provider id; rows pushed from the plan without either show an empty photo area. Booked flights still open their booking page. Night cards still open the booking. Files: `app/spaces/[id].tsx`, `components/discover/PlanActions.tsx`, `app/discover/listing.tsx` (footer layout fix). The redesign brief is in `docs/product/design-brief/`.

*Last reviewed: 2026-12-16 against the booked-rows-open-tile change.*

## 2026-12-16: redesigned trip space and itinerary (Vyago redesign v1)

With the `vyago_redesign_v1` flag on (default):
- `app/spaces/[id]/index.tsx` (moved from `app/spaces/[id].tsx`) shows `components/itinerary/TripSpace.tsx`: header, Needs attention, "Trip at a glance" tiles that open the itinerary filtered, four shortcuts, the next three days and an Ask Vyago bar. The classic view stays in the More menu.
- New route `app/spaces/[id]/itinerary.tsx`: the full itinerary grouped by city then day, with sticky day pills and a summary strip that filters (`?filter=booked|toDecide|open|planned`, `?day=YYYY-MM-DD`).
- Rows (`components/itinerary/parts.tsx`) have a time column, a rail with a status dot, a 40 px tile and text. Status comes from `lib/rowStatus.ts`: booked (mint), confirmed (moss), planned (dashed clay), done (faded), to decide (coral "Vote"). Each status has its own word and icon, never colour alone.
- Row sheets (`components/itinerary/RowSheets.tsx`): quick view, long-press menu, change time, attach booking, Ask Vyago and Swap (which open the companion about that row).
- Shared data comes from `components/itinerary/useTrip.ts`.

Tests: `apps/mobile/lib/rowStatus.test.mjs` (8 tests, `npm test`).

*Last reviewed: 2026-12-16 against the commit c59ab1b (Vyago redesign v1).*

## 2026-12-16: redesign fixes (bookings, calendar, places)

- The trip space's **Bookings** shortcut opens `/spaces/{id}/bookings`: every booking for the trip grouped by kind (travel, stays, activities), not the classic trip hub.
- **Calendar** (More menu) opens `/spaces/{id}/calendar`: a month grid of the trip with each day's city and status; tapping a day opens the itinerary scrolled to that day (`?day=`).
- **Saved places** (More menu) opens `/spaces/{id}/places`.
- The trip space and these pages share a trip tab bar and page header (`TripPageHeader`, `TripTabBar` in `components/itinerary/parts.tsx`). Flight rows show their detail line (carrier, number, times).
- `?attention=1` on `/spaces/{id}` opens the alerts sheet on arrival (used by Home).

*Last reviewed: 2026-12-16 against commit eb610c2 (redesign fixes).*

## 2026-12-17: List, Day and Week views

- `/spaces/{id}/itinerary` has a List / Day / Week switch (`components/itinerary/Segments.tsx`). List is the existing view.
- **Day** (`DayCalendar.tsx`) is an hour grid. Items that overlap share the width. An item with no end time is drawn as two hours, or until the next item. Early starts and overnight items stretch the grid. Items without a time are listed apart from the grid.
- Free time shows as an opening; for today, only openings still to come.
- **Week** lists the days of the week; tapping one opens it in Day.
- The trip space shows the next 3 days before the trip, today during it and a day by day diary after it. See [Trip phases](trip-phases.md).

Tests: `apps/mobile/lib/dayCalendar.test.mjs` (6 tests).

*Last reviewed: 2026-12-17 against commit f1e46bd.*
