# Trip Members and Roles
> Share a trip with friends and family and decide, person by person, who can look, who can suggest and who can change things.

## What it does (for users)
- A trip can have several people. The People screen lists everyone with their role and username.
- Roles: **owner** (the creator, full control), **editor** (can change the trip), **contributor** (can add suggestions and vote, cannot change confirmed items), **viewer** (read only).
- The owner changes anyone's role or removes them. Anyone but the owner can leave the trip.
- Each booking says which members it is for (Everyone by default). Only people on the trip can be on a booking, and the trip warns when a member has no stay or ride where the others do (see [Itinerary and stay gaps](itinerary-and-stay-gaps.md)). Anyone who can edit the trip can add bookings for all or some of the group.
- When someone leaves or is removed, their own bookings stay on the trip for the others, and the leaver keeps a private copy of what they added.

## How it works
- **Ranking:** owner (3), editor (2), contributor (1), viewer (0). Reads need viewer. Writes need editor unless a route sets a different role (for example decisions need contributor). The creator (`TravelSpace.user_id`) is always owner, even with no member row.
- **Access:** a non-member gets 404 (the trip is not revealed); a member with too low a role gets 403 "Your role on this trip does not allow that."
- **Assignable roles:** editor, contributor, viewer. Setting "owner" gives 422 "Choose editor, contributor or viewer." Targeting the owner gives 400.
- **Joining:** people join as viewer through an invite; the owner then raises the role on the People screen.
- **Removing and leaving:** both copy the person's own bookings into private bookings (`keep_personal_copies`, no trip, no dedup key). The originals stay on the trip and are reassigned to the trip owner. Their decision votes are dropped (`drop_votes`). The owner cannot leave: 400 "The owner cannot leave the trip. Delete or archive it instead." The person's [share links](share-cards.md) for the trip are also revoked and their images deleted.
- **Audit:** role changes, removals and leaving are recorded in the activity feed.
- **Record ownership** (`api/ownership.py`): a record on a trip follows the trip's rules; a record with no trip is private to its creator.
- **Known gaps:** there is no way to transfer ownership.

## Screens and components
- Leaving also asks whether to take the photos you shared; "Leave this trip" is on the trip page and on People for non-owners. For non-owners the trip's ••• menu also shows "Leave trip" in place of the owner-only Merge, Archive and Restore; on an archived trip they see "Only the trip owner can restore it." instead of the Restore button.
- `apps/mobile/app/people/[id].tsx`: member list with role chip and role choices, remove with confirm, "Leave this trip", invite creation ("Create their link and share", "Make an open link instead") and the list of active invites with revoke.

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/travel-spaces/{id}/members` | List members (user_id, display_name, username, email, role, is_you), sorted owner, editor, contributor, viewer then name | Viewer and above |
| PATCH | `/travel-spaces/{id}/members/{member_id}` | Change a role (`{role}`) | Owner |
| PUT | `/travel-spaces/{id}/members/{member_id}/window` | Set arrives_on/leaves_on for a member who is on only part of the trip | The member or the owner |
| DELETE | `/travel-spaces/{id}/members/{member_id}` | Remove a member (204) | Owner |
| POST | `/travel-spaces/{id}/leave` | Leave the trip | Any member except the owner |

## Data
- `TripMember` (table `trip_members`): id, travel_space_id, user_id, role (default viewer), invited_by_id, joined_at; unique per (space, user).
- Migration `d2a6c8e1f547` adds the table and backfills an owner row for every existing trip.
- Audit rows go to `AuditLog` (see Activity feed).

## Settings
n/a. Role rules are in `apps/api/app/api/permissions.py`.

## Tests
- `apps/api/tests/test_booking_people.py`: a non-member cannot be put on a booking; people gaps name only members.
- `apps/api/tests/test_trip_members.py`: single-member trips unchanged; non-members get 404 everywhere; viewers read but cannot write; contributors are read-only on confirmed items; editors cannot do owner actions; the owner manages members; joined trips appear in the list; leaving keeps personal copies and originals; removing a member revokes access and keeps copies; the migration backfills owner rows.

## History
- 88e07aa 2026-12-07 Bookings name the members they are for; gaps for members left out.
- 8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.
- a4d9000 2026-11-29 Record who changed what: audit log for bookings and trip members, with a per-trip activity feed.
- 598ab65 2026-11-29 Add trip invites and shared decisions.
- 95d589e 2026-11-29 Add mobile screens for people, invite sharing and joining, shared decisions with voting, and the activity feed, with hub tiles and notification routes.
- 62c3d66 2026-11-29 Add group vs solo trips and a Splitwise-style Trip expenses screen.
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.
- d6f6ada 2026-12-02 Make invite links personal and single-use, and have everyone join as a viewer until the owner sets their role.
- 662e5b6 2026-12-02 Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile.

## Related
- [Invites](invites.md)
- [Travel Spaces](travel-spaces.md)
- [Decisions and voting](decisions-and-voting.md)
- [Activity feed](activity-feed.md)
- [Usernames](usernames.md)
- [Bookings](bookings.md)

*Last reviewed: 2026-12-22, 5b54c2f · removing or leaving revokes that person's share links. Previously 2026-12-08 against commit 7559059 (plus uncommitted changes).*
