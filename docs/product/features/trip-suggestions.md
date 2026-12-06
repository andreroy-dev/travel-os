# Trip suggestions

> The app notices bookings that belong together and offers to create a trip for them.

## What it does (for users)
- When imported bookings fit no existing trip, the app groups them and shows a card such as "3 bookings for Lisbon", with the dates and a suggested title.
- "Yes, create it" asks for the trip's name, then opens the full new-trip form (where you start, destination, the trip's own dates, currency, invites), with the name and destination filled in. A booking does not set the trip's length: the form asks for the whole trip's dates, which must include the booking and can start earlier and end later. Creating the trip files the bookings into it and opens it.
- The card can ask to check Gmail first, so suggestions are fresh.

## How it works
- Input is pending bookings (unfiled, dated) that match no trip. They are grouped into a cluster when a booking starts within 14 days of the cluster's end and the whole span stays at or under 60 days.
- Destination guess: for a flight, the last segment's destination (code or name); otherwise the location label. With several places the app picks the middle one, so a round trip ends where it began.
- Each suggestion has booking ids, destination, start and end dates, booking count, a headline and a title ("Trip to <destination>" or "New trip").
- The app files the bookings with `POST /bookings/{id}/add-to-itinerary` (`travel_space_id` of the new trip) after `POST /travel-spaces`. `POST /trips/suggestions/accept` still exists (it creates a trip from the name alone) but the app no longer calls it.
- Accepting through `/trips/suggestions/accept` creates a holiday trip with the user as owner and files the bookings, writing an audit entry "filed" per booking. If any booking is no longer pending the API returns 409.
- Known gaps:
  - Destination is a guess from text; there is no map or geocoding check here.
  - Suggestions are computed on request, not stored.

## Screens and components
`apps/mobile/components/TripSuggestions.tsx` loads suggestions and can run `POST /integrations/gmail/sync`. "Yes, create it" opens a "Name your trip" sheet whose Continue pushes `/new-space` with `bookings` (comma-separated ids), `title`, `place`, `booked_from`, `booked_to` and `headline`. `apps/mobile/app/new-space.tsx` shows the booking on every step, starts on "I already booked things", offers only fixed trip dates, refuses dates that leave the booking out, files the bookings after creating the trip and replaces the screen with the new trip.

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /trips/suggestions | Grouped suggestions | Signed-in user |
| POST | /trips/suggestions/accept | Create the trip and file bookings (201); body `booking_ids`, `title` | Signed-in user |

Under `/api/v1`. Logic: `suggest_trips` and `accept_trip` in `apps/api/app/services/pending.py`.

## Data
Uses `bookings`, `travel_spaces`, trip members and `audit_logs`; no table of its own.

## Settings
n/a

## Tests
No test dedicated to suggestions was found. Related coverage is in `apps/api/tests/test_pending_bookings.py` (not checked for suggestion cases).

## History
- b33cc9a 2026-12-07 "Yes, create it" goes through the full new-trip form; the booking's dates are a floor for the trip's dates, not its length.
- 10a3593 2026-11-29 Make creating a trip effortless: name-only form, modal dates with approximate month, and Gmail-based trip suggestions.

## Related
[Pending bookings](pending-bookings.md), [Gmail inbox sync](gmail-inbox-sync.md), [Travel spaces](travel-spaces.md), [Bookings](bookings.md)

*Last reviewed: 2026-12-07 against commit b33cc9a.*
