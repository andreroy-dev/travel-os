# Sign-in and account

> Sign in with an email code, Apple or Google, then export or delete your data whenever you like.

## What it does (for users)
- Sign in with a one-time code sent to your email, with Apple, or with Google.
- **Three-step sign-in (2026-12-21):** the sign-in screen is now a short flow on the night-map header with a rounded paper panel. Step 1, welcome ("Every trip, one place"): Continue with Apple (iOS only), Continue with Google, Continue with email, and the developer sign-in when allowed. Step 2, "What's your email?": one large email field with a green tick once it looks valid, then "Email me a code". Step 3, the code boxes. Steps slide sideways (a fade with reduced motion); a Back control and the Android hardware back button go one step back. How sign-in works underneath is unchanged.
- **Email code from Vyago (2026-12-21):** the code email now comes from Vyago itself (not from Supabase). You type your email, then a "Check your email" screen shows six boxes. When the sixth digit is in, the code is checked on its own: the Vyago mark appears with three dots circling it, then a green burst and you continue to onboarding, or a red shake on a wrong code (the boxes clear and you try again). Pasting works (2026-12-22): the keyboard's suggested code or the long-press Paste menu fills all six boxes. The **Paste code** button was removed. Only the digits are taken from the pasted text, and the first six are kept. The success animation is larger and plays about 3.3 s (was 1.5 s) before the app takes you to your home or onboarding. A code works for 10 minutes and once. "Send a new code" is available after 45 seconds, and a newer code cancels the older one. You can ask for 6 codes an hour per email address, and a wrong code is refused after 5 tries.
- Signing in with Apple works even when Apple shares no email address. You get your own account and the normal onboarding; Profile leaves the email line out.
- If a sign-in can't be used because its email belongs to another account, you return to the sign-in screen with the reason.
- Your name, username and email live on one account screen in Profile.
- **Finish your account (2026-12-17; one question per step since 2026-12-21):** after sign-in, if your name, username or email is missing, a short flow asks for them before onboarding, one question at a time (name, then email if needed, then username if needed) with step dots, Back, sliding steps, a "Continue" button that reads "Start planning" on the last step, and "Use a different account". It is titled "Pick your username" when only the username is missing, else "Finish your account". First and last name are asked only when unknown (a "Traveller" name counts as unknown). Email is required when sign-in gave none, optional when Apple hides it behind a relay address, and not asked when known. A relay address alone never shows the step. "Use a different account" signs out.
- Apple sends your name only on the first sign-in, so the app keeps it on the phone until the account is saved, and clears it on sign-out.
- Your email is kept as a contact address. The contact address itself is not verified and is not used for sign-in (the sign-in email proves itself with the code). Profile shows the email, or "Email kept private" when there is none.
- You can download everything the app holds about you, or delete your account, its sign-in login and all its data.
- Notifications can be switched on or off from Profile.

## How it works
- Sign-in happens in the mobile app through Supabase Auth (Apple, Google OAuth, and the email code described next). The app sends the resulting session token to the API as a Bearer token.
- **Email code flow (2026-12-21):** `POST /auth/email/start` makes a 6-digit code, stores only an HMAC hash of it (keyed with `JWT_SECRET`) in `email_codes`, and emails it from Vyago through Resend. `POST /auth/email/verify` checks the code in constant time, enforces expiry (`EMAIL_CODE_TTL_MINUTES`, 10), attempts (`EMAIL_CODE_MAX_ATTEMPTS`, 5) and single use, then asks Supabase's admin `generate_link` (magiclink, no email sent) for a one-time `token_hash`. The app swaps it for a normal Supabase session with `supabase.auth.verifyOtp({ token_hash, type: 'email' })`, only after the success animation, because a session makes the sign-in gate replace the screen. Everything after sign-in is unchanged. `start` answers the same whether or not the address has an account, and codes are never logged.
- Limits: 45 s between codes (429 `code_cooldown`), 6 codes per hour per email (429 `code_limit`), wrong, expired, used or locked codes all give 400 `code_invalid` with one message. Routes under `/auth/email/` are also in the tighter per-minute rate limit for costly routes (`core/ratelimit.py`). Codes older than a day can be removed by `email_login.purge`.
- Development fallbacks: with no `RESEND_API_KEY` in development, `start` returns the code as `dev_code` and the app shows it as a hint. With no Supabase config in development, `verify` returns an API `access_token` for that email (creating the user), and the app signs in with it; this needs dev login on. In production without `RESEND_API_KEY`, `start` returns 503; without Supabase config `verify` returns 503. If Resend or Supabase refuse, the API returns 502 with a plain message and logs only the status.
- The API accepts Supabase-issued tokens and its own HS256 tokens. On the first request with a valid Supabase token it creates the user row. A race between two first requests is handled so it does not crash (commit 4694dea).
- The app refreshes the sign-in token so it does not go stale (commit 4694dea). At start-up only a "not signed in" answer (401) signs you out; being offline does not.
- `GET /auth/config` tells the app which sign-in methods this server accepts (`dev_login`, `supabase`, `email_code`).
- `POST /auth/dev-login` exists for development only. It is not available in production.
- In production the API refuses to start if the database is SQLite or `JWT_SECRET` is still the development default.
- `PATCH /users/me` changes display name, username, contact email and other user fields. An empty display name is rejected with 422. A bad contact email is rejected with 422 "That email doesn't look right."; a taken username with 409. Username rules are in [Usernames](usernames.md).
- Servers from before 2026-12-17 leave `contact_email` out of the response. The app then never asks for an email, so it works against an older API.
- `GET /users/me/export` returns the account's data as JSON.
- `DELETE /users/me` deletes the account and returns 204. Order: the database rows are removed but not committed, then the Supabase Auth login is deleted through the admin API, then the commit. Only after that are Gmail access revoked and stored files removed. If Supabase refuses or can't be reached, the API returns 502 and nothing is deleted, so the person can try again. A login already gone (404) counts as done. Without `SUPABASE_SERVICE_KEY` the account is still deleted, the login stays, and the server logs an error.
- An access token can outlive its login for a while. Before creating a new user, the API asks Supabase whether the login still exists; if it is gone the API returns 401 "Sign in again.", so an old token cannot bring back an empty account. If Supabase can't be reached for that check, the request goes through. The same person can sign up again with the same email.
- Known gaps:
  - Email codes are not tried against the real Resend account or Supabase yet (tests use stand-ins); the sending domain needs SPF, DKIM and DMARC first (runbook in Configuration and operations).
  - Account deletion does not state in code what happens to a trip shared with other members; read `app/services/account_data.py` before promising anything here.
  - Sign in with Apple: the Apple token is not revoked on delete. That needs a key from the Apple Developer membership and is required before App Store review.
  - The login deletion has not been tried against the real Supabase project; the tests use a stand-in.
  - The Google sign-in redirect in Expo Go was fixed in 735bd6a; behaviour in standalone builds was not checked for this page.
  - Google sign-in returns to `vyago://auth-callback` (switched 2026-12-06 once Supabase allowed `vyago://**`; the app still registers `travelos` for old links). Apple sign-in in the renamed build needs `app.vyago` among Supabase's Apple client ids.

## Screens and components
- `apps/mobile/app/sign-in.tsx` (three-step sign-in: welcome, email, code, inside `AuthShell`; the email step uses `BigInput`; the Apple and Google buttons carry their own logos, both 22 pt via `Button`'s `iconSize`; "Email me a code" calls `/auth/email/start` and swaps the screen to `EmailCodeStep`) and `apps/mobile/app/auth-callback.tsx` (OAuth return).
- `apps/mobile/components/auth/AuthShell.tsx`: shared step frame (FlightMap world header, paper panel, keyboard avoidance, keyed slide transitions, optional footer). `apps/mobile/components/auth/BigInput.tsx`: large labelled input with icon, focus highlight and animated valid tick.
- `apps/mobile/components/EmailCodeStep.tsx` (2026-12-21: a near-invisible full-width input over the boxes for paste (2026-12-22: the Paste code button and its `expo-clipboard` use were removed; `lib/otpCode.ts` splits a paste into the six digits; the field uses `sms-otp` autocomplete), larger success animation): the code step, in the onboarding "Ask" header style, with an iOS "Open Mail" button (six boxes, checking, success and error animations, resend countdown, "Use a different email" back link).
- `apps/mobile/components/AccountDetails.tsx`: the "Finish your account" gate, shown by `apps/mobile/app/_layout.tsx` before onboarding and the app. Gap rules in `apps/mobile/lib/accountDetails.ts`; Apple name kept in secure storage by `apps/mobile/lib/appleName.ts`; live username check in `apps/mobile/lib/useUsernameCheck.ts` with `components/UsernameStatus.tsx`.
- `apps/mobile/app/(tabs)/profile.tsx` (profile and connections) with `apps/mobile/components/AccountEditor.tsx` (name, username and, when the sign-in email is missing or hidden, an optional contact email).
- `apps/mobile/lib/session` (token handling).

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| POST | /auth/dev-login | Get a development token | Anyone, development only |
| POST | /auth/email/start | Email a 6-digit sign-in code (503 in production without the email provider key; 429 `code_cooldown` or `code_limit`) | Anyone |
| POST | /auth/email/verify | Check the code; returns a one-time `token_hash` for Supabase (400 `code_invalid`) | Anyone |
| GET | /auth/config | Which sign-in methods are on | Anyone |
| GET | /health | Liveness check | Anyone |
| GET | /users/me | Read own profile | Signed-in user |
| PATCH | /users/me | Update name, username, contact email and similar | Signed-in user |
| GET | /users/me/export | Download own data as JSON | Signed-in user |
| DELETE | /users/me | Delete the account and its login (204; 502 if Supabase refuses, nothing deleted) | Signed-in user |
| POST | /push-tokens | Save a phone push token (204) | Signed-in user |

All paths are under `/api/v1`. Defined in `apps/api/app/api/v1/routes/account.py`.

## Data
- `users` (display name, email, contact_email, username, forwarding token), `push_tokens` (user, token, platform). `contact_email` is nullable (migration `b3e7d1f5a9c4`). `email_codes` (email, code hash, attempts, created, expires, used; migration `c4d8e2f6a1b7`) holds the emailed codes, hashed only.
- The code logic is in `apps/api/app/services/email_login.py` and the table in `apps/api/app/models/auth_codes.py`. The export and delete logic is in `apps/api/app/services/account_data.py`. The login calls are in `apps/api/app/services/auth_logins.py`, and the "login already deleted" check is in `apps/api/app/api/deps.py`.

## Settings
`ENVIRONMENT`, `JWT_SECRET`, `JWT_TTL_DAYS`, `SUPABASE_JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` (needed to delete the login on account deletion and to issue the email-code token), `DATABASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_CODE_TTL_MINUTES`, `EMAIL_CODE_MAX_ATTEMPTS`, `EMAIL_CODE_RESEND_SECONDS`, `EMAIL_CODE_PER_HOUR`. Setup steps: [Configuration and operations](../configuration-and-operations.md).

## Tests
`test_email_login.py` (10 tests: right code once, wrong code and attempt lock, expiry, newer code replaces older, stored hashed only, other email, cooldown and hourly limit, bad email and same answer for known and new, provider error does not leak the code, code sent in the email), `test_account.py`, `test_account_login_deletion.py`, `test_production_safety.py`, `test_v1_connections.py`, `test_usernames.py` in `apps/api/tests`. The login tests use a stand-in for Supabase. App: `apps/mobile/lib/accountDetails.test.mjs`. Full API suite: 394 passing (2026-12-21).

## History
- 2026-12-21 (be164ad) Code step: paste fills all boxes, Paste code button, larger and longer success animation.
- 2026-12-21 (0e0aa79) Sign-in redesigned as welcome, email and code steps in a shared `AuthShell`; "Finish your account" asks one question per step; new `BigInput`; "Open Mail" button on iOS. No logic changes.
- 2026-12-21 (uncommitted, on 912adf5) Email codes sent by Vyago through Resend instead of Supabase's own email; new code screen with checking, success and error animations; Apple and Google icons both 22.
- 2026-12-17 (99c1371) Delete the Supabase login with the account (502 and nothing deleted if refused; 404 counts as done); an old token cannot recreate a deleted account.
- 2026-12-17 (f1e46bd) Finish your account: gate for missing name, username or email; optional contact email; Apple name kept until saved.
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

*Last reviewed: 2026-12-22, 5b54c2f · being offline at start-up no longer signs you out. Previously 2026-12-22, 18b3dab · Paste code button removed; a paste fills all six digits (`lib/otpCode.ts`). Previously 2026-12-21 · be164ad (previously 0e0aa79, sign-in and account steps redesign).*
