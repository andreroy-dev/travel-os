# Bookings

> Every flight, stay, activity and ride in one place, whether it came from email, a file or your own typing.

## What it does (for users)
- A booking records what you have reserved: category, provider, confirmation reference, status, start and end time, place, price, cancellation policy, notes and type-specific details.
- Add one by hand, import it (Gmail, forwarded email, pasted text, PDF, screenshot) or let the app find it.
- Open a booking to see where it came from, with a link back to the original Gmail message when it came from Gmail.
- Edit any field, change its type or status, move it to another trip, or delete it.
- Everything you travel by sits under one **Travel** type: flight, bus, train, ferry, cruise, transfer and car rental. When you add or edit a booking you pick the type (Travel, Stay, Tour or activity, Restaurant, Insurance, Other), and for Travel you then pick how you travel. Bus, train, ferry, cruise and transfer bookings get From and To fields.
- Changing the type (for example a bus that was imported as a flight) keeps what still fits the new type, drops what doesn't (flight number, flight segments) and carries the airline across as the operator.
- On a group trip, a priced booking that is not cancelled shows "Split this with the group", which opens the trip ledger's add sheet filled with the booking's name, amount, currency and category, linked by `booking_id`.
- **Who is this booking for?** On a group trip, pick Everyone or some of the members. Only people on the trip can be picked. A stay, tour or activity can be for a subset; the trip then warns about members with no stay or ride (see [Itinerary and stay gaps](itinerary-and-stay-gaps.md)). With nobody picked, the booking is for the person who added it.
- **Seats:** flights, trains, buses, ferries and cruises record booked seats: one Seat field per traveller on a group trip, else a single Seat that takes several seats separated by commas ("L4, U4"). Seat numbers are upper-cased. Seats are also read from every imported email, forward, pasted text, PDF or screenshot for these five types (`extraction.py` `_seats`): "Seat: 14C", "Seat No 23", "Seats: L4, U4", "Seat(s): 7A, 7B and 7C", "Berth: 32", "Coach/Berth: S4/23". A count such as "No. of seats: 2" is not a seat. The seats fill the booking's seat list with nobody named, unless it already has seats; on a group trip the app hands them, in order, to the travellers without a seat.
- Bookings show per trip and in a full list, cancelled ones marked as such.

## How it works
- Categories: flight, accommodation, activity, restaurant, car_rental, train, bus, ferry, transfer, cruise, insurance, other. The travel categories (`TRAVEL_CATEGORIES` in `booking_details.py`: flight, train, bus, ferry, cruise, transfer, car_rental) form the Travel group; `category_group()` maps each category to its group and the field catalog carries it as `group`. The category is still stored per booking, so a bus stays a bus; the group is only for display and forms. Statuses: confirmed, modified, cancelled, completed, planned. Sources: manual, gmail, upload, screenshot, forward.
- Times are stored as real instants (UTC) with the IANA zone of the start place (`timezone`) and end place (`end_timezone`, defaulting to the start zone). Start and end calendar days are computed in those zones, see [Time zones](time-zones.md).
- Create (`POST /bookings`, 201) validates the trip with the ownership check, applies the fields, updates the itinerary and writes an audit entry "created". Update (`PATCH`) changes only the fields sent; category, provider and status cannot be emptied (422); timezone, currency and date order are validated; the itinerary is re-synced and an audit entry records a field diff (details are shown as "changed"). When `category` changes, `rekind_details()` reshapes the details for the new type: segments are kept only for flights, keys that belonged only to the old type are dropped, and airline and operator carry across. Delete returns 204 and writes an audit entry "deleted".
- Travellers and seats (`routes/bookings.py`, `_people`): `traveller_ids` must all be members of the booking's trip (422 "Only people on this trip can be on a booking."); a seat's `user_id` must be one of the travellers (422); a seat may carry only a name or nothing. Removing a traveller drops their seat, and moving a booking to another trip keeps only that trip's members. Changes are audited as "travellers" and "seats". `Booking.travellers` is the picked ids, or the creator when none are picked.
- Confirmation references are trimmed and upper-cased. Oversized `details` are rejected.
- `GET /bookings/fields` returns the field catalog per category, so the app builds its forms from the server. Details are cleaned by category: unknown keys are dropped, values trimmed to 240 characters, flights can carry segments.
- Identity fields added with booking identity work: `source_channel`, `sender_domain`, `booking_url` and `dedup_key` (a hash of provider, reference, surname and start date) for finding duplicates.
- Detection of the type from email (bus, train, ferry signals, overnight arrivals, invoices that must not move a ticket's dates) is described in [Gmail inbox sync](gmail-inbox-sync.md#how-it-works).
- Booking detail lists sources: the kind (prefix of the email id, or "email"), subject, received time and, for Gmail, a link `mail.google.com/mail/u/0/#all/<id>`.
- Known gaps:
  - Role rules for editing a booking on a shared trip were not traced here; creation checks trip access, and see [Trip members and roles](trip-members-and-roles.md).
  - `completed` and `planned` statuses exist in the model; where they get set was not traced.

## Screens and components
- `apps/mobile/app/bookings/[id].tsx` (detail; the kicker reads "Travel · Bus" for travel kinds; "Edit, change type, status or trip", "Delete booking", "Open original email").
- `apps/mobile/app/new-booking.tsx` (add or edit, with the Type and "Travel by" pickers and one Dates calendar: first tap the start, second tap the end; a one-day booking needs only the first tap), `apps/mobile/app/trip-bookings.tsx` (per trip list), `apps/mobile/app/import-confirmation.tsx` (paste, PDF, screenshot import).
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
`bookings` (see fields above plus latitude, longitude, notes, details JSON). Bus details: operator, origin, destination, boarding_point, dropping_point, departure_time, arrival_time, seat, ticket_number, bus_type, passengers. Ferry details: operator, vessel, origin, destination, departure_time, arrival_time, seat, passengers. Flight and cruise details include `seat`. Columns `traveller_ids` and `seats` (JSON lists, migration `d4a8c2e6f1b3_booking_travellers_and_seats`). Migration `b7d1e4a9c302_booking_identity_fields`. Details rules: `apps/api/app/services/booking_details.py`.

## Settings
n/a

## Tests
`test_travel_types.py` (bus not read as a flight, overnight dates, train and ferry detection, invoice guard, type change, bus, train, ferry and cruise seats read from email, a seat count is not a seat), `test_booking_identity.py`, `test_e2e_sanity.py`, `test_audit_log.py`, `test_booking_people.py` (only members as travellers, seats tied to travellers, upper-casing) in `apps/api/tests`.

## History
- 817d8e7 2026-12-07 Bus, train, ferry and cruise seats (and berths) read from imported emails and filled into the seat list; seat field for cruises.
- 88e07aa 2026-12-07 Who a booking is for, and booked seats per traveller; flight seats read from email.
- 84bbf30 2026-12-07 Travel group with flight, bus, train, ferry, cruise, transfer and car rental; type picker; details reshaped on a type change; better bus, train and ferry detection from email.
- d27a666 2026-12-06 UI/UX plan build: "Split this with the group" on priced bookings in group trips.
- 0e99b1b 2026-11-10 Add Travel OS with Gmail booking import and typed booking details.
- 3daa776 2026-11-23 Prepare Travel OS for a hosted launch with real sign-in and trip coverage.
- fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.
- 8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.
- 2219076 2026-11-29 Catch missed booking emails and let users add unfiled bookings to the itinerary in one tap.
- a4d9000 2026-11-29 Record who changed what: audit log for bookings and trip members, with a per-trip activity feed.
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.

## Related
[Gmail inbox sync](gmail-inbox-sync.md), [Email forwarding](email-forwarding.md), [Pending bookings](pending-bookings.md), [Booking reviews](booking-reviews.md), [Itinerary and stay gaps](itinerary-and-stay-gaps.md), [Journeys and stays](journeys-and-stays.md), [Activity feed](activity-feed.md), [Time zones](time-zones.md), [Wallet and documents](wallet-and-documents.md)

## 2026-12-22: New booking locked to a trip

Opened with `?space=<trip>` to add an item, New booking is locked to that trip and the trip picker is hidden. Editing an existing booking still shows the picker (`apps/mobile/app/new-booking.tsx`, `lib/spaceLock.ts`).

*Last reviewed: 2026-12-22 (commit pending) · trip lock from `?space=`. Previously 2026-12-16 against the itinerary-direct change.*

> **2026-12-16, itinerary-direct change:** the itinerary no longer depends on decisions. Picks (AI or Discover "Push to itinerary") are plain itinerary items carrying their provider listing and open that page to book; any member can remove them; "Make a decision" is the separate path and notifies the group ("<name> has pushed a thing to be decided"). Only stays, flights and activities are bookable; restaurants are never. One-city trips need no city to decide.
