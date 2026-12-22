# Map
> The trip's itinerary pinned in order and joined by a route, plus saved places and trip photos, on one native map.

## What it does (for users)
- **Trip map follows the itinerary.** For a trip, the map shows every stay, activity, restaurant and ground transport in the itinerary (flights are left out), as numbered pins 1, 2, 3… in the order you will visit them, whoever on the trip made the booking. A road route is drawn from each stop to the next (OSRM); where a road route can't be drawn (e.g. across water) that leg is a dashed straight line, and if routing is down the pins still show. Tap a pin or row to see its address, get Directions, or **Open** the booking (items without a booking open the trip).
- **Itinerary mode (2026-12-22).** Opened from a trip (`/map?space=<id>&mode=itinerary`: the trip hub's Map tile, the itinerary's View map and the Tools Map link), the map shows only that trip's itinerary. Pins are numbered in day order, and list rows read "Day N · Activity". The Everything / Itinerary / Saved / Photos filters and the trip chips are hidden. Memories' "See them on the map" opens the whole trip (`mode=all`) with the filters.
- Stops with an address but no coordinates are looked up automatically when the map opens. The server tries Apple Maps first (only when its settings are set) and saves what it finds. The phone then looks up what is left and saves that too, so the pin appears without a button tap.
- Stops still without a pin are listed under the map ("N places couldn't be found"), each with its day. A stop with no address or name says "(add an address)".
- The Map screen shows pins for your bookings (blue-green), saved places (orange) and trip photos (indigo), for one trip at a time. Pick the trip from the chips at the top and filter by Everything, Itinerary, Saved or Photos.
- Tap a pin or a list row to see its name and detail, get **Directions** in Apple Maps (iPhone) or Google Maps (Android), or **Open** the booking, photo gallery or trip.
- Items that have an address but no coordinates are listed under "Pin them from their addresses". One tap looks the addresses up on the phone and saves the coordinates, so other screens get the pin too.
- On the web the map area shows "The map opens in the iPhone and Android app", and the list still works.

## How it works
- **Saved coordinates, plus geocoding for the itinerary (2026-12-22).** `GET /map/points` returns points from coordinates already stored on a booking, saved place or memory photo. The exception is the trip itinerary: an item with an address or name but no coordinates is geocoded on the server through Apple Maps (`apple_maps.geocode`). This runs only when the Apple Maps settings are set; without them no call is made. At most 8 places are looked up per request, no new lookup starts after 10 seconds, a place that was not found is remembered for 1 hour in memory, and the coordinates are saved on the record, so each place is looked up once. Anything that still has no coordinates is returned as `unlocated`. The response keeps its `routing_note`: "Routes and travel times are not connected. The map only shows coordinates already saved."
- **Trip points (with `travel_space_id`).** Viewer access to the trip. Pins come from itinerary items of kinds accommodation, stay, activity, restaurant and transport (booking-backed items use the booking's id and open it; others use the item id), sorted by start time and numbered with `order`, each with `category`, `starts_on` and `address`. Flights are skipped; cancelled bookings are skipped. Items lacking coordinates go to `unlocated` (kind `booking` or `item`) with a lookup query from the address or location label.
- **Itinerary mode (`mode=itinerary`, 2026-12-22).** With a trip, the response holds only those itinerary points and unlocated items: no saved places, no photos and no bookings outside the itinerary. Each point has `day` (1 for the trip's first day, null when the item has no date or falls before the start). Each unlocated item has `day`, and `lookup: false` when there is nothing to search for.
- **Which bookings (no trip given).** The caller's own bookings (`user_id`), filtered to the chosen trip; cancelled bookings are skipped. A booking without coordinates is listed under `unlocated` with a lookup text taken from `details` (`address`, `meeting_point`, `pickup_location` or `venue`, combined with the property or venue name), or else the property name or location label. Flights are never listed as unlocated.
- **Titles.** Hotel or venue name from the confirmation (`property_name`, `experience_name`, `venue`, `title`), then the location label, then the provider.
- **Saved places.** The caller's own saved places, for the trip or with no trip. Places with no coordinates go to `unlocated` using the name and address.
- **Photos.** The caller's own memory photos that have both coordinates; title is the place label, caption or file name.
- **Without a trip id** the endpoint returns the caller's points across all trips. With one, the caller must have access to that trip (otherwise 404).
- **Pinning from addresses** (mobile). `expo-location` geocodes each address on the phone. On Android the app first asks for foreground location permission, and stops with a message if refused. Results are saved with `PATCH /bookings/{id}` (for bookings), `PATCH /itinerary-items/{id}/location` (for non-booking items) or `PATCH /saved-places/{id}/location` (for places). Addresses that cannot be found are counted and reported.
- **Map engine.** `react-native-maps` (Apple Maps on iOS, Google Maps on Android), with no web view and no third-party tiles. The map refits to the visible points when the set changes.

Known gaps:
- Routes use the public OSRM demo server from the phone (only stop coordinates are sent) and are driving routes; no travel times or clustering. "Directions" hands off to the phone's map app.
- Without a trip, bookings and photos are limited to the caller's own; the trip map includes members' itinerary stops.
- The Photos filter opens the whole Memories screen, not the single photo.
- Photo points are not shown on web.

## Screens and components
- `apps/mobile/app/map.tsx`: Map screen (trip chips, filters, detail card, list, pin-from-address button).
- `apps/mobile/components/TripMap.tsx`: native map with numbered itinerary pins, route polylines and other pins coloured by kind; `apps/mobile/lib/route.ts`: OSRM route legs with straight-line fallback; `TripMap.web.tsx`: web placeholder.
- `apps/mobile/components/SpacePlaces.tsx`: where saved places are added; they appear here once they have coordinates.
- Entry points: Home and trip hub cards, and photo points link to [Memories](memories.md). Trip map links open `/map?space=<id>&mode=itinerary` (trip hub Map tile, itinerary View map, Tools Map link); Memories' "See them on the map" opens `mode=all`.

## API
All paths are under `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/map/points?travel_space_id&mode` (both optional) | Points, unlocated items and the routing note. `mode=itinerary` (with a trip) returns only the itinerary | Signed-in user; trip member when a trip is given |
| PATCH | `/itinerary-items/{item_id}/location` | Save coordinates for a non-booking itinerary item | Trip editor |
| PATCH | `/saved-places/{place_id}/location` | Save coordinates the phone looked up | Place owner or trip member |
| PATCH | `/bookings/{booking_id}` | Save coordinates on a booking (used by pinning) | Trip member with edit role |

## Data
No tables of its own. It reads `latitude` and `longitude` on bookings, on locations behind saved places, and on `memory_photos`.

## Settings
None on the server. Native map keys and permissions are set in the app config (`apps/mobile/app.json`).

## Tests
- `apps/api/tests/test_map_wallet.py` (`test_map_wallet_and_split_use_only_saved_records`): only saved records appear, and the routing note says routing is not connected.

- `apps/api/tests/test_map_wallet.py` (`test_trip_map_follows_the_itinerary_in_order_and_skips_flights`): order, flights excluded, unlocated query.

## History
- `3daa776 2026-11-23 Prepare Travel OS for a hosted launch with real sign-in and trip coverage.`
- `fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.`
- `d719058 2026-11-24 Fix bugs found in a full sanity pass and add an end-to-end test of every module.`

## Related
[Memories](memories.md), [Bookings](bookings.md), [Itinerary and stay gaps](itinerary-and-stay-gaps.md), [Discover and providers](discover-and-providers.md), [Travel spaces](travel-spaces.md)

**2026-12-08:** the trip map shares Discover's palette (light/dark styles, Google provider when a Maps key is present; Expo Go on iOS still shows Apple Maps) and opens centred on the trip's main city (geocoded from the trip destination), fitting only pins within about 1.5 degrees of it.

*Last reviewed: 2026-12-08 against commit 8171b06 (plus uncommitted changes).*

## 2026-12-17: day map

`/map?space=<trip>&day=YYYY-MM-DD` opens a full-screen map of one day (`components/itinerary/DayMap.tsx`): a Today / Tomorrow / All of the city switch, and a panel of stop cards at the bottom. Done stops are grey, the current one coral and the rest mint. Directions opens the phone's maps app. `/map` without `day` is unchanged. See [Trip phases](trip-phases.md).

## 2026-12-22: itinerary mode and server geocoding

- Trip map links open `/map?space=<trip>&mode=itinerary`, which shows only that trip's itinerary in day order with "Day N · Activity" labels. Trip chips and filters are hidden in this mode. `mode=all` (with a trip) keeps the full map and filters.
- `GET /map/points` gained `mode`. Points gained `day`. Unlocated items gained `day` and `lookup`. Address-only itinerary items are geocoded on the server through Apple Maps, at most 8 per request and within 10 seconds, and saved. Misses are remembered for 1 hour. The unlocated list is printed under the map, and the phone's pin button skips items with `lookup: false`.
- Pure helpers live in `apps/mobile/lib/tripMap.ts` (`mapMode`, `mapPointsPath`, `itineraryMapHref`, `pinSubtitle`, `missedLabel`); tests in `lib/tripMap.test.mjs`. Server tests: `apps/api/tests/test_itinerary_map.py`.
- Not built: road routes and the day map (`/map?day=`) are unchanged from 2026-12-17.

*Last reviewed: 2026-12-22, PENDING · geocoding time limit and remembered misses. Previously 2026-12-22, 18b3dab · itinerary mode, `mode` and `day` params, server geocoding through Apple Maps. Previously 2026-12-17 against commit f1e46bd.*
