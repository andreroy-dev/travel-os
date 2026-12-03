# Activity Feed
> A per-trip log of who changed what, so a group always knows what happened while they were away.

## What it does (for users)
- Each group trip has an Activity screen listing recent changes, newest first: bookings added or edited, members joining, leaving or changing role, invites, decisions and shared expenses.
- Each entry shows a short sentence, who did it and when.
- Shared expenses you are not part of are dimmed with "You're not part of this expense."
- Empty state: "Nothing yet. Changes to bookings and members show up here."

## How it works
- Changes are written with `record_audit` (`services/audit.py`) in the same database transaction as the change itself, so a failed change leaves no entry. Summaries are cut to 300 characters.
- `GET .../activity?limit=50`: limit is clamped to 1 to 200. Order is newest first (created time, then id).
- Each entry has actor id and name, entity type, action, summary, time and `involved`. `involved` is only set for a newly created expense (true when you paid or are in the split); it is null for everything else.
- Entries are kept even after the thing they describe is deleted: the log stores entity ids without a foreign key.
- Viewer role is enough to read.
- **Known gaps:**
  - No paging beyond `limit`.
  - Trip merge is not recorded.
  - The tile is shown on group trips only.

## Screens and components
- `apps/mobile/app/activity/[id].tsx`: cards with summary, "<actor> · <day>", dimmed when `involved` is false.
- Hub tile "Activity" in `components/SpaceHub.tsx` (group trips only).
- The ledger screen has its own "Activity" tab with a timeline of expenses and payments (see Shared expense ledger).

## API
All paths are prefixed with `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/travel-spaces/{id}/activity?limit=50` | Recent changes on the trip | Viewer and above |

## Data
- `AuditLog` (table `audit_logs`): actor_id, travel_space_id (no foreign key), entity_type, entity_id (no foreign key), action (48), summary (300), changes (JSON), created_at (set in code for ordering).
- Migration `e5b9d3f7a1c4`.

## Settings
n/a.

## Tests
- `apps/api/tests/test_audit_log.py`: every booking write leaves one entry; member changes are recorded; adding and dismissing a pending booking are recorded.
- `apps/api/tests/test_ledger.py`: the feed marks expenses you are not in.

## History
- a4d9000 2026-11-29 Record who changed what: audit log for bookings and trip members, with a per-trip activity feed.
- 95d589e 2026-11-29 Add mobile screens for people, invite sharing and joining, shared decisions with voting, and the activity feed, with hub tiles and notification routes.
- 662e5b6 2026-12-02 Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile.

## Related
- [Trip members and roles](trip-members-and-roles.md)
- [Shared expense ledger](shared-expense-ledger.md)
- [Decisions and voting](decisions-and-voting.md)
- [Invites](invites.md)
- [Bookings](bookings.md)

*Last reviewed: 2026-12-02 against commit 662e5b6.*
