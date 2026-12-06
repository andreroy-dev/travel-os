# Trip cities

> The cities a trip stays in, in order, and which city you are in on each day. Cities come from your bookings, from the plan you make when creating the trip, from the city editor and from the AI planner. There is no separate "route": the cities and their nights are the trip's shape.

## What it does (for users)
- **Every itinerary day shows its city**: "In Goa", "Goa → Mumbai" on a travel day, "Leaving Mumbai" on the last day, plus "Next: Mumbai from Thu 10" when a change is coming. The same city line heads the sheet that opens when you tap an item ("This plan is in …" when the item itself is elsewhere). The Calendar tab lists each month's cities ("Goa 1 Dec–4 Dec · Mumbai 4 Dec–6 Dec") and marks the day you arrive in a city with its first three letters. All of these update as soon as the Cities card is saved.
- **Cities card** above the itinerary: "Goa 3n · Mumbai 2n", or just "Madrid · Lisbon" when the trip has no dates or nights yet (the cities chosen when the trip was made always show). A trip with exactly one city has no Cities card: every day simply reads "In Goa". The card shows when no city is set yet or when there are two or more. Edit opens "Cities on this trip": the cities from your bookings (read only, with their dates) and your planned cities, in order, each with a − nights + stepper, ↑ to move it earlier, ✕ to remove and "+ Add a city" (cities of the trip's countries, or any typed name). Nights left blank take an even share of the free nights (shown in grey). The editor warns when the plan has more nights than the trip.
- **New-trip wizard** asks, for an international trip, "More than one country?" and then, for every trip, "Going to more than one city?". One city is a single picker; several cities use the same nights editor. A domestic trip lists your home country's **cities** (India no longer lists states). See [Travel Spaces](travel-spaces.md#new-trip-wizard).
- **Imported bookings** (Gmail, forwarding, typed) set their own cities: where a flight, train, bus or ferry arrives, where a hotel is, where a rental car is dropped off. A booked city takes the nights its bookings cover; planned cities fill the other nights.
- **AI planner**: a request like "3 nights in Lisbon and 2 nights in Porto" becomes a city plan with nights, saved when the draft is made (see [AI planner](ai-planner.md)).
- A planned change of city asks how you are getting there, the same as a booked one (see [Itinerary and stay gaps](itinerary-and-stay-gaps.md)).

## How it works
- `services/trip_cities.py`, no AI: string parsing plus the bundled IATA airport list.
  - `booking_city`: flights use the last segment's arrival (airport code → city), trains, buses and ferries their destination with station words dropped ("Chennai Central" → Chennai), car rentals and transfers the drop-off, cruises the disembarkation port, hotels the town in the address ("…, 75001 Paris, France" → Paris).
  - `route_from_bookings`: live dated bookings in date order; consecutive bookings in the same city merge into one stop; a last stop equal to the traveller's home city is dropped (coming home is not a stop).
  - `sync_trip_cities` rebuilds the `booking` rows and keeps `manual` ones, removing a manual city a booking now covers.
  - `replace_plan` replaces every `manual` row with the given list (name, country_code, nights, optional dates), in order; booked rows are untouched and a repeated name keeps its first place. Used by `PUT /cities`, trip create and the planner draft.
  - `lay_out` gives each night of the trip one city: (1) booked cities take the nights from arrival to leaving (to the next booked arrival or the trip end when they have no leave date); (2) a planned city with dates and no nights keeps those nights if free; (3) other planned cities fill the free nights in order, each its `nights` or an even share of what is left; (4) a night still empty stays in the previous night's city. At most 400 days.
  - `day_plan` returns every day of the trip (start to end inclusive) with `city`, `country_code`, `source`, `from_city` (set on a day you change city), `departure` (last day, no night) and `next_city`/`next_on`, plus `stops`: consecutive nights in one city merged into dated stops with their night counts. With no trip dates it uses the span of the booked cities; with neither, `days` is empty and `stops` lists every city in order with no dates and `nights` only where planned.
  - `night_cities` feeds stay coverage, so planned cities also make "how are you getting there" prompts.
- Sync runs whenever a booking's itinerary item is synced (`services/itinerary_sync.py`, which also sets `itinerary_items.city`) and when a booking is deleted; `GET /days` also syncs before laying out.
- Names are compared with `norm` (lower case, accents and punctuation dropped).
- **Known gaps:**
  - Two names for one town ("Bengaluru", "Bangalore") are two cities.
  - Existing itinerary rows get their city the next time their booking is synced.
  - Only bookings make booked cities; your own stays and journeys do not.
  - The city list in the pickers is the bundled `lib/places.ts` list; other towns are typed.

## Screens and components
- `apps/mobile/components/TripCitiesBar.tsx`: the Cities card and its editor sheet, above the coverage summary on the Itinerary tab of `app/spaces/[id].tsx`, which hides it when the `/days` stops name exactly one city.
- `apps/mobile/components/CityPlan.tsx`: the ordered city list with nights steppers (or a single picker), `shownNights` and `planLine` ("Goa 3n · Mumbai 2n"). Used by the wizard and the Cities card.
- `apps/mobile/app/spaces/[id].tsx`: the city line on each itinerary day and in the item sheet, from `GET /days` (reloaded after the Cities card saves).
- `apps/mobile/components/SpaceCalendar.tsx`: month city lines and arrival-day labels from the `/days` stops.
- `apps/mobile/components/SearchPicker.tsx`, `apps/mobile/lib/places.ts` (`citiesOf`, `findCity`) and `apps/mobile/lib/regions.ts` (`countryName`).
- The Route card (`TripRoute.tsx`) was removed.

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/travel-spaces/{id}/cities` | The trip's cities in order (booked and planned, with `nights`) | Viewer and above |
| PUT | `/travel-spaces/{id}/cities` | Replace the planned cities: `{cities: [{name, country_code?, nights?, arrive_on?, leave_on?}]}` | Editor and above |
| GET | `/travel-spaces/{id}/days` | Every day with its city, and the stops (undated on a trip without dates) | Viewer and above |
| POST | `/travel-spaces/{id}/cities` | Add one planned city (201; 409 if already on the trip) | Editor and above |
| PATCH | `/travel-spaces/{id}/cities/{city_id}` | Edit a planned city (404 missing, 409 booked) | Editor and above |
| DELETE | `/travel-spaces/{id}/cities/{city_id}` | Remove a planned city (204; 404 missing, 409 booked) | Editor and above |
| POST | `/travel-spaces` | `cities` (with `nights`) on create become the plan | Signed-in user |
| POST | `/travel-spaces/{id}/planner/draft` | The brief's `stops` become the plan | Contributor and above |

## Data
- `TripCity` (table `trip_cities`): travel_space_id (cascade), name, country_code, arrive_on, leave_on, **nights** (planned cities; null means an even share), source (`booking` or `manual`), position, booking_ids (JSON).
- `ItineraryItem.city`.
- Migrations `b8d4f2a6c3e7` (table) and `c3e7a9d1f4b2` (`nights`, revises `b8d4f2a6c3e7`).

## Settings
n/a.

## Tests
- `apps/api/tests/test_trip_cities.py`: name normalising, city from each booking type, route merging and home-city drop, create with cities, add/edit/remove, a booking taking over a planned city, 409 and 404 cases.
- `apps/api/tests/test_trip_days.py`: planned nights in order, even shares and leftovers, booked cities winning, a planned change of city asking for travel, `/days` from the wizard plan and `PUT /cities`, an imported booking setting its days' city, the planner draft saving the plan, an undated trip still listing its cities.
- `apps/api/tests/test_stay_coverage.py`: moves only between different known cities.

## History
- b33cc9a 2026-12-07 Add trip cities, the Route card and city-based travel prompts.
- 2403f9a 2026-12-07 Cities with nights, a city on every itinerary day, the Cities card and editor, multi-city and multi-country wizard questions, planner stops; Route card removed.
- 7801d97 2026-12-07 City line in the item sheet; cities on the Calendar tab.
- 7846aa3 2026-12-07 Cities show on trips without dates or nights; no Cities card on one-city trips.

## Related
- [Travel Spaces](travel-spaces.md)
- [Itinerary and stay gaps](itinerary-and-stay-gaps.md)
- [AI planner](ai-planner.md)
- [Bookings](bookings.md)
- [Journeys and stays](journeys-and-stays.md)

*Last reviewed: 2026-12-07 against commit 7846aa3.*
