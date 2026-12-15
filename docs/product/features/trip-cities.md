# Trip cities

> The cities a trip stays in, in order, and which city you are in on each day. Cities come from your bookings, from the plan you make when creating the trip, from the city editor and from the AI planner. There is no separate "route": the cities and their nights are the trip's shape.

## What it does (for users)
- **Every itinerary day shows its city**: "In Goa", "Goa → Mumbai" on a travel day, "Leaving Mumbai" on the last day, plus "Next: Mumbai from Thu 10" when a change is coming. The same city line heads the sheet that opens when you tap an item ("This plan is in …" when the item itself is elsewhere). The Calendar tab lists each month's cities ("Goa 1 Dec–4 Dec · Mumbai 4 Dec–6 Dec") and marks the day you arrive in a city with its first three letters. All of these update as soon as the Cities card is saved.
- **Cities card** above the itinerary: "Goa 3n · Mumbai 2n", or just "Madrid · Lisbon" when the trip has no dates or nights yet (the cities chosen when the trip was made always show). A trip with exactly one city has no Cities card: every day simply reads "In Goa". The card shows when no city is set yet or when there are two or more. Edit opens "Cities on this trip": the cities from your bookings (read only, with their dates) and your planned cities, in order, each with a − nights + stepper, ↑ to move it earlier, ✕ to remove and "+ Add a city" (cities of the trip's countries, or any typed name). Nights left blank take an even share of the free nights (shown in grey). The editor warns when the plan has more nights than the trip.
- **New-trip wizard** asks, for an international trip, "More than one country?" and then, for every trip, "Going to more than one city?". One city is a single picker; several cities use the same nights editor. A domestic trip lists your home country's **cities** (India no longer lists states). See [Travel Spaces](travel-spaces.md#new-trip-wizard).
- **Imported bookings** (Gmail, forwarding, typed) set their own cities: where a flight, train, bus or ferry arrives, where a hotel is, where a rental car is dropped off. A hotel shows only its town, never its name: "MEININGER Hotel München Olympiapark" is Munich, an address "…, Köln, Deutschland" is Cologne. A booking whose town cannot be found (no address and no known city in its name) adds no city. A booked city takes the nights its bookings cover; planned cities fill the other nights.
- **Plan vs booking conflicts**: when every planned city has its nights and a booked stay falls on nights the plan gives to another city ("3 nights Berlin, 4 Munich, 3 Frankfurt", but the hotel on two Munich nights is in Frankfurt), an alert above the itinerary reads "There's a conflict: Your itinerary has Munich for 2 nights, … but your booking for those nights is in Frankfurt." **Change the nights?** opens **Which is right?**: *Frankfurt, as booked* changes the plan so those nights are in Frankfurt (Munich gets fewer); *Munich, as planned* keeps the itinerary and says the booking needs changing, with **Open the booking**. The alert stays until the plan and the booking agree. A plan of even shares (no nights set) never conflicts.
- **Booking clashes**: two stays in different towns on the same night for the same person (a Munich hotel and a Berlin hotel both on 30 December) show "There's a conflict in bookings. We have one booking that says Munich, and another one that says Berlin", with Open buttons for each booking. On a group trip the card names who is affected. Plan vs booking conflicts are not shown on those nights, so the app never quietly changes the city to one of the clashing bookings. Works for solo and group trips.
- **AI planner**: a request like "3 nights in Lisbon and 2 nights in Porto" becomes a city plan with nights, saved when the draft is made (see [AI planner](ai-planner.md)).
- A planned change of city asks how you are getting there, the same as a booked one (see [Itinerary and stay gaps](itinerary-and-stay-gaps.md)).

## How it works
- `services/trip_cities.py`, no AI: string parsing plus the bundled IATA airport list.
  - `booking_city`: flights use the last segment's arrival (airport code → city), trains, buses and ferries their destination with station words dropped ("Chennai Central" → Chennai), car rentals and transfers the drop-off, cruises the disembarkation port, hotels the town from `services/city_names.py`: first the address (`city_in_address`: streets, postcodes, countries and states skipped, a known city nearest the end preferred), then a known city inside the property name or label (`city_in_name`), then the word after "Hotel"/"Hostel". Known cities are the app list (`app/data/cities.json`, copied from `lib/places.ts`) plus the airport list; local and old names map to the app's (`canonical`: München → Munich, Bangalore → Bengaluru, Madgaon → Goa). Nothing found means no city, never the hotel name.
  - `route_from_bookings`: live dated bookings in date order; consecutive bookings in the same city merge into one stop; a last stop equal to the traveller's home city is dropped (coming home is not a stop).
  - `sync_trip_cities` rebuilds the `booking` rows and keeps every `manual` one, including a planned city a booking also covers: the plan stays whole so bookings can be checked against it.
  - `replace_plan` replaces every `manual` row with the given list (name, country_code, nights, optional dates), in order; booked rows are untouched and a repeated name keeps its first place. Used by `PUT /cities`, trip create and the planner draft.
  - `lay_out` gives each night of the trip one city: (1) booked cities take the nights from arrival to leaving (to the next booked arrival or the trip end when they have no leave date), and a planned city that is also booked gets its nights from the booking; (2) a planned city with dates and no nights keeps those nights if free; (3) other planned cities fill the free nights in order, each its `nights` or an even share of what is left; (4) a night still empty stays in the previous night's city. At most 400 days.
  - `day_plan` returns every day of the trip (start to end inclusive) with `city`, `country_code`, `source`, `from_city` (set on a day you change city), `departure` (last day, no night) and `next_city`/`next_on`, plus `stops`: consecutive nights in one city merged into dated stops with their night counts. With no trip dates it uses the span of the booked cities; with neither, `days` is empty and `stops` lists every city in order with no dates and `nights` only where planned.
  - `find_conflicts` (only when every planned city has nights or dates): lays out the plan alone, compares it night by night with booked stays (bookings with a check-out day), and returns runs of nights where the cities differ as `conflicts` in `GET /days` (`planned_city`, `booked_city`, `start`, `end` = the morning after the last night, `nights`, `booking_ids`).
  - `follow_booking` (the booking is right): takes the plan's nights, puts the booked city on the conflict's nights, and saves the result as the new plan (cities with nights, in order; a city visited twice gets two entries). 409 when there is no conflict on those nights.
  - Booking clashes come from `services/group_coverage.py` (`booking_clashes`): per person per night, live accommodation bookings with a town; two or more different towns is a clash, and back-to-back nights between the same bookings are one clash. `day_plan` returns them as `clashes` and drops `conflicts` on any night that overlaps a clash.
  - `night_cities` feeds stay coverage, so planned cities also make "how are you getting there" prompts.
- Sync runs whenever a booking's itinerary item is synced (`services/itinerary_sync.py`, which also sets `itinerary_items.city`) and when a booking is deleted; `GET /days` also syncs before laying out.
- Names are compared with `norm` (lower case, accents and punctuation dropped, local names mapped to the app's: "München" equals "Munich").
- **Known gaps:**
  - Only names in the alias list are matched across languages; other spellings of one town are two cities.
  - Choosing *as planned* in a conflict changes nothing in the app: the booking has to be changed at its provider.
  - Existing itinerary rows get their city the next time their booking is synced.
  - Only bookings make booked cities; your own stays and journeys do not.
  - The city list in the pickers is the bundled `lib/places.ts` list; other towns are typed.

## Screens and components
- `apps/mobile/components/BookingChecks.tsx`: the booking clash cards (and people gaps, see [Itinerary and stay gaps](itinerary-and-stay-gaps.md)), above the plan conflicts.
- `apps/mobile/components/TripConflicts.tsx`: the conflict alert and the "Which is right?" sheet, above the Cities card.
- `apps/mobile/components/TripCitiesBar.tsx`: the Cities card and its editor sheet (the plan covers the whole trip, booked cities included), above the coverage summary on the Itinerary tab of `app/spaces/[id].tsx`, which hides it when the `/days` stops name exactly one city.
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
| GET | `/travel-spaces/{id}/days` | Every day with its city, the stops (undated on a trip without dates) and plan vs booking `conflicts` | Viewer and above |
| POST | `/travel-spaces/{id}/cities/follow-booking` | `{start, end}`: the booking is right, change the plan for those nights; returns the new `/days` (409 if no conflict there) | Editor and above |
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
- `apps/api/tests/test_trip_cities.py`: name normalising, city from each booking type, route merging and home-city drop, create with cities, add/edit/remove, a booking setting a planned city's dates while the plan keeps it, 409 and 404 cases, the town from an address or property name (never the name itself).
- `apps/api/tests/test_trip_days.py`: planned nights in order, even shares and leftovers, booked cities winning, a planned change of city asking for travel, `/days` from the wizard plan and `PUT /cities`, an imported booking setting its days' city, the planner draft saving the plan, an undated trip still listing its cities, a hotel in another city than planned being a conflict that `follow-booking` resolves, an even-share plan never conflicting.
- `apps/api/tests/test_booking_people.py`: a Munich and a Berlin stay on the same night clash (and hide the plan conflict), solo and group.
- `apps/api/tests/test_stay_coverage.py`: moves only between different known cities.

## History
- b33cc9a 2026-12-07 Add trip cities, the Route card and city-based travel prompts.
- 2403f9a 2026-12-07 Cities with nights, a city on every itinerary day, the Cities card and editor, multi-city and multi-country wizard questions, planner stops; Route card removed.
- 7801d97 2026-12-07 City line in the item sheet; cities on the Calendar tab.
- 021b7e8 2026-12-07 Booked cities are towns, never hotel names; plan vs booking conflicts.
- 88e07aa 2026-12-07 Booking clashes (two towns on one night); plan conflicts hidden where bookings clash.
- 7846aa3 2026-12-07 Cities show on trips without dates or nights; no Cities card on one-city trips.
- 021b7e8 2026-12-07 Booked cities are the town, never the hotel name; local names match (München = Munich); plan vs booking conflicts with "Which is right?".

## Related
- [Travel Spaces](travel-spaces.md)
- [Itinerary and stay gaps](itinerary-and-stay-gaps.md)
- [AI planner](ai-planner.md)
- [Bookings](bookings.md)
- [Journeys and stays](journeys-and-stays.md)

**2026-12-08:** stays in a city outside the plan already take their own nights in the day plan; the typeahead and `places/cities` make sure the city is one the server recognises (`city_names` now knows the extra cities in `city_search.EXTRA_CITIES`).

- **Editing nights (2026-12-08):** nights can always be edited. A change that puts a confirmed booking in the wrong city is refused (delete the booking first); one that only disagrees with unbooked decisions asks for confirmation first. Decisions need every planned city to have its nights.

*Last reviewed: 2026-12-16 against the itinerary-direct change.*

> **2026-12-16, itinerary-direct change:** the itinerary no longer depends on decisions. Picks (AI or Discover "Push to itinerary") are plain itinerary items carrying their provider listing and open that page to book; any member can remove them; "Make a decision" is the separate path and notifies the group ("<name> has pushed a thing to be decided"). Only stays, flights and activities are bookable; restaurants are never. One-city trips need no city to decide.
