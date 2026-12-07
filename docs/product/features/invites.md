# Invites
> Send a personal, one-use link to bring someone onto your trip, or an open link for a whole group.

## What it does (for users)
- The owner creates an invite link from the People screen. A personal link is made for one named person and works once. An open link can be used by anyone who has it.
- The share text is ready to send: it carries the link, says "This link is just for you." for personal links, and gives a fallback ("tap Join with a code, and enter: <code>").
- The person opens the link, sees the trip name and who invited them, and taps "Join trip". They join as a viewer; the owner sets their role afterwards.
- Links expire after 14 days by default. The owner can withdraw any link early.
- Inviting someone marks the trip as a group trip, which turns on the shared-expense, people, decisions and activity tiles.

## How it works
- **Creating** (owner only): body `invitee_name` (max 80), `open` (bool), `days` (1 to 60, default 14). A personal link needs a name (422 "Say who this link is for."). The token is `secrets.token_urlsafe(24)`. The role is always viewer. Personal links are single use; open links are not. The trip is set to `is_group = true`. The creation is audited.
- **Listing** (owner): shows links that are not withdrawn, not expired and, for single-use links, not yet used.
- **Withdrawing** (owner): sets `revoked_at`; audited.
- **Preview** (`GET /invites/{token}`, any signed-in user): returns trip title, who invited, the invitee name, the role and whether you are already a member.
- **Accepting:** if you already belong to the trip nothing changes and your current role is returned. Otherwise a viewer member is added with `invited_by_id`, the trip becomes a group, a single-use link is marked used (`used_at`, `used_by_id`), the join is audited, and the owner (only) is notified: "choose what they can do on the People screen."
- **Errors:** 404 if the code does not exist; 410 if expired or withdrawn; 410 if a single-use link was already used by someone else (the same person can reopen their own).
- **Links on the phone:** `lib/invite.ts` builds the link with `Linking.createURL('invite/<code>', { scheme: 'vyago' })`. That gives `exp://` in Expo Go and `vyago://` in a built app. The share text says "join my trip on Vyago". `travelos://` links from older builds still open.
- **Known gaps:**
  - `InviteOut.role` always says viewer.
  - The 14 day default is a constant (`INVITE_DAYS`) in `routes/slots.py`, not a setting.

## Screens and components
- `apps/mobile/app/people/[id].tsx`: create, share and withdraw links.
- `apps/mobile/app/invite/[token].tsx`: preview card, "You join as a viewer; the owner can let you edit or vote once you're in.", "Join trip" or "Open trip", "Not now", and messages for 404 ("We could not find that invite.") and 410.
- `apps/mobile/app/join.tsx`: paste a link or code (the last path segment is used) and continue to the preview.
- `apps/mobile/lib/invite.ts`: `inviteMessage(code, name)`.
- Travel Spaces tab: plus button, then "Join a Trip with an Invite Link". The join page (`/join`) is headed "Join a Trip": "Paste the invite link someone shared with you."

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | `/travel-spaces/{id}/invites` | Create a link (201) | Owner |
| GET | `/travel-spaces/{id}/invites` | List usable links | Owner |
| DELETE | `/travel-spaces/{id}/invites/{invite_id}` | Withdraw a link | Owner |
| GET | `/invites/{token}` | Preview the trip behind a link | Any signed-in user |
| POST | `/invites/{token}/accept` | Join the trip as viewer | Any signed-in user |

## Data
- `TripInvite` (table `trip_invites`): travel_space_id, token (unique), role, invitee_name (80), single_use (default true), used_at, used_by_id, created_by_id, expires_at, revoked_at, created_at.
- Migrations: `f6c0e4a8b2d5` (invites, decision slots, options, votes), `e2a9c7f4b1d8` (invitee_name, single_use, used_at, used_by_id; the database server default for `single_use` is false, the model default is true).

## Settings
n/a. `app.json` holds the app link schemes `vyago` and `travelos`.

## Tests
- `apps/api/tests/test_slots_votes.py`: `test_invite_accept_revoke_expire`, `test_personal_link_works_once_and_open_link_for_anyone`.
- `apps/api/tests/test_ledger.py`: inviting marks the trip as a group.
- `apps/api/tests/test_trip_members.py`: joined trips and roles.

## History
- 598ab65 2026-11-29 Add trip invites and shared decisions.
- 95d589e 2026-11-29 Add mobile screens for people, invite sharing and joining, shared decisions with voting, and the activity feed, with hub tiles and notification routes.
- 62c3d66 2026-11-29 Add group vs solo trips and a Splitwise-style Trip expenses screen (invite links also work in Expo Go).
- d6f6ada 2026-12-02 Make invite links personal and single-use, and have everyone join as a viewer until the owner sets their role.

## Related
- [Trip members and roles](trip-members-and-roles.md)
- [Travel Spaces](travel-spaces.md)
- [Notifications and push](notifications-and-push.md)
- [Activity feed](activity-feed.md)

*Last reviewed: 2026-12-08 against commit 4433f1c (plus uncommitted changes).*
