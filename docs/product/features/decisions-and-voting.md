# Decisions and Voting
> Open a question for the group ("Which hotel in Lisbon?"), collect options, let everyone vote and have the owner make the final call.

## What it does (for users)
- Anyone who can contribute opens a decision (a stay, transport, activity, restaurant or other) with an optional day and deadline.
- People suggest options with an optional estimated cost, and vote. One vote each, and you can change it.
- The screen shows the vote counts and which option leads. A tie is flagged: "Tied. The owner can break it."
- The owner closes the decision (or picks an option) and everyone is told which one was chosen. It can be reopened. After booking, it can be marked as booked and linked to the booking.
- From Discover, "Suggest to a trip" on a provider card or listing adds it as an option (with provider name, link and, for priced listings, when the price was seen). It joins an open decision of the same kind, or opens one. Options with a link show "Open".
- Following an option's link is remembered; see [Booking return loop](booking-return-loop.md) for "Did you book?" and one-tap matching of the confirmation.
- The owner gets reminders for decisions made but not booked, and for ties that need a call.
- **Compare options:** a "Compare options" button opens `/compare/[id]`. Options can carry free cancellation, breakfast included and a 0-10 rating (noted by the person suggesting; no provider feed). Sort by Best match, Price or Cancellation. Each option shows a 0-100 score and "Vote for this". Provider links keep the affiliate disclosure.

- **Live prices (2026-12-05).** An option suggested from a live provider listing keeps its price current. It shows the price, "was X" when it moved, and "checked N min ago"; an option whose listing has gone shows "No longer available". Anyone on the trip can tap **Refresh price**. A price change or sell-out notifies everyone on the trip (in-app and push). Options added by hand are never re-checked.
- Members who have not voted get a reminder the day before a decision's deadline.
- Each option shows an animated vote bar (share of voters); the leader's bar is coral.

## How it works
- **Compare score** (`services/compare.py`): 0.35 price (cheapest ÷ cost within the most common currency), 0.30 rating ÷ 10, 0.20 free cancellation, 0.05 breakfast, 0.10 vote share. Price sort puts unpriced options last; cancellation sort puts free-cancellation first. No distance data is used.
- **Status:** open (shown as "Suggested"), decided ("Decided, not booked"), booked ("Booked").
- **Who votes:** the owner and every non-viewer member. Viewers can look but their votes are not counted.
- **Leaders:** the options sharing the top vote count (none if nobody voted).
- **Deciding** (owner, `services/slots.py`): 422 if there are no options. If the owner is the only voter, any option can be chosen. Otherwise the candidates are the leaders, or all options if nobody voted. One candidate and no `option_id` (or the same one) is chosen straight away. A tie or no votes without an `option_id` gives 409; an `option_id` that is not a candidate gives 422 "Pick one of the tied options."
- **Reopening:** only from decided (else 409); clears the chosen option.
- **Voting after the decision:** if a non-owner votes for a different option once it is decided, the owner is notified ("Reopen the decision?"). Voting on a booked decision gives 409. A vote for an option not on the slot gives 404.
- **Adding options:** only while open (409 "Reopen it to add options."). Currency is stored upper case.
- **Booking:** the decision must be decided (409) and the booking must be on the same trip (404).
- **Notifications:** new decision (`slot_new`, also when Suggest opens one), new option, decided, reopened (`slot_reopened`), booked (`slot_booked`) and vote changed go to the other members (everyone except the actor); `price_changed` and `option_unavailable` go to everyone. Owner reminders `slot_not_booked` ("Decided but not booked") and `slot_tie` ("A tie needs your call"; open slot with a tie, once the deadline has passed or everyone has voted) come from the inbox builder.
- **Leaving:** a member who leaves or is removed has their votes dropped.
- **Audit:** opened, option added, voted, decided, reopened and booked are in the activity feed.
- **Price watch** (`services/price_watch.py`): an option with `provider_id`, `external_id` and `listing_query` is watched. The scheduled job checks watched options on open and decided (not booked) decisions at most every `PRICE_WATCH_MINUTES` (default 60). It searches the provider again with the saved query and finds the listing by its id. A move of at least `PRICE_WATCH_MIN_CHANGE_PCT` (default 1%) stores the old price in `price_previous`, updates the price and sends `price_changed` to every member. A missing listing sets `availability` to `unavailable` and sends `option_unavailable` once; if it comes back it is marked available again. A provider error leaves the option for the next run. `POST /slot-options/{id}/refresh-price` checks one option now (any member, viewers included): it reuses a check from the last two minutes, gives 409 for hand-added options or booked decisions, 503 if the provider is off and 502 if it cannot be reached.
- **Deadline reminder** (`vote_deadline_reminders`, run by the scheduled job): for open decisions whose deadline is tomorrow, each voter who has not voted gets one `deadline` notification ("Vote closes tomorrow"); it is not repeated.
- **Mark as booked:** once decided, the editor sees the trip's own bookings (likely matches by kind first, cancelled and already-linked ones left out) and taps one, then confirms. `GET /slots/{id}/bookable` feeds `BookingPicker`. If the trip has no bookings the screen says to add or import one.

## Screens and components
- `apps/mobile/app/decisions/[id].tsx`: list of decisions with a status chip; "No decisions yet" empty state; options with counts; "Suggest an option" form (optional estimated cost); owner buttons "Close and decide" or "Choose <option>" (confirm: "Everyone will be told which option was chosen."); "Reopen voting"; "Mark as booked"; "New decision" form with a kind picker.
- Hub tile "Decisions" (group trips only) in `components/SpaceHub.tsx`.

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | `/travel-spaces/{id}/slots` | Open a decision (title, kind, day, deadline) | Contributor and above |
| GET | `/travel-spaces/{id}/slots` | List decisions with options, your vote, voters, tie and chosen option | Viewer and above |
| POST | `/travel-spaces/{id}/suggest` | Suggest a Discover listing as an option | Contributor and above |
| POST | `/slots/{id}/options` | Suggest an option (201) | Contributor and above |
| POST | `/slots/{id}/vote` | Vote or change your vote | Contributor and above |
| POST | `/slots/{id}/close` | Decide (optional `option_id`) | Owner |
| POST | `/slots/{id}/reopen` | Reopen a decided decision | Owner |
| GET | `/slots/{id}/bookable` | Bookings on the trip that can be linked | Editor and above |
| POST | `/slots/{id}/book` | Link a booking (`booking_id`) | Editor and above |
| POST | `/slot-options/{id}/refresh-price` | Check a live option's price now | Viewer and above |

## Data
- `Slot` (table `slots`): travel_space_id, title (160), kind (stay, transport, activity, restaurant, other), day, deadline, status, decided_option_id, decided_at, booking_id, created_by_id, created_at.
- `SlotOption`: slot_id, title, notes, estimated_cost (Numeric 12,2), currency, provider, url, price_observed_at, suggested_by_id, provider_id, external_id, listing_query (JSON), details (JSON), price_previous, price_checked_at, availability. `OptionOut` adds `live_price` and `price_label`.
- `SlotVote`: unique per (slot, user), option_id, updated_at.
- Migrations `f6c0e4a8b2d5`, `d2a6f4c8e1b3` (provider fields), `a7c3e9f1b5d2` (live price tracking).

## Settings
`PRICE_WATCH_MINUTES` (default 60), `PRICE_WATCH_MIN_CHANGE_PCT` (default 1.0), plus the provider keys in [Discover and providers](discover-and-providers.md).

## Tests
- `apps/api/tests/test_price_watch.py`: price change notifies once with the previous price, small changes are ignored, a vanished listing is marked unavailable once, booked decisions are skipped, provider failure leaves the option, refresh endpoint rules, the deadline reminder goes once to non-voters only.
- `apps/api/tests/test_slots_votes.py` (includes suggest-from-provider: reuses the open decision, bad link refused, outsider refused): vote tally and viewer refused; a tie needs the owner's pick and sends a nudge; a solo owner decides without voting; changing a vote after the decision asks the owner; leaving drops votes; a booked label appears after linking a booking.

## History
- 598ab65 2026-11-29 Add trip invites and shared decisions.
- 95d589e 2026-11-29 Add mobile screens for people, invite sharing and joining, shared decisions with voting, and the activity feed, with hub tiles and notification routes.

## Related
- [Trip members and roles](trip-members-and-roles.md)
- [Activity feed](activity-feed.md)
- [Notifications and push](notifications-and-push.md)
- [Bookings](bookings.md)
- [Travel Spaces](travel-spaces.md)

*Last reviewed: 2026-12-05 against commit 2d3348c + uncommitted.*
