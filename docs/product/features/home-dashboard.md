# Home Dashboard
> A Home screen that changes with your situation: planning, packing, on holiday, living abroad, or just back, it shows what matters right now and nothing else.

## What it does (for users)
- With no trip yet, Home shows the dream trip from onboarding as a draft card ("Create this trip") and, below, a getting-started checklist that can be hidden. See [Onboarding](onboarding-and-travel-profile.md).
- Opening the app shows a Home screen tuned to where you are in your travels. Before a trip it counts down the days and shows open nights, confirmed bookings and packing progress. On a short holiday it shows tonight's stay, spend this month and places to visit. On a long stay it shows the month's spend, the tightest visa count and a shortcut to local life. Back from a trip, it points to memories and spend.
- **Switch trip (2026-12-07).** With more than one trip still ahead, under way or ended in the last two weeks, the heading itself is the switcher: the trip name with a down arrow. Tapping it opens a menu of those trips (each with its status and start date); picking one puts that trip's name in the heading and reloads the whole screen for it. It starts on the current trip. With one trip the heading is plain text and the status pill shows under it (in the simplified Home the greeting is the heading and the trip name sits on the card below).
- **Same trip as Discover (2026-12-07).** The trip chosen on Home is the trip Discover searches, and picking a trip on Discover changes Home too. The choice is kept on the phone (`lib/currentTrip.ts`); Discover's Anywhere leaves Home on its own current trip.
- With no active trip, Home lists your next trips (up to three) and how many trips you have completed, or invites you to create a Travel Space.
- The heading says the day and the place, for example "Day 7 in Florence". The place is read from where your itinerary says you are today, not only from the trip's destination.
- Below the situation cards, Home always shows four shortcuts (Map, Expenses, Docs, Memories), today's plan (or what is coming next), one tile per kind of booking, and reminder cards.
- Every figure is counted from records you saved. Nothing is estimated.

## How it works
**Choosing the mode** (`determine_dashboard` in `services/dashboard.py`). Archived trips are ignored. The "current" trip is picked by status rank: active, then paused, then upcoming, then planning; trips whose dates have started and not ended count as active. Then:
- planning status: `planning`, headline "Planning <title>".
- upcoming status with a start date in the future (or no start date): `upcoming`. Trips are no longer given this status (a future trip stays planning), so this mode only appears for an old row before its first roll.
- paused: `paused`.
- otherwise, if the trip is a long stay: `long_stay`, headline "Living in <place>"; else `short_holiday`, headline "Today in <place>".
- A chosen trip (`?travel_space_id=`) wins over the current one when it is yours and not archived: completed gives `post_trip`, anything else the mode above for that trip. A trip id that is not yours is ignored.
- With no current trip: if the most recently completed trip ended within 14 days (`POST_TRIP_DAYS`), mode is `post_trip` ("Back from <place>"); else `at_home`.

A trip counts as a long stay when its kind is `long_stay`, `relocation` or `open_ended`, when it has no end date, or when it lasts more than 21 days (`SHORT_STAY_DAYS`).

**Status rolling.** Before choosing, `roll_statuses` (`services/space_status.py`) moves trips on by date: a planning or upcoming trip becomes active when its start date arrives (an upcoming trip whose start is still ahead becomes planning), and any of them becomes completed after the end date. Paused, completed and archived trips never move on their own. An active trip never moves back to planning. Changes are saved on the dashboard request.

**Today's date.** The date comes from the `X-Timezone` request header (the phone's zone), then the user's saved time zone, then UTC (see [Time zones](time-zones.md)). Invalid zone names are ignored.

**The situation block** (`build_situation` in `services/dashboard_situation.py`) returns, for any mode: `upcoming` (up to five planning/upcoming trips with `days_until`), `trips_completed`, and `visa` (remaining days per visa log). When a current trip exists it adds `days_until`, `day_number`, `total_days`, `bookings` (confirmed and planned counts, cancelled excluded), and, if the trip has both dates, `nights` (covered, total, gaps) and `tonight` (status stay, transit or gap, title, night index of count, booking id) from the stay-coverage calculation. It also adds `packing` (total and packed), `money` (this month's totals from the living-abroad summary), `photos` (count) and `places` (counts of saved places by status).

**Place on home** (`current_place`). Only set while today falls inside the trip dates. In order: tonight's accommodation booking (the town taken from its address label, for example "12 Rue X, 75001 Paris, France" gives "Paris"); a saved Stay whose dates cover today (its destination name); the arrival point of the latest started flight, train, bus, cruise or transfer, unless a later journey leg is newer; otherwise the destination of the last started Journey. If none of these exist the field is absent and the app falls back to the trip's destination name, then its title.

**Cards by mode** (`HomeSituation.tsx`): at_home shows upcoming trips and completed count; planning/upcoming shows countdown, open nights, bookings, packing, visa; short_holiday shows tonight, open nights, spend this month, places to visit; long_stay shows tonight, this month's spend, visa, open nights, local life; paused shows a "This trip is paused" card; post_trip shows photo count, spend, visited places, and a "Plan your next journey" card. The visa card turns to warning style at 7 days left or fewer and reads "not an entry decision".

**Focus list.** The API also returns a static `focus` list per mode (for example "Monthly budget" for long stay). Each item has an `available` flag. The current Home screen does not render this list.

**Failure handling.** If the dashboard call fails, the screen shows the error message "Could not load home." (or the API error). The result is cached by `loadCached` so the last good Home can show while refreshing.

Known gaps:
- `focus` is computed by the API but not used by the mobile Home.
- The Home screen computes "Day N" and today's plan using the phone's local date, while the API uses the header zone; they can differ briefly around midnight in unusual setups.

## Screens and components
- `apps/mobile/app/(tabs)/index.tsx`: the Home tab. Greeting, heading. The greeting is one muted line (`text.body`, 15/500, cut to one line). With more than one trip, the trip name below it is the title and the trip switcher (`components/Dropdown.tsx`, `title` style, `text.largeTitle`, 28/800; trips from `GET /travel-spaces`; each choice cached as `home:<token>:<trip id>`). With one trip the greeting itself is the heading (`text.title`, 20/800), because the trip name is on the card below. Sizes come from the type tokens in `components/tokens.ts`; the app uses the phone's system font as the stand-in for Inter. Also: bell to notifications, review and pending-booking cards, the situation block, shortcuts, today's plan, ticket tiles, and the reminder strip (calls `/reminders` and schedules local notifications). It also starts a background gallery photo sync for the current trip.
- `apps/mobile/components/HomeSituation.tsx`: the per-mode cards listed above. With `hideHeadline` (used when the page heading is already the trip) it shows only the status, so the trip name appears once.
- `apps/mobile/components/PendingBookings.tsx` and `BookingReviews.tsx`: cards shown above the situation block (see [Pending bookings](pending-bookings.md), [Booking reviews](booking-reviews.md)).
- `apps/mobile/lib/currentBooking.ts`: picks the booking each ticket tile shows.

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/api/v1/dashboard?travel_space_id=` | Mode, headline, current trip (or the chosen one), focus list, today's itinerary items, situation facts | Signed-in user (own trips only) |
| GET | `/api/v1/reminders` | Reminder cards for the strip (flight/check-in tomorrow, open nights within 7 days, visa, documents, slot reminders); also files unread notifications | Signed-in user |

## Data
Reads, never writes (except status rolling): `TravelSpace`, `Destination`, `ItineraryItem`, `Booking`, `Stay`, `Journey`, `SavedPlace`, `PackingItem`, `MemoryPhoto`, `VisaLog`, `VisaSpan`. Status rolling updates `TravelSpace.status`. No tables of its own.

## Settings
None specific. The time zone logic uses the user's saved preference (see [Time zones](time-zones.md)).

## Tests
- `apps/api/tests/test_dashboard_situation.py`: long-stay facts (day number, tonight, night coverage, packing, bookings); at-home lists upcoming trips; gap search links carry dates; trip summary counts booking prices and drops cancelled; today follows `X-Timezone` and ignores bad zone names; Home names the place from hotels, then from the latest flight; Home switches to a chosen trip and ignores someone else's (`test_home_switches_to_a_chosen_trip`).

## History
- e757d8b 2026-12-16 The trip name shows once on Home.
- 742f704 2026-12-07 Home and Discover share the chosen trip.
- 18ad100 2026-12-07 The trip switcher moved into the heading (trip name with a down arrow); the boxed Showing dropdown is gone.
- 34e06d9 2026-12-07 Showing dropdown to switch Home between trips; `/dashboard?travel_space_id=`.
- d27a666 2026-12-06 UI/UX plan build: assistant banner hidden when AI is off; colours moved to theme tokens.
- `0e99b1b 2026-11-10 Add Travel OS with Gmail booking import and typed booking details.`
- `fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.`
- `d719058 2026-11-24 Fix bugs found in a full sanity pass and add an end-to-end test of every module.`
- `9482baa 2026-11-25 Connect several Gmail inboxes, fix gallery photos in Memories, use the traveller's local date.`
- `8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.`
- `2219076 2026-11-29 Catch missed booking emails and let users add unfiled bookings to the itinerary in one tap.`
- `6a4372d 2026-11-29 Send push notifications for new booking notes, register phones for push, and add a notification inbox.`
- `92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.`
- `662e5b6 2026-12-02 Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile.`

## Offline banner

When the phone is offline, or changes are waiting to sync, Home shows a banner ("You are offline. Your saved plan still works" / "N changes wait to sync") that opens the Sync screen. While loading, Home, Trips and the trip hub show shimmer skeletons (a still tint with reduced motion).

## Related
[Travel spaces](travel-spaces.md), [Itinerary and stay gaps](itinerary-and-stay-gaps.md), [Living abroad](living-abroad.md), [Visa day tracking](visa-day-tracking.md), [Memories](memories.md), [Notifications and push](notifications-and-push.md), [Time zones](time-zones.md)

**Visual refresh (2026-12-04):** plan rows are white cards and a coral banner at the bottom opens the assistant tab. Since 2026-12-06 that banner shows only when AI features are on (`useAiEnabled()`). Behaviour and data are unchanged.

*Last reviewed: 2026-12-16 against commit e757d8b.*

## 2026-12-16: simplified Home (Vyago redesign v1)

With the redesign flag on and a current trip, Home follows the simplified board:
- Greeting "Good morning/afternoon/evening, {first name}" as one muted line above the trip name. With several trips the trip name is the title and the trip switcher; with one trip the greeting is the heading (title size) and the trip name stays on the hero card.
- One hero card (`components/itinerary/HomeTrip.tsx`): photo (first stay or place with a photo; if none, the dashboard's stored place photo with its credit line (uncommitted, after 769761a); the photo area collapses when there is none), phase pill, trip name, dates and city count, a countdown ("N days to go", or "of N days" during the trip), a progress bar (booked in mint, to decide in clay) and stats (covered/total nights, bookings, open slots). Tapping it opens the trip space. The phase label, first stat and booked progress use the pale `theme.onHeroMuted` mint (readable on the green card in light mode), and the phase pill is darker so it reads over bright photos.
- One "Needs attention" row with the alert count. It opens `/spaces/{id}?attention=1`, which opens the trip with the alerts sheet up.
- "Today on your trips" (AI on only): when one or two free days in one city are coming up, a Vyago card offers **Draft**, which opens the companion with the trip and a prompt filled in.
- Shortcuts: Map, Money (shared ledger for group trips, otherwise personal expenses), Docs (wallet), Packing (tools).
- Booking reviews, pending bookings, the return loop and the reminder strip still show. The old situation card, shortcuts grid, Today's plan list, ticket tiles and AI banner are hidden. With the flag off, Home is unchanged.

*Last reviewed: 2026-12-16 against commit eb610c2 (redesign fixes).*

## 2026-12-17: Home follows the trip phase

- The hero card uses the same phase label and countdown as the trip space ("In 13 days", "Leaves tomorrow, 19:35", "Day 3 of 34", "Trip complete").
- Shortcuts change with the phase. Before: Map, Money, Wallet, Packing. During: Map (at today), Itinerary, Wallet, Memories. After: Memories, Itinerary, Money, Bookings.
- After the trip, the Needs attention row and the AI idea card are hidden.
- `GET /dashboard` returns `travel_space.trip_phase`. See [Trip phases](trip-phases.md).

*Last reviewed: 2026-12-21 · uncommitted (after 769761a): hero photo falls back to the dashboard's `photo` (current place) with a credit line; `/dashboard` returns `photo`. Earlier: 2026-12-17 against commit f1e46bd.*
