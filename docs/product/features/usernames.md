# Usernames

> Pick a short handle so friends can find and add you.

> **2026-12-08:** the profile shows a 'Change username' button that opens the username page. The availability check reads 'Congratulations, @name is available'; Cancel and Save appear only on that page, and Save returns to the profile.

## What it does (for users)
- You can set a username in Profile. The field checks as you type and offers a free suggestion based on your name.
- Rules: 3 to 30 characters; letters, numbers, dots and underscores; it must start with a letter; no doubled dots and no dot at the end.
- Some words are reserved (for example admin, support, staff).
- Usernames are stored in lower case, and a leading `@` is ignored.
- A username can be changed but not removed: clearing the field on a set username is refused with 422 "Pick a username." (2026-12-17).
- **Finish your account (2026-12-17):** a new user with no username is asked for one at the start, before onboarding. The screen is titled "Pick your username" when only the username is missing. It is required and unique, suggested from the name, and checked live: a spinner, then a green tick "@x is available", or a red reason if taken. See [Sign-in and account](sign-in-and-account.md).

## How it works
- `GET /users/username-check?name=...` returns `{username, available, reason}`. With no name it returns a suggestion built from the display name or the email prefix, trying numbered variants until one is free.
- `PATCH /users/me` with `username` normalises it, checks the rules (422 with the reason), then checks it is not taken by someone else (409 "That username is taken."). Your own current name does not count as taken. An empty value is refused once a username is set (422 "Pick a username.").
- The live check on the gate screen, in Profile's editor and on the Username screen shares `apps/mobile/lib/useUsernameCheck.ts`.
- Known gaps:
  - Where else usernames are used (search, invites, member lists) was not traced for this page; see [Invites](invites.md) and [Trip members and roles](trip-members-and-roles.md).

## Screens and components
`apps/mobile/components/AccountDetails.tsx` (the sign-in gate), `apps/mobile/components/AccountEditor.tsx` in Profile, `apps/mobile/components/UsernameStatus.tsx` (the live status line), `apps/mobile/lib/useUsernameCheck.ts`.

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /users/username-check | Live availability check or suggestion | Signed-in user |
| PATCH | /users/me | Set or clear the username | Signed-in user |

Under `/api/v1`, in `apps/api/app/api/v1/routes/account.py`. Rules live in `apps/api/app/services/usernames.py`.

## Data
`users.username` (nullable, stored lower-case).

## Settings
n/a

## Tests
`apps/api/tests/test_usernames.py`.

## History
- 2026-12-17 (uncommitted) Username is required in the sign-in gate; a set username cannot be cleared.
- 662e5b6 2026-12-02 Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile.

## Related
[Sign-in and account](sign-in-and-account.md), [Invites](invites.md), [Trip members and roles](trip-members-and-roles.md)

*Last reviewed: 2026-12-17 against commit e9e7326 (plus uncommitted changes).*

## Who can find you (J2)
- `users.username_visibility`: everyone (default), invited (only people who share a trip with you) or nobody. Set from the **Username** screen (Profile) with `PATCH /users/me {username_visibility}`.
- `GET /users/find?username=` returns 404 for nobody, for invited when you share no trip, for yourself and for unknown names. Invite links already sent keep working.
- Screen: `app/username.tsx` (reuses the live availability check). Tests: `test_settings_notifications.py`.

Last reviewed: 2026-12-17 against commit e9e7326 (plus uncommitted changes).
