# Gmail inbox sync

> Connect one or more Gmail inboxes and your flight, hotel and activity bookings are found and filed for you.

## What it does (for users)
- Connect read-only access to one or several Gmail accounts. Google's account chooser opens each time, so the same button connects the first inbox or adds another.
- Tap sync to scan recent mail for booking confirmations, changes and cancellations. Bookings appear in your list, on a trip if the dates match, otherwise in the unfiled list.
- Inside a trip you can sync for that trip only. The search then looks further back and uses the trip's dates.
- Each inbox can be reconnected if Google access was removed, or disconnected.
- Mail the app cannot use is kept for review rather than dropped silently.
- Passes: import an Apple Wallet `.pkpass` file from the import screen, or paste a boarding-pass barcode. Both are read by code (no model), turned into a booking for review, and deduplicated against mail and each other by provider, confirmation reference, surname and date. Known airline codes give the airline name; the six-character booking reference is now recognised. Outlook, calendar read and a share extension are not built (they need provider credentials or a native build).

## How it works
- Connecting uses Google OAuth with read-only Gmail access. Refresh tokens are stored encrypted (Fernet, key from `TOKEN_ENCRYPTION_KEY`). An inbox has a status: pending, connected, error or disconnected.
- A sync lists message ids from Gmail (50 per page, up to `GMAIL_SYNC_LIMIT`), then fetches each message in full. Default search is the last 120 days plus subject keywords and known sender domains. Later syncs search only from the last sync date minus one day.
- A trip sync (`travel_space_id`) uses a wider search: 730 days, 26 named booking sites (booking.com, agoda, airbnb, expedia and similar), booking words in English and German, and the trip's dates in several formats. The trip must have dates, otherwise the API answers 409.
- Gmail errors: three attempts per call; a rate limit gives 429 "Gmail is limiting requests. Wait a minute, then tap sync once."; other failures give 502 with token-like text hidden. If Google reports 400 or 401 on refresh the inbox is marked error, which asks the user to reconnect.
- Body text: the longest plain-text part, or text converted from HTML if the plain part is under 80 characters, cut at 20,000 characters.
- Each message goes to the shared ingest pipeline with source gmail and external id `gmail:<id>`:
  1. An existing record is skipped, unless it was ignored or needs review (those are re-read as rules improve). In a trip sync, a record with a booking is refreshed and one without is deleted and re-read.
  2. The mail is classified as ignored, confirmation, modification or cancellation. Ignored mail is recorded as "Not a booking." Marketing is always ignored, even from Booking.com or an airline: subjects such as deals, offers, price alerts, recommendations, review requests, "complete your booking" and newsletters (`is_marketing`). A mail is only a booking when it also shows evidence of a real one: a confirmation number, a labelled reference (booking, reservation, PNR), or the usual total price plus check-in details. Cancellation and change mails from a provider are still detected.
  3. In a trip sync, promotions, mail with no confirmation number, and mail dated outside the trip are skipped.
  4. Mail with no confirmation number, no start date and no mentioned dates is saved as needs review, with a "A message needs a look" notification (not in a trip sync).
  5. Cancellations and changes never edit a booking directly. They create a review, see [Booking reviews](booking-reviews.md).
  6. Confirmations create or update a booking. For flights, trains, buses, ferries and cruises, seat and berth numbers in the email fill the booking's seats when it has none, see [Bookings](bookings.md). Duplicates are found by a hash of provider, confirmation reference, surname and start date, or by confirmation reference alone. Same provider and same start day with a different reference is flagged `possible_duplicate_of` but never merged.
  7. Times are read as local clock times and converted to real instants using the place time zones, see [Time zones](time-zones.md).
  8. The booking is matched to a trip by dates, or left unfiled, see [Pending bookings](pending-bookings.md). The itinerary is then updated.
  9. A notification is created: "Imported a booking", "Updated a booking", "Marked a booking cancelled", or "A booking isn't on your itinerary yet".
- Extraction is rule-based (`services/extraction.py` and `provider_parse.py`, with special parsers for booking.com and agoda and a fixed list of 22 airlines). Details are stored in typed form for flight, stay, activity, ground and rental.
- Telling travel types apart: bus, train and ferry words (bus ticket, boarding point, operator PNR, IRCTC, train no, ferry crossing and similar) win over "e-ticket", which no longer means flight on its own. The flight-number pattern ignores clock times, so "10:30 PM 05" is not read as flight "PM05". Booking references lose a leading "-".
- Dates: labelled journey, departure and arrival dates are preferred over any other date in the mail, and lines about cancellation, refunds, invoices or booking dates are skipped. Short years ("09 Dec'26") and 12-hour clocks ("10:30 PM") are read. When the arrival clock is earlier than the departure clock on the same day, the arrival moves to the next day (overnight buses and trains).
- Invoices: a mail whose subject looks like an invoice or receipt (`is_invoice`) and matches a booking already on file only fills blanks and updates the price. It does not change the booking's type, dates or time zone, so an invoice dated the day you paid can't move the trip. The category is never downgraded to `other` by a later mail.
- Uploaded files (`POST /documents`) use the same pipeline. PDF, text and .eml are read. Other types, such as images, are recorded for review with the message "This image could not be read. Add the booking manually or upload a PDF."
- The nightly job syncs due inboxes automatically, see [Nightly sync and morning summary](nightly-sync-and-morning-summary.md).
- Known gaps:
  - Extraction is keyword and pattern based, so unusual layouts can land in needs review.
  - Mobile screens `gmail.tsx` and `lib/gmail.ts` were read only in outline.
  - `docs/GMAIL_SYNC_REVIEW.md` exists but was not used as a source here.

## Screens and components
- `apps/mobile/app/gmail.tsx` (inbox list, Reconnect, Disconnect, "Connect Gmail" or "Add another Gmail account").
- `apps/mobile/lib/gmail.ts` (status, connect through an in-app browser, account name helper).
- Connections section in `apps/mobile/app/(tabs)/profile.tsx`; `apps/mobile/components/TripSuggestions.tsx` also triggers a sync.

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /integrations/gmail | Status and list of connected inboxes | Signed-in user |
| POST | /integrations/gmail/connect | Start Google consent, returns a URL | Signed-in user |
| GET | /integrations/gmail/callback | Google redirect target (returns a small HTML page) | Google redirect |
| DELETE | /integrations/gmail | Disconnect all inboxes | Signed-in user |
| DELETE | /integrations/gmail/{account_id} | Disconnect one inbox | Signed-in user, own inbox |
| POST | /integrations/gmail/sync | Sync; query `travel_space_id`, `account_id` | Signed-in user |
| POST | /emails/import | Import pasted email text | Signed-in user |
| POST | /documents | Import a PDF, text or .eml file | Signed-in user |

Under `/api/v1`, in `apps/api/app/api/v1/routes/inbox.py`.

## Data
`integrations` (one row per inbox: status, encrypted token, email, last_synced_at), `emails` (every message seen, with classification and booking id), `bookings`, `booking_reviews`. Migration `a3e91c0d5b27_several_gmail_accounts`.

## Settings
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `TOKEN_ENCRYPTION_KEY`, `GMAIL_SYNC_LIMIT` (default 100).

## Tests
`test_travel_types.py` (MakeMyTrip-style bus ticket and its invoice, train, ferry, flight, seats and berths), `test_marketing_filter.py` (promotions ignored, real confirmations and cancellations kept), `test_gmail_accounts.py`, `test_sync_sanity.py`, `test_e2e_sanity.py`, `test_v1_connections.py` in `apps/api/tests`.

## History
- 817d8e7 2026-12-07 Seat and berth numbers read for trains, buses, ferries and cruises as well as flights, and filled into the booking's seat list.
- 84bbf30 2026-12-07 Bus, train and ferry detection, overnight arrivals, invoices no longer overwrite a ticket's type or dates, references lose a leading "-".
- (uncommitted) 2026-12-04 Boarding-pass barcode and .pkpass ingestion (`services/passes.py`, `POST /documents/barcode`); tests in `test_passes.py`.
- 0e99b1b 2026-11-10 Add Travel OS with Gmail booking import and typed booking details.
- 3daa776 2026-11-23 Prepare Travel OS for a hosted launch with real sign-in and trip coverage.
- 9482baa 2026-11-25 Connect several Gmail inboxes, fix gallery photos in Memories, use the traveller's local date.
- 2219076 2026-11-29 Catch missed booking emails and let users add unfiled bookings to the itinerary in one tap.
- (uncommitted) 2026-12-04 Stop promotional mail (for example Booking.com offers) being imported as bookings.
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.

## Related
[Nightly sync and morning summary](nightly-sync-and-morning-summary.md), [Email forwarding](email-forwarding.md), [Bookings](bookings.md), [Pending bookings](pending-bookings.md), [Booking reviews](booking-reviews.md), [Trip suggestions](trip-suggestions.md), [Notifications and push](notifications-and-push.md), [Time zones](time-zones.md)

*Last reviewed: 2026-12-07 against commit 817d8e7.*
