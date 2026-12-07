# Decisions and Voting
> Tiles pushed from Discover for a day of the trip. The group says go or not; yes puts the tile on the itinerary.

## What it does (for users)
- **Decisions are Discover tiles (2026-12-07).** There is no "New decision" form any more. A decision is always a tile pushed from Discover: a stay, flight, activity, restaurant, food, gym or coworking space. Tapping **Suggest** on a tile opens a sheet where the suggester picks the trip, picks a **day** of the trip and writes an optional **message** to the group, then sends it.
- The suggestion lands in the trip's **Decisions** tab as a tile card: the photo, name, price and rating as on Discover, the day, "<name> suggested we do this on <day>" and the message.
- On the itinerary, that day shows a small link: "<name> suggested we do this on this day". Tapping it opens the decision page (`/decision/[id]`) with the full tile.
- **Go or not:** editors and the owner tap **Let's do it** (the tile becomes decided and goes onto that itinerary day) or **Not going** (it is marked "Not going" and taken off the itinerary). A tile that is "Not going" can still be accepted later. Contributors can still vote where the trip has a vote.
- **Remove:** the owner, or whoever suggested it, can remove a tile; it also leaves the itinerary. The owner has **Clear all decisions**, which removes every tile that is not booked.
- **Booked is locked.** A tile linked to a booking shows **Booked** on the itinerary and cannot be declined, removed, cleared or taken off the plan. Every other tile on the plan shows **Not booked yet**.
- **Swapping:** take a tile off the itinerary (or tap Not going), then suggest another tile from Discover for that day. Taking an accepted tile off the plan reopens its decision.
- **AI companion draft:** the trip owner can ask the companion to "Draft a whole itinerary for me". It drafts one made of Discover tiles (see [AI companion](ai-companion.md)); "yes, go ahead" puts them on the itinerary as decided tiles from Vyago, none booked.
- Following a tile's link is remembered; see [Booking return loop](booking-return-loop.md) for "Did you book?" and one-tap matching of the confirmation.
- The owner gets reminders for decisions made but not booked, and for ties that need a call.
- **Live prices (2026-12-05).** A tile from a live provider listing keeps its price current: "was X" when it moved, "checked N min ago", or "No longer available". Anyone on the trip can tap **Refresh price**. A price change or sell-out notifies everyone on the trip.
- Older decisions made with the manual form still show and can be voted on, compared and booked as before.

## How it works
- **Suggest** (`POST /travel-spaces/{id}/suggest`): every tile gets its own decision (older apps sent `slot_id` / `decision_title`; these are ignored for grouping). The slot stores `day`, `note` (the message, max 500), `listing` (the cleaned Discover tile, `services/tiles.py`) and `source` (`discover` or `assistant`). Everyone else on the trip is notified.
- **Status:** open ("Suggested"), decided ("Decided, not booked"), booked ("Booked"), declined ("Not going"). Status is a plain string column, so `declined` needed no migration.
- **Accept** (`POST /slots/{id}/accept`, editor and up): 409 if booked or if there is nothing to accept. Sets decided, picks the tile's option and places one itinerary item on the slot's day (`itinerary_items.slot_id`), with an end day for stays. Accepting again is a no-op. Everyone else is told "<title> is on the itinerary for <trip>. Not booked yet."
- **Decline** (`POST /slots/{id}/decline`, editor and up): 409 if booked. Sets declined and removes the tile's itinerary item.
- **Remove** (`DELETE /slots/{id}`): the owner or the suggester (else 403); 409 if booked. Removes the itinerary item, options and votes.
- **Clear** (`DELETE /travel-spaces/{id}/slots`, owner): removes every slot that is not booked and returns `{removed}`.
- **Itinerary delete** (`DELETE /itinerary/{id}`): an item tied to a booked tile gives 409 "This is booked, so it's locked on the plan."; one tied to a decided tile reopens the decision.
- **Booking:** linking a booking (`/book` or `/confirm-booking`) marks the slot booked and locks its itinerary item; if the booking already has its own item on the trip, the tile's item is dropped so the day does not show it twice.
- **Compare score** (`services/compare.py`): 0.35 price, 0.30 rating ÷ 10, 0.20 free cancellation, 0.05 breakfast, 0.10 vote share.
- **Who votes:** the owner and every non-viewer member. **Deciding** by vote (`services/slots.py`) is unchanged for older decisions: a tie or no votes needs the owner's pick.
- **Notifications:** new suggestion (`slot_new`), accepted, decided, reopened, booked and vote changed go to the other members; `price_changed` and `option_unavailable` go to everyone. Owner reminders `slot_not_booked` and `slot_tie` come from the inbox builder.
- **Leaving:** a member who leaves or is removed has their votes dropped.
- **Price watch** (`services/price_watch.py`): unchanged; see the settings below.
- **Deadline reminder:** for open decisions whose deadline is tomorrow, each voter who has not voted gets one `deadline` notification.

## Screens and components
- `apps/mobile/app/decisions/[id].tsx`: the trip's Decisions tab. Open tiles first, then decided, booked and "Not going". Empty state "Nothing suggested yet" with **Go to Discover**. Owner link **Clear all decisions** (confirm: "Remove every suggestion that is not booked? Booked ones stay.").
- `apps/mobile/app/decision/[id].tsx`: one decision, opened from the itinerary link or a card. Full tile with **Let's do it**, **Not going**, **Remove**, booking links and the status. "This suggestion was removed" when it is gone. Link "All decisions for this trip".
- `apps/mobile/components/TileDecision.tsx`: `TileCard` (compact and full) and the `useTileDecisions` hook (role, busy state and the actions for a slot).
- `apps/mobile/components/discover/sheets.tsx` and `useSuggest.tsx`: the Suggest sheet with the trip, day and message.
- `apps/mobile/app/spaces/[id].tsx`: the itinerary's suggestion links and the Booked / Not booked yet state.
- Hub tile "Decisions" in `components/SpaceHub.tsx`.

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | `/travel-spaces/{id}/suggest` | Suggest a Discover tile for a day, with a message | Contributor and above |
| GET | `/travel-spaces/{id}/slots` | List decisions with tile, note, suggester, status and itinerary item | Viewer and above |
| DELETE | `/travel-spaces/{id}/slots` | Clear every decision that is not booked | Owner |
| GET | `/slots/{id}` | One decision | Viewer and above |
| POST | `/slots/{id}/accept` | Go: decided, put on its itinerary day | Editor and above |
| POST | `/slots/{id}/decline` | Not going: taken off the itinerary | Editor and above |
| DELETE | `/slots/{id}` | Remove a decision that is not booked | Owner or suggester |
| POST | `/travel-spaces/{id}/slots` | Open a manual decision (older apps) | Contributor and above |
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
- `apps/api/tests/test_tile_decisions.py`: a tile suggested for a day is accepted onto the itinerary, declined off it, and removed; a booked tile is locked and survives Clear; the companion drafts an itinerary and "yes" pushes it.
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

*Last reviewed: 2026-12-07 against commit PENDING.*
