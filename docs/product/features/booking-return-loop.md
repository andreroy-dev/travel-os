# Booking return loop
> Book at a provider, and the confirmation finds its way back to the decision that prompted it.

## What it does (for users)
- Opening an option's link ("Open" on a decision) is remembered. When you come back, a card asks "Did you book [option]?" with **Yes, I booked** (shows how to get the confirmation in: forward it or wait for Gmail sync) and **Not yet** (stops asking until you open the link again). It is asked again when the app returns to the front, for 14 days.
- When a confirmation arrives by Gmail, forwarding, upload or manual entry and it looks like an option in a decision that is not yet booked, the card changes to "This looks like the booking for [option]" with the reasons it matched and one button: **Yes, this is it**. Home also gets a notification when an imported confirmation matches.
- One tap marks the decision Booked and linked to that booking, files the booking into the trip if it had no trip, and, when the booking has a price, adds it to the trip's shared expenses (paid by you, split evenly between the trip's members). The trip is told it is booked.
- Nothing is linked without the tap.

## How it works
- `POST /slots/{slot}/options/{option}/open` records who opened the link and when (clearing an earlier "not yet") and returns the link.
- Matching (`services/return_loop.py`): a booking is a candidate when it is the traveller's, not cancelled, not already linked to a decision, in the same trip or in none, and of a category that fits the decision kind (stay is accommodation; transport is flight, train, bus, transfer, car rental or cruise). It scores 3 for the same provider (by name or sender domain), 2 for the same day as the decision, 1 for within the trip dates, 2 for words in common between the option title and the booking place or provider. It is offered only with the same provider, or with both a shared place and a date. A decided decision is matched against its chosen option only. One offer per decision and each booking is offered once.
- `GET /return-loop` returns `matches` and `prompts`. A prompt is not shown for an option that already has a match waiting.
- `POST /slots/{slot}/confirm-booking {booking_id, option_id?}` needs editor or owner. For an open (not yet closed) decision it chooses the option as well, skipping the vote because the booking already happened. 409 if already booked or the booking is for another trip; 404 for someone else's booking.
- Ingest calls the matcher for each newly created confirmation and sends a `return_loop_match` notification.
- The same confirmation arriving by Gmail, forward and upload is one booking (the existing dedup key), so it yields one match.
- Known gaps: a booking with a price only creates an expense when the booking is in a trip; the expense is in the booking's own currency with rate 1, as the ledger does for manual entries; the "Did you book?" prompt only exists for links opened from a decision, not from Discover cards; no push notification for "Did you book?".

## Screens and components
`apps/mobile/components/ReturnLoop.tsx`, shown on Home and at the top of a trip's Decisions screen (`app/decisions/[id].tsx`, which also records the link click).

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | /slots/{slot_id}/options/{option_id}/open | Record the click, return the link | Any trip member |
| POST | /slots/{slot_id}/options/{option_id}/not-booked | Stop asking about this option | Any trip member |
| GET | /return-loop | Matches and "Did you book?" prompts | Signed-in user |
| POST | /slots/{slot_id}/confirm-booking | Link the booking, mark Booked, add the expense | Editor or owner |

Routes in `apps/api/app/api/v1/routes/return_loop.py`.

## Data
`slot_options.opened_by_id`, `opened_at`, `prompt_dismissed_at` (migration e4b8c2d6a9f1). Uses existing `slots.booking_id` and `expenses.booking_id`.

## Settings
None.

## Tests
`tests/test_return_loop.py`.

## History
- (this commit) 2026-12-04 First version (PRD v4 A6).

## Related
[Decisions and voting](decisions-and-voting.md), [Discover and providers](discover-and-providers.md), [Gmail inbox sync](gmail-inbox-sync.md), [Shared expense ledger](shared-expense-ledger.md)

*Last reviewed: 2026-12-04 against this commit.*
