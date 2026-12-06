# Trip cities

> The towns a trip visits, in order, worked out from its bookings, so a trip knows it goes Bangalore → Goa → Mumbai without anyone typing it.

## What it does (for users)
- The trip page shows a **Route** card: each city with its dates and whether it is booked or only planned.
- Cities appear by themselves as bookings arrive: where a flight, train, bus or ferry arrives, where a hotel is, where a rental car is dropped off.
- You can add the places you plan to visit ("+ Add a city", with your country's regions suggested or any typed name) and remove them. A planned city that a booking later covers is shown once, as booked.
- The new-trip wizard's region or country becomes the first planned city.
- Each itinerary row shows its city, and the "how are you getting there" prompt only appears when you change city (see [Itinerary and stay gaps](itinerary-and-stay-gaps.md)).

## How it works
- `services/trip_cities.py`, no AI: string parsing plus the bundled IATA airport list.
  - `booking_city`: flights use the last segment's arrival (airport code → city), trains, buses and ferries their destination with station words dropped ("Chennai Central" → Chennai), car rentals and transfers the drop-off, cruises the disembarkation port, hotels the town in the address ("…, 75001 Paris, France" → Paris).
  - `route_from_bookings`: live dated bookings in date order; consecutive bookings in the same city merge into one stop; a last stop equal to the traveller's home city is dropped (coming home is not a stop).
  - `sync_trip_cities` rebuilds the `booking` rows and keeps `manual` ones, removing a manual city a booking now covers. Dated cities sort by arrival, undated planned ones after them.
- Sync runs whenever a booking's itinerary item is synced (`services/itinerary_sync.py`, which also sets `itinerary_items.city`) and when a booking is deleted.
- Names are compared with `norm` (lower case, accents and punctuation dropped).
- **Known gaps:**
  - Two names for one town ("Bengaluru", "Bangalore") are two cities.
  - Existing itinerary rows get their city the next time their booking is synced.
  - Only bookings make booked cities; your own stays and journeys do not.

## Screens and components
- `apps/mobile/components/TripRoute.tsx`: the Route card on `app/spaces/[id].tsx`, after the trip-dates card.
- `apps/mobile/components/SearchPicker.tsx` and `apps/mobile/lib/regions.ts`: the searchable list and the per-country region names.

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/travel-spaces/{id}/cities` | The trip's cities in order | Viewer and above |
| POST | `/travel-spaces/{id}/cities` | Add a planned city (201; 409 if already on the route) | Editor and above |
| PATCH | `/travel-spaces/{id}/cities/{city_id}` | Edit a planned city (404 missing, 409 booked) | Editor and above |
| DELETE | `/travel-spaces/{id}/cities/{city_id}` | Remove a planned city (204; 404 missing, 409 booked) | Editor and above |
| POST | `/travel-spaces` | `cities` on create become planned cities | Signed-in user |

## Data
- `TripCity` (table `trip_cities`): travel_space_id (cascade), name, country_code, arrive_on, leave_on, source (`booking` or `manual`), position, booking_ids (JSON).
- `ItineraryItem.city`.
- Migration `b8d4f2a6c3e7` (revises `a7c3e9f1b5d2`).

## Settings
n/a.

## Tests
- `apps/api/tests/test_trip_cities.py`: name normalising, city from each booking type, route merging and home-city drop, create with cities, add/edit/remove, a booking taking over a planned city, 409 and 404 cases.
- `apps/api/tests/test_stay_coverage.py`: moves only between different known cities.

## History
- b33cc9a 2026-12-07 Add trip cities, the Route card and city-based travel prompts.

## Related
- [Travel Spaces](travel-spaces.md)
- [Itinerary and stay gaps](itinerary-and-stay-gaps.md)
- [Bookings](bookings.md)
- [Journeys and stays](journeys-and-stays.md)

*Last reviewed: 2026-12-07 against commit b33cc9a.*
