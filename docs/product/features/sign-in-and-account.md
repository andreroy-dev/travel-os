# Sign-in and account

> Sign in with an email code, Apple or Google, then export or delete your data whenever you like.

## What it does (for users)
- Sign in with a one-time code sent to your email, with Apple, or with Google.
- Signing in with Apple works even when Apple shares no email address. You get your own account and the normal onboarding; Profile leaves the email line out.
- If a sign-in can't be used because its email belongs to another account, you return to the sign-in screen with the reason.
- Your name, username and email live on one account screen in Profile.
- You can download everything the app holds about you, or delete your account and all its data.
- Notifications can be switched on or off from Profile.

## How it works
- Sign-in happens in the mobile app through Supabase Auth (email code, Apple, Google OAuth). The app sends the resulting session token to the API as a Bearer token.
- The API accepts Supabase-issued tokens and its own HS256 tokens. On the first request with a valid Supabase token it creates the user row. A race between two first requests is handled so it does not crash (commit 4694dea).
- The app refreshes the sign-in token so it does not go stale (commit 4694dea).
- `GET /auth/config` tells the app which sign-in methods this server accepts.
- `POST /auth/dev-login` exists for development only. It is not available in production.
- In production the API refuses to start if the database is SQLite or `JWT_SECRET` is still the development default.
- `PATCH /users/me` changes display name, username and other user fields. An empty display name is rejected with 422. Username rules are in [Usernames](usernames.md).
- `GET /users/me/export` returns the account's data as JSON. `DELETE /users/me` deletes the account and returns 204.
- Known gaps:
  - Account deletion does not state in code what happens to a trip shared with other members; read `app/services/account_data.py` before promising anything here.
  - The Google sign-in redirect in Expo Go was fixed in 735bd6a; behaviour in standalone builds was not checked for this page.
  - Google sign-in returns to `vyago://auth-callback` (switched 2026-12-06 once Supabase allowed `vyago://**`; the app still registers `travelos` for old links). Apple sign-in in the renamed build needs `app.vyago` among Supabase's Apple client ids.

## Screens and components
- `apps/mobile/app/sign-in.tsx` (sign-in screen; the Apple and Google buttons carry their own logos) and `apps/mobile/app/auth-callback.tsx` (OAuth return).
- `apps/mobile/app/(tabs)/profile.tsx` (profile and connections) with `apps/mobile/components/AccountEditor.tsx` (name and username).
- `apps/mobile/lib/session` (token handling).

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | /auth/dev-login | Get a development token | Anyone, development only |
| GET | /auth/config | Which sign-in methods are on | Anyone |
| GET | /health | Liveness check | Anyone |
| GET | /users/me | Read own profile | Signed-in user |
| PATCH | /users/me | Update name, username and similar | Signed-in user |
| GET | /users/me/export | Download own data as JSON | Signed-in user |
| DELETE | /users/me | Delete the account (204) | Signed-in user |
| POST | /push-tokens | Save a phone push token (204) | Signed-in user |

All paths are under `/api/v1`. Defined in `apps/api/app/api/v1/routes/account.py`.

## Data
- `users` (display name, email, username, forwarding token), `push_tokens` (user, token, platform).
- The export and delete logic is in `apps/api/app/services/account_data.py`.

## Settings
`ENVIRONMENT`, `JWT_SECRET`, `JWT_TTL_DAYS`, `SUPABASE_JWT_SECRET`, `SUPABASE_URL`, `DATABASE_URL`.

## Tests
`test_account.py`, `test_production_safety.py`, `test_v1_connections.py` in `apps/api/tests`.

## History
- 2026-12-16 Accept Apple sign-ins that share no email; show the reason when a sign-in is refused.
- e757d8b 2026-12-16 Apple and Google logos on the sign-in buttons in place of the Vyago mark.
- 0e99b1b 2026-11-10 Add Travel OS with Gmail booking import and typed booking details.
- 3daa776 2026-11-23 Prepare Travel OS for a hosted launch with real sign-in and trip coverage.
- fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.
- 8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.
- 735bd6a 2026-11-28 Fix Google sign-in in Expo Go, keep the keyboard off the sign-in fields, add EAS updates.
- 4694dea 2026-11-28 Keep the sign-in token fresh and stop a crash when first requests race to create the user.
- 662e5b6 2026-12-02 Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile.

## Related
[Onboarding and travel profile](onboarding-and-travel-profile.md), [Usernames](usernames.md), [Notifications and push](notifications-and-push.md), [Invites](invites.md)

*Last reviewed: 2026-12-16 against commit 94bcbaa (plus uncommitted changes).*
