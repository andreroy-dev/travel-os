# Journeys and Stays
> Add a place you are sleeping or a trip between two places in a few taps, without needing a booking confirmation.

## What it does (for users)
- A **stay** is somewhere you sleep that you arranged yourself: a friend's flat, a family home, a place you already paid for elsewhere. Give a name or place and the nights in one calendar: tap the night you arrive, then the day you leave (at least one night).
- A **journey** is a leg from one place to another by any mode, with a depart date and an arrive date.
- Both appear straight away in the trip itinerary and fill the matching gaps in the nights and moves checks.
- They are not bookings. They hold no ticket or confirmation. To store a ticket, add a booking instead; the journey screen says so.

## How it works
- Creating a stay or journey writes the row and then its itinerary item in the same request (`sync_stay_itinerary`, `sync_journey_itinerary`). Deleting the stay or journey removes the item.
- Date order is checked: a stay's end cannot be before its start, a journey's arrival cannot be before its departure.
- A stay can be given an accommodation type and a destination name and country code; notes are optional.
- Journeys have a mode (default "other"). Listing orders journeys by depart date.
- All writes need editor role on the trip. Reads need viewer.
- **Known gaps:** there is no edit call; to change one, delete and add it again.

## Screens and components
- `apps/mobile/app/add-stay.tsx`: name or place, a "Nights here" range calendar (`DateRangeField`, prefilled with the gap), "Add to itinerary", and "Find a place to book instead" (goes to Discover). May be prefilled from a gap.
- `apps/mobile/app/add-journey.tsx`: From, To, date steppers, Notes. Prefilled from a move. Shows "This adds it to your itinerary. To store a ticket, add it as a booking instead."
- `apps/mobile/components/StayCard.tsx` and `StaySearchSheet.tsx`: display and provider search.

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | `/stays` | Add a stay (travel_space_id, title, accommodation_type, destination_name, country_code, start_date, end_date, notes) | Editor and above |
| GET | `/travel-spaces/{id}/stays` | List stays on a trip | Viewer and above |
| DELETE | `/stays/{id}` | Remove a stay | Editor and above |
| POST | `/journeys` | Add a journey (travel_space_id, origin_label, destination_label, mode, depart_on, arrive_on, notes) | Editor and above |
| GET | `/travel-spaces/{id}/journeys` | List journeys, by depart date | Viewer and above |
| DELETE | `/journeys/{id}` | Remove a journey | Editor and above |

## Data
- `Stay`: user_id, travel_space_id, title, accommodation_type, destination_id, start_date, end_date, notes.
- `Journey`: user_id, travel_space_id, origin_label, destination_label, mode (default "other"), depart_on, arrive_on, notes.
- Each has one `ItineraryItem` (kind stay or journey).
- Both tables were created in migration `c767c642008b`.

## Settings
n/a.

## Tests
- `apps/api/tests/test_stay_coverage.py`: a friend's place fills a gap; switching hotels asks how you are travelling unless travel is booked.
- `apps/api/tests/test_e2e_sanity.py`: add and list stays and journeys.

## History
- 3daa776 2026-11-23 Prepare Travel OS for a hosted launch with real sign-in and trip coverage.
- fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.

## Related
- [Itinerary and stay gaps](itinerary-and-stay-gaps.md)
- [Travel Spaces](travel-spaces.md)
- [Bookings](bookings.md)
- [Discover and providers](discover-and-providers.md)

**2026-12-08:** a stay's location is picked from a city typeahead (nothing listed until two letters; names starting with the letters, e.g. MA gives Macau, Madrid) instead of free text. The chosen city is stored as the stay's location, so the trip's itinerary puts the stay's nights in that city (a Macau stay inside a Hong Kong trip makes those days Macau) while the other days keep the plan.

*Last reviewed: 2026-12-08 against commit 45d39e9 (plus uncommitted changes).*
