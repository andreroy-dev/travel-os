# Bookings

> Every flight, stay, activity and ride in one place, whether it came from email, a file or your own typing.

## What it does (for users)
- A booking records what you have reserved: category, provider, confirmation reference, status, start and end time, place, price, cancellation policy, notes and type-specific details.
- Add one by hand, import it (Gmail, forwarded email, pasted text, PDF, screenshot) or let the app find it.
- Open a booking to see where it came from, with a link back to the original Gmail message when it came from Gmail.
- Edit any field, change its status, move it to another trip, or delete it.
- On a group trip, a priced booking that is not cancelled shows "Split this with the group", which opens the trip ledger's add sheet filled with the booking's name, amount, currency and category, linked by `booking_id`.
- Bookings show per trip and in a full list, cancelled ones marked as such.

## How it works
- Categories: flight, accommodation, activity, restaurant, car_rental, train, bus, transfer, cruise, insurance, other. Statuses: confirmed, modified, cancelled, completed, planned. Sources: manual, gmail, upload, screenshot, forward.
- Times are stored as real instants (UTC) with the IANA zone of the start place (`timezone`) and end place (`end_timezone`, defaulting to the start zone). Start and end calendar days are computed in those zones, see [Time zones](time-zones.md).
- Create (`POST /bookings`, 201) validates the trip with the ownership check, applies the fields, updates the itinerary and writes an audit entry "created". Update (`PATCH`) changes only the fields sent; category, provider and status cannot be emptied (422); timezone, currency and date order are validated; the itinerary is re-synced and an audit entry records a field diff (details are shown as "changed"). Delete returns 204 and writes an audit entry "deleted".
- Confirmation references are trimmed and upper-cased. Oversized `details` are rejected.
- `GET /bookings/fields` returns the field catalog per category, so the app builds its forms from the server. Details are cleaned by category: unknown keys are dropped, values trimmed to 240 characters, flights can carry segments.
- Identity fields added with booking identity work: `source_channel`, `sender_domain`, `booking_url` and `dedup_key` (a hash of provider, reference, surname and start date) for finding duplicates.
- Booking detail lists sources: the kind (prefix of the email id, or "email"), subject, received time and, for Gmail, a link `mail.google.com/mail/u/0/#all/<id>`.
- Known gaps:
  - Role rules for editing a booking on a shared trip were not traced here; creation checks trip access, and see [Trip members and roles](trip-members-and-roles.md).
  - `completed` and `planned` statuses exist in the model; where they get set was not traced.

## Screens and components
- `apps/mobile/app/bookings/[id].tsx` (detail, "Edit, change status or move", "Delete booking", "Open original email").
- `apps/mobile/app/new-booking.tsx` (add or edit), `apps/mobile/app/trip-bookings.tsx` (per trip list), `apps/mobile/app/import-confirmation.tsx` (paste, PDF, screenshot import).
- `apps/mobile/components/FlightCard.tsx`, `StayCard.tsx`.

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /bookings/fields | Field catalog per category | Signed-in user |
| GET | /bookings | List (optional `travel_space_id`), ordered by start | Signed-in user; trip members for a trip |
| POST | /bookings | Create (201) | Signed-in user |
| GET | /bookings/{booking_id} | Detail with sources | Booking owner |
| PATCH | /bookings/{booking_id} | Update sent fields | Booking owner |
| DELETE | /bookings/{booking_id} | Delete (204) | Booking owner |

Under `/api/v1`, in `apps/api/app/api/v1/routes/bookings.py`. Pending and filing routes are in [Pending bookings](pending-bookings.md).

## Data
`bookings` (see fields above plus latitude, longitude, notes, details JSON). Migration `b7d1e4a9c302_booking_identity_fields`. Details rules: `apps/api/app/services/booking_details.py`.

## Settings
n/a

## Tests
`test_booking_identity.py`, `test_e2e_sanity.py`, `test_audit_log.py` in `apps/api/tests`.

## History
- (uncommitted) 2026-12-06 UI/UX plan build: "Split this with the group" on priced bookings in group trips.
- 0e99b1b 2026-11-10 Add Travel OS with Gmail booking import and typed booking details.
- 3daa776 2026-11-23 Prepare Travel OS for a hosted launch with real sign-in and trip coverage.
- fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.
- 8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.
- 2219076 2026-11-29 Catch missed booking emails and let users add unfiled bookings to the itinerary in one tap.
- a4d9000 2026-11-29 Record who changed what: audit log for bookings and trip members, with a per-trip activity feed.
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.

## Related
[Gmail inbox sync](gmail-inbox-sync.md), [Email forwarding](email-forwarding.md), [Pending bookings](pending-bookings.md), [Booking reviews](booking-reviews.md), [Itinerary and stay gaps](itinerary-and-stay-gaps.md), [Journeys and stays](journeys-and-stays.md), [Activity feed](activity-feed.md), [Time zones](time-zones.md), [Wallet and documents](wallet-and-documents.md)

*Last reviewed: 2026-12-06 against commit 975486b + uncommitted.*
