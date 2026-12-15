# Decisions and Voting
> A decision is a question for the group (where to stay, how to get there, what to do, where to eat). Options are added from Discover, the group votes, the owner confirms, anyone attaches the booking and splits the cost.

> **2026-12-08:** in the make-a-decision form, once a city is chosen only the days the group is in that city (per the itinerary's city nights) can be picked; other days are greyed. To change them, edit the nights on the trip's Cities.

*Last reviewed: 2026-12-16 against the itinerary-direct change.*

## What it does (for users)
- **Four types (2026-12-08):** Stays, Flights, Activities, Restaurants. A decision has a type and a title, like "Where do we stay?".
- **Make a decision:** on a trip's Decisions page, **Make a decision** needs the trip dates set first (otherwise it offers **Set trip dates**). It asks for the type and a title, then: for Stays a check-in and check-out in one calendar (first tap start, second tap end, inside the trip dates, with the number of nights shown); for Flights a day from a date modal; for Activities and Restaurants a day plus a required time. Nothing is typed for dates or times. It then offers **Add stays** (or flights, activities, restaurants), which opens Discover.
- **City on every decision (2026-12-08):** a stay, activity or restaurant decision needs a city, chosen from the trip's cities; a flight has a free-text **From** and **To**. A city that is not on the trip is refused ("Add it to the trip first"). A stay cannot cover nights that already have a confirmed stay booking (409). Decisions can only be made once the trip dates are set and every planned city has its nights; otherwise the form offers **Set trip dates** or **Set cities**.
- **Changing a city's nights:** always allowed. If a confirmed booking would sit in the wrong city, the change is refused and says to delete that booking first. If only decisions that are not booked are affected, the app asks "Do you want to change the dates anyway?" and a Yes applies it (`?force=true`).
- **Add to a decision from Discover:** the "Suggest to a trip" button is no longer on result cards. It is inside a listing's detail page. When Discover is searching a trip, the sheet is locked to it (it just shows "Trip: name", no picker); with "Anywhere" it still asks for the trip. A new decision also asks for its city. Then "add to an existing decision or make a new one": the open decisions of that type on the trip are listed as radio choices, plus **Make a new decision** with a title. It no longer asks for a day. A message to the group is optional.
- **Decisions page:** decisions grouped by type, each with a state: **Proposed**, "N of M voted", **Voted** (everyone voted; "Owner to confirm"), **Confirmed** + "Not booked", or **Booked** + "Ref ...". The owner sees a nudge "X is confirmed but not booked". Return-loop cards ("This looks like the booking for X", "Did you book?") appear here.
- **Decision page:** each option has its photo, price, rating, who suggested it, a vote bar and count, **Vote** / **Your vote** ("Voting locked" once decided), **Details** and **View on provider**. A tie says "Tied. Pick one to confirm." (to the owner) or "Waiting for the owner" (to others). The owner selects an option and taps **Confirm choice**, or **Reopen voting**. **Suggest another option** goes to Discover.
- **Time (2026-12-08):** an activity or restaurant decision carries a time. Once confirmed, the item goes on that day of the itinerary at that time.
- **Booking attaches to the same decision:** once confirmed, anyone on the trip (not only the owner) can attach a booking from the trip's bookings; the decision then shows **Booked**, the provider, the reference and who booked it. A booking that looks like the confirmed option is also offered by the return loop.
- **Split the expense:** when attaching a booking, a switch (on by default) splits the cost with the group. This does not go through the owner. The booked decision shows "Expense added", the total, who paid and each share.
- **Booked is locked** on the itinerary and cannot be removed. Booked decisions show "Not booked" on the itinerary until then.
- **Cleanup:** the old per-tile cards, "Let's do it" / "Not going" buttons, day picker were removed from the screens. (The endpoints remain for older apps.)
- **Decision page buttons:** the progress chips and the "All decisions for this trip" link are gone (Back returns to the list). The title row has a pencil (edit) and a trash icon (remove). Edit reopens the make-a-decision form for that decision, with its type locked, and saves with `PATCH /slots/{id}`. "Suggest another option" stays.
- **Clear all decisions:** an owner-only button on the Decisions page (shown when there are decisions) removes every decision on the trip, booked ones included, after a confirmation. A booked decision is no longer a decision, so only its card goes: its itinerary item, booking and expense stay.
- Following a tile's link is remembered; see [Booking return loop](booking-return-loop.md). The owner is reminded about decisions made but not booked, and ties.
- **Live prices (2026-12-05):** options from live listings keep their price current ("was X", "checked N min ago", "No longer available"); a price change or sell-out notifies the trip.
- **AI companion draft:** see [AI companion](ai-companion.md).

## How it works
- **Create** (`POST /travel-spaces/{id}/slots`): `title`, `kind` (stay, transport, activity, restaurant), optional `day`, `end_day`, `time` ("HH:MM"). **Edit** with `PATCH /slots/{id}`.
- **Suggest** (`POST /travel-spaces/{id}/suggest`): with `slot_id` the tile is added as an option to that decision (same trip; 404 otherwise); without it a new decision is made. `day` is optional.
- **Status:** open, decided, booked, declined. Confirming (`/close`, owner; a tie or no votes needs `option_id`) sets decided and places one itinerary item on the day with the decision's time (`services/tiles.place_on_itinerary`, shown as typed).
- **Link a booking** (`POST /slots/{id}/confirm-booking`, any non-viewer member): `booking_id`, `option_id`, `split` (default false from the API; the app defaults it on), `split_with` (member ids; everyone when empty). Marks the slot booked, locks the item, and when split creates a shared expense paid by the booker. `/book` links without an expense. `GET /slots/{id}/bookable` lists bookings, including unfiled ones, that can be linked.
- **SlotOut** carries `end_day`, `time`, `booking` (`id, provider, confirmation_reference, booked_by_id, booked_by`) and `expense` (`id, amount, currency, paid_by, splits[]`).
- **Return loop** (`GET /return-loop`): matches a confirmation to a confirmed option; the card has the split switch.
- **Compare score** (`services/compare.py`): 0.35 price, 0.30 rating / 10, 0.20 free cancellation, 0.05 breakfast, 0.10 vote share.
- **Who votes:** owner and every non-viewer. Deciding is the owner's call.
- **Notifications:** new suggestion, decided, reopened, booked, vote changed to the others; `price_changed` / `option_unavailable` to everyone; owner reminders `slot_not_booked`, `slot_tie`.
- **Tests:** `apps/api/tests/test_decisions_flow.py` (9 tests: add to existing vs new, time on itinerary, tie, any member books, split, return loop, locks).
- **Leaving:** a member's votes are dropped. **Deadline reminder** unchanged.

## Screens and components
- `app/decisions/[id].tsx`: the trip's decisions grouped by type, state chips, **Make a decision**, owner nudge, `ReturnLoop`.
- `app/decision/new.tsx`: type chooser, title, day, time; then **Add stays/...** to Discover.
- `app/decision/[id].tsx`: one decision (options, votes, confirm, booking, split, booked and expense cards).
- `components/discover/sheets.tsx` (`SuggestSheet`, `DECISION_KINDS`) and `useSuggest.tsx`: the existing-or-new-decision sheet, opened from a listing detail page and Compare.
- `components/TileDecision.tsx`: shared helpers (`suggestedLine`, `decisionState`, `openTile`, `openProvider`, itinerary `TileState`). `lib/useDecisionRole.ts`: role and token.
- `components/ReturnLoop.tsx`: match card with the split switch.
- Hub tile "Decisions" in `components/SpaceHub.tsx`.

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | `/travel-spaces/{id}/suggest` | Suggest a Discover tile for a day, with a message | Contributor and above |
| GET | `/travel-spaces/{id}/slots` | List decisions with tile, note, suggester, status and itinerary item | Viewer and above |
| DELETE | `/travel-spaces/{id}/slots` | Clear every decision, booked ones too (their itinerary items, bookings and expenses stay) | Owner |
| GET | `/slots/{id}` | One decision | Viewer and above |
| POST | `/slots/{id}/accept` | Go: decided, put on its itinerary day | Editor and above |
| POST | `/slots/{id}/decline` | Not going: taken off the itinerary | Editor and above |
| DELETE | `/slots/{id}` | Remove a decision that is not booked | Owner or suggester |
| POST | `/travel-spaces/{id}/slots` | Make a decision (`title`, `kind`, `day?`, `end_day?`, `time?`) | Contributor and above |
| POST | `/slots/{id}/options` | Add an option (older apps) | Contributor and above |
| POST | `/slots/{id}/vote` | Vote or change your vote | Contributor and above |
| POST | `/slots/{id}/close` | Decide (optional `option_id`) | Owner |
| POST | `/slots/{id}/reopen` | Reopen a decided decision | Owner |
| GET | `/slots/{id}/bookable` | Bookings on the trip that can be linked | Editor and above |
| POST | `/slots/{id}/book` | Link a booking (`booking_id`) | Editor and above |
| POST | `/slot-options/{id}/refresh-price` | Check a live option's price now | Viewer and above |
| POST | `/travel-spaces/{id}/planner/push` | Put the companion's drafted tiles on the itinerary | Owner |

## Data
- `Slot` (table `slots`): travel_space_id, title (160), kind, day, deadline, status (open, decided, booked, declined), decided_option_id, decided_at, booking_id, created_by_id, created_at, **note** (text), **listing** (JSON, the Discover tile), **source** (20: discover or assistant). `SlotOut` adds `suggested_by` and `itinerary_item_id`.
- `ItineraryItem.slot_id`: the tile this itinerary item came from (FK to slots, SET NULL, indexed).
- `SlotOption`: slot_id, title, notes, estimated_cost, currency, provider, url, price_observed_at, suggested_by_id, provider_id, external_id, listing_query, details, price_previous, price_checked_at, availability.
- `SlotVote`: unique per (slot, user), option_id, updated_at.
- Migrations `f6c0e4a8b2d5`, `d2a6f4c8e1b3` (provider fields), `a7c3e9f1b5d2` (live price tracking), `d4a8c1e6f902` (tile decisions).

## Settings
`PRICE_WATCH_MINUTES` (default 60), `PRICE_WATCH_MIN_CHANGE_PCT` (default 1.0), plus the provider keys in [Discover and providers](discover-and-providers.md).

## Tests
- `apps/api/tests/test_tile_decisions.py`: a tile suggested for a day is accepted onto the itinerary, declined off it, and removed; a booked tile is locked, and Clear takes the decision but keeps its itinerary item; the companion drafts an itinerary and "yes" pushes it.
- `apps/api/tests/test_price_watch.py`: price change notifies once, small changes ignored, vanished listing marked unavailable once, booked decisions skipped, refresh endpoint rules, deadline reminder.
- `apps/api/tests/test_slots_votes.py`: vote tally and viewer refused; tie needs the owner; solo owner decides; changed vote after decision asks the owner; leaving drops votes; booked label; suggest-from-provider rules (each tile its own decision).

## History
- 598ab65 2026-11-29 Add trip invites and shared decisions.
- 2026-12-07 Decisions become Discover tiles for a day: accept, decline, remove, clear, itinerary links, booked lock, companion draft.
- 95d589e 2026-11-29 Add mobile screens for people, invite sharing and joining, shared decisions with voting, and the activity feed, with hub tiles and notification routes.

## Related
- [Trip members and roles](trip-members-and-roles.md)
- [Activity feed](activity-feed.md)
- [Notifications and push](notifications-and-push.md)
- [Bookings](bookings.md)
- [Travel Spaces](travel-spaces.md)

*Last reviewed: 2026-12-16 against the itinerary-direct change.*

| POST | `/slots/{id}/confirm-booking` | Attach a booking; `split`, `split_with` create the shared expense | Any non-viewer member |
| PATCH | `/slots/{id}` | Edit title, day, end day, time | Owner or creator |

> **2026-12-16, itinerary-direct change:** the itinerary no longer depends on decisions. Picks (AI or Discover "Push to itinerary") are plain itinerary items carrying their provider listing and open that page to book; any member can remove them; "Make a decision" is the separate path and notifies the group ("<name> has pushed a thing to be decided"). Only stays, flights and activities are bookable; restaurants are never. One-city trips need no city to decide.
