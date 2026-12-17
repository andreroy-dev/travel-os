# Trip phases

> The trip space rearranges itself by time: a planning view before the trip, a today view during it and a memories view afterwards.

## What it does (for users)

Every trip is in one of three phases. The app works it out from the trip dates; nobody has to switch anything.

| | Before: **Planning** | During: **On the trip** | After: **Memories** |
|---|---|---|---|
| Question it answers | What is still missing? | What am I doing now, and what is next? | What was it like? |
| Phase label | Mint outline colours, clock, "In 13 days" | Solid mint, map pin, "Day 3 of 34 · Munich" | "Trip complete" over the cover photo |
| Top of the screen | Needs attention, then Trip at a glance | Right now card with Directions and Show ticket, and what comes next | Full-width cover, trip facts, photo grid |
| Shortcuts | Itinerary, Bookings, Money, Wallet, Packing | Map, Itinerary, Bookings, Wallet, Memories | Photo groups by city |
| Plan shown | Next 3 days | Today, with a map of today's stops | Day by day, as a diary |
| Needs attention | Everything | Urgent only | Hidden |
| Money | Shortcut | More menu, with a quick Add expense | Settle up card while a balance is open |
| Ask Vyago bar | "change anything" | "about today" | None |

**The last 48 hours.** Within two days of leaving, Planning swaps Needs attention and the glance card for a **Ready to go** checklist: wallet documents, first night, packing, check-in and the way from the airport to the first stay. Each row is ticked from what is saved in the trip, and opens the page that fixes it.

**Looking at another phase.** Tap the phase label to open the Trip view menu and peek at Planning, On the trip or Memories. A peek never sticks: the trip opens in its real phase next time.

**The change of phase.** The first time a trip is opened after it starts, the countdown card flips over to the day card with one haptic tick. On day 1 it reads "Your trip starts today"; opened later, it reads "Day 3" and "Your trip has started". The first time it is opened after it ends, the today view fades into the cover photo with a short welcome back message. Each plays once per phone and per trip. With Reduce Motion on, both are a 200 ms cross-fade.

## How it works

**The API decides the dates, the phone decides the moment.** Every trip the API returns carries `trip_phase` (`apps/api/app/services/trip_phase.py`): the phase, the first and last day, the time zone each is measured in, today's date there, the time zone of the city you are in today, the day number and the length. The phone repeats the calculation with its own clock (`apps/mobile/lib/tripPhase.ts`), so the phase is right offline and from cached data.

| Rule | Detail |
|---|---|
| Before to During | 00:00 on the start date in the first city's time zone |
| First leg leaves the evening before | The departure day is day 1. Flights, trains, buses, ferries and cruises count; cancelled ones do not |
| During to After | 00:00 on the day after the end date, in the last city's time zone |
| No start date | Planning |
| No end date | Stays On the trip once started |
| Time zone not known from the cities | Trip destination, then first stay, then the owner's preferred time zone, then UTC |
| Last 48 hours | The first departure is within two days. With no departure saved: two days or less to the start date |

**When the screen switches.** The phase is held while the trip is open, so the layout never changes under your finger. It is worked out again when the screen gets focus, when the app returns to the front, or when the trip dates change.

**Peeking.** The chosen phase lives in the screen's memory only and is dropped on leaving. Peeking at On the trip outside the trip shows day 1.

**Right now card.** Uses today's plan and the current time, refreshed once a minute. Times typed into the plan by hand are read as local time in that day's city, so now, done and later are right even when the phone is set to another time zone. Directions opens the phone's maps app; Show ticket opens the booking.

**Ready to go.** Check-in appears for flights only and reads "usually opens" 24 hours before departure. It is never ticked, because the app cannot know that you checked in.

**Home** uses the same phase, labels and time zones. Its shortcuts change with the phase (Map, Money, Wallet, Packing; then Map, Itinerary, Wallet, Memories; then Memories, Itinerary, Money, Bookings). Needs attention and the AI idea card are hidden once the trip is over.

**Archived trips** show "Archived" and play no start or end moment.

**Differences from the design boards.** Tickets show the booking reference, not a QR code, and cover photos use flat shading, not a gradient: both would need a native library that Expo Go does not include.

## Screens and components

| File | What it does |
|---|---|
| `components/itinerary/TripSpace.tsx` | Picks the phase and lays out the trip space |
| `components/itinerary/PhasePill.tsx` | Phase label, Trip view menu, shortcuts row |
| `components/itinerary/PhaseBefore.tsx` | Glance card, start note, Ready to go |
| `components/itinerary/PhaseDuring.tsx` | Right now card, trip start moment, today's map |
| `components/itinerary/PhaseAfter.tsx` | Cover, photo grid, settle up, day by day, Plan again |
| `components/itinerary/DayMap.tsx` | Full-screen day map at `/map?space=&day=` |
| `components/itinerary/DayCalendar.tsx`, `Segments.tsx` | Day and Week views of the itinerary |
| `components/itinerary/WalletToday.tsx` | Wallet for a trip at `/wallet?space=` |
| `components/itinerary/HomeTrip.tsx` | The same phases on Home |
| `lib/tripPhase.ts`, `lib/dayCalendar.ts` | Phase, countdown, today's plan and calendar layout, with no UI |
| `lib/useOnce.ts` | Remembers that a start or end moment has played |
| `lib/directions.ts` | Opens directions in the maps app |

All of it sits behind the redesign flag; the classic trip hub is unchanged.

## API

No new endpoints. `trip_phase` is part of `TravelSpaceOut`, so it comes with every trip response and with `travel_space` in `GET /dashboard`.

| Field | Meaning |
|---|---|
| `name` | `before`, `during` or `after` |
| `starts_on`, `ends_on` | First and last day. `starts_on` is the day before the start date when the first leg leaves then |
| `start_timezone`, `end_timezone` | Zones of the first and last city |
| `today` | Today's date where the trip is |
| `today_timezone` | Zone of the city the trip is in today: the first city before the trip, the last one after it |
| `day` | Day number, only during the trip |
| `days` | Length of the trip |

The Memories phase reads `GET /memories?travel_space_id=` and, for group trips, `GET /travel-spaces/{id}/ledger`. If the API does not send `trip_phase`, the app falls back to the trip dates in the phone's time zone.

## Data

No tables or migrations. The phase is calculated on each request and never stored. The phone stores `trip-started:<id>` and `trip-ended:<id>` once each moment has played.

## Settings

None of its own. `EXPO_PUBLIC_VYAGO_REDESIGN_V1` turns the redesigned screens on or off.

## Tests

- `apps/api/tests/test_trip_phase.py` (14 tests): boundaries in each city's time zone, evening-before departures, missing dates, fallback zones, today's city zone, every trip response.
- `apps/mobile/lib/tripPhase.test.mjs` (11 tests): phases, countdown, today's plan across time zones, Ready to go, photos by city.
- `apps/mobile/lib/dayCalendar.test.mjs` (6 tests): block positions, overlaps, openings, early and overnight stretch.

**Checked by eye** on 2026-12-17 in a web preview with sample trips: every phase, the last 48 hours, both moments, the phase menu, day map cards, itinerary (List, Day, Week), wallet and memories, in dark; the main phase screens and the itinerary also in light. **Not verified:** the map itself and the icons, which do not draw on web, and a real iPhone.

## History

- (uncommitted) 2026-12-17 Trip phases on the trip space, Home, map, itinerary, wallet and memories.

## Related

[Travel spaces](travel-spaces.md), [Home dashboard](home-dashboard.md), [Itinerary and stay gaps](itinerary-and-stay-gaps.md), [Map](map.md), [Wallet and documents](wallet-and-documents.md), [Memories](memories.md), [Trip cities](trip-cities.md), [Time zones](time-zones.md)

*Last reviewed: 2026-12-17 against commit e9e7326 (plus uncommitted changes).*
