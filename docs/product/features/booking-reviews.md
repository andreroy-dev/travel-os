# Booking reviews

> When an email says a booking was cancelled or changed, the app asks you before touching anything.

## What it does (for users)
- A cancellation or change email never edits a booking on its own. It creates a review showing what the email says next to what you have.
- For a cancellation you can mark the booking cancelled. For a change you can update it with the new dates, place, price or reference. Or keep it as it is.
- Linked costs can be left alone, removed, or marked "refund pending".
- If the app cannot tell which booking an email is about, you choose the booking, or ignore the email.
- Other trip members see open reviews but only the person whose inbox it was, or the trip owner, can decide. Members are notified of the outcome.

## How it works
- Created by ingest (see [Gmail inbox sync](gmail-inbox-sync.md)) for classification cancellation or modification. Matching: "strong" (same dedup key or confirmation reference), "weak" (one booking with the same provider and a date in range plus the same surname or overlapping place), or none. A cancellation of an already-cancelled booking, or the same email twice, is stored as a duplicate.
- A notification "<name> was cancelled" or "<name> changed" (kind `booking_review`) is created.
- Applying a modification sets starts_at, ends_at, timezone, end_timezone, location, currency, reference and price from the proposal, and moves a confirmed booking to modified. Applying a cancellation sets status cancelled. The itinerary is re-synced, an audit entry written, the review closed as applied, and trip members notified.
- Errors: 404 for a review you cannot see, 403 "Only the person whose email this was, or the trip owner, can decide.", 409 "This has already been decided.", 422 "Choose which booking this email is about first."
- Each review shows changes in local place time, linked expenses, `found_in` ("your inbox" or the member's name) and `can_decide`.
- Known gaps:
  - Only the fields listed above can be proposed from an email; other details in a change email are ignored.

## Screens and components
`apps/mobile/components/BookingReviews.tsx`: "Choose the booking", "Ignore this email", "Mark refund pending", "Remove the cost", "Leave costs as they are", "Mark as cancelled" or "Update the booking", "Keep it as it is".

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /reviews | Open reviews (optional `travel_space_id`) | Signed-in user, own bookings and member trips |
| POST | /reviews/{review_id}/apply | Apply; body `expense` null, "remove" or "refund_pending" | Inbox owner or trip owner |
| POST | /reviews/{review_id}/keep | Close as kept | Inbox owner or trip owner |
| POST | /reviews/{review_id}/match | Pick the booking (`booking_id`) | Inbox owner or trip owner |

Under `/api/v1`, in `apps/api/app/api/v1/routes/reviews.py`.

## Data
`booking_reviews` (kind, match, status, proposed fields). Migration `c5f2a9e7d4b1_booking_reviews`.

## Settings
n/a

## Tests
`apps/api/tests/test_booking_reviews.py`.

## History
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.

## Related
[Gmail inbox sync](gmail-inbox-sync.md), [Bookings](bookings.md), [Shared expense ledger](shared-expense-ledger.md), [Trip members and roles](trip-members-and-roles.md), [Notifications and push](notifications-and-push.md), [Activity feed](activity-feed.md)

*Last reviewed: 2026-12-02 against commit 662e5b6.*
