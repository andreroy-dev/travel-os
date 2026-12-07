# Pending bookings

> Bookings found in your email that are not on a trip yet wait in one list until you file them.

## What it does (for users)
- Each pending booking shows how many people it is for (read from the confirmation: passengers, guests or party size) against the trip's headcount, and says when another booking is needed for the rest. "Add for everyone on the trip" files it with every member attached; adding by name (`traveller_ids`) attaches only those people. The booking owner can change the list later, and a split of its cost only ever includes those people.
- Imported bookings that do not belong to a trip show up as "pending" on the home screen.
- Each one suggests a trip when the dates match. You can add it to the suggested trip, choose another trip, or start a new trip for it.
- "Add all" files every dated pending booking in one tap. Bookings that fit no trip and fall within 14 days of each other share one new trip.
- If something looks off, the app asks first, for example "We couldn't read a date. When is this?" or "This runs 60 nights. Is that right, or is the end date wrong?"
- "I've sorted this" dismisses a booking from the list without filing it.

## How it works
- A pending booking has no trip, is not cancelled, is not dismissed (`details.itinerary_dismissed`), and did not end more than a day ago. They are sorted by start date, with undated ones last.
- Questions are generated for: no readable date, end before start, a stay longer than 45 nights, and a start date in the past ("Is it a trip you already took?").
- The suggested trip is the best date match among the user's non-archived trips.
- Filing puts the booking on the chosen or suggested trip, or creates a trip titled "Trip: <label>" (holiday, owner as member). The trip's dates are stretched to include the booking, and its status is updated.
- Auto-created trips are capped at 60 days. Bookings within 14 days of each other can share one trip.
- Filing and dismissing each write an audit entry (actions "filed" and "dismissed"). Once nothing is left to file, the "booking isn't on your itinerary yet" reminders are marked read.
- Known gaps:
  - Undated bookings are skipped by "Add all" and must be fixed by hand first.

## Screens and components
`apps/mobile/components/PendingBookings.tsx` (list with add and "I've sorted this"), shown on the home screen.

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /bookings/pending | Pending list with questions and a suggested trip | Signed-in user |
| POST | /bookings/pending/add-all | File every dated pending booking | Signed-in user |
| POST | /bookings/{booking_id}/add-to-itinerary | File one booking (optional `travel_space_id`, `traveller_ids`, `for_everyone`); returns `party_size`, `trip_size`, `needs_more_bookings` | Booking owner |
| POST | /bookings/{booking_id}/dismiss-pending | Dismiss (204) | Booking owner |

Under `/api/v1`, in `apps/api/app/api/v1/routes/bookings.py`; logic in `apps/api/app/services/pending.py`.

## Data
`bookings` (no `travel_space_id`; `details.itinerary_dismissed`), `notifications` kind `booking_pending`, `audit_logs`.

## Settings
n/a

## Tests
`apps/api/tests/test_pending_bookings.py`.

## History
- 2219076 2026-11-29 Catch missed booking emails and let users add unfiled bookings to the itinerary in one tap.
- 10a3593 2026-11-29 Make creating a trip effortless: name-only form, modal dates with approximate month, and Gmail-based trip suggestions.

## Related
[Trip suggestions](trip-suggestions.md), [Bookings](bookings.md), [Gmail inbox sync](gmail-inbox-sync.md), [Travel spaces](travel-spaces.md), [Itinerary and stay gaps](itinerary-and-stay-gaps.md), [Home dashboard](home-dashboard.md)

*Last reviewed: 2026-12-08 against commit 4433f1c (plus uncommitted changes).*
