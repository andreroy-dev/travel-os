# Roadmap to launch

> The exact order of work from today's build to a public launch. Each step covers what to build, which APIs it uses, how to test it, and when it counts as done. When the last box in section 10 is ticked, the app is ready for the stores.

**Last reviewed:** 2026-12-07 against commit 97fd3bb (plus the inbound Email Worker)

Related: [Launch plan](launch-plan.md) (journey, AI test plan, owner's key list), [Email forwarding](features/email-forwarding.md), [Gmail inbox sync](features/gmail-inbox-sync.md), [Onboarding](features/onboarding-and-travel-profile.md).

---

## 1. Decisions this plan is built on

1. **Forwarding is the default way bookings arrive.** In onboarding, every user is guided through Gmail auto-forwarding to their private address. It costs nothing and needs no Google security audit (CASA).
2. **Connect Gmail stays, for up to 100 beta testers.** Direct Gmail sync keeps working for people on an allowlist. They are the same people listed as test users in Google Cloud. Everyone else who taps **Sync Gmail** gets the forwarding result: what has arrived, when the last email came in, and a link to the setup if it is not finished.
3. **After CASA and steady revenue, switch the default.** Set `GMAIL_DIRECT_MODE=everyone`. Onboarding then offers Connect Gmail first, and forwarding becomes the fallback. The import pipeline is the same for both paths, so nothing else changes.
   *Read as:* direct sync becomes the main path after CASA. If you meant the reverse, only step 3.6 changes.
4. **Onboarding asks which booking apps people use.** The answers are stored on the profile and counted in an admin report. They also order Discover and keep the forwarding filter's sender list complete.
5. **Onboarding gets shorter.** The import setup is the core value, so it moves near the start. The detailed travel preferences become an optional "Tune your suggestions" section at the end.

### The 30-second target

| Where the user does it | Realistic time | Why |
|---|---|---|
| Laptop (Gmail on the web) | **About 30–45 s** | Every step is copy, paste and click. The code arrives in the app by push. |
| Phone | **About 60–90 s** | Gmail's phone app has no forwarding settings. The user has to open Gmail in a browser and switch to the desktop site, which adds taps. |

So the setup screen offers both: **"Set up on this phone"** and **"Faster on a computer"**. The computer option shows a QR code and short link (`vyago.app/setup`) that opens the same guided steps on the laptop, already linked to the account. Step 2.1 measures both paths on real devices before anything is built.

---

## 2. Phase 0: groundwork (≈ 2 days)

| # | Step | Details | Done when |
|---|---|---|---|
| 0.1 | Commit the pending work | Commit the launch-provider links (Discover), the onboarding redesign and the planning docs as separate commits. Keep `.claude/launch.json` and the database backup out. | `git status` shows only those two files |
| 0.2 | Choose the name and IDs | Name **Vyago**, domain **vyago.app**. Check the App Store, Play Store and trademark search for the name. Change `app.json`: name, slug, scheme `vyago`, iOS bundle ID and Android package `app.vyago`. The ID cannot change after the first store upload. | `app.json` updated; a dev build opens with the new name. **Done 2026-12-06 (code):** name Vyago, scheme `vyago` (with `travelos` kept so old links and Google sign-in still work), IDs `app.vyago`. The EAS slug `travel-os` is kept because the project id is tied to it. Still open: store and trademark checks and a new dev build. Supabase allows `vyago://**` and Google sign-in returns to `vyago://auth-callback` (2026-12-06). |
| 0.3 | Buy the domain | Cloudflare Registrar, about $14 a year. Turn on DNSSEC. | Domain shows as active in Cloudflare |
| 0.4 | Website | Static site in `apps/web/` with Home, Privacy, Terms, Support, Delete my data and `/setup` (the laptop setup page, step 2.6). Host on Cloudflare (Workers static assets). | `https://vyago.app` and `/privacy` load. **Built 2026-12-06:** all pages plus `/setup` in `apps/web/`, with security headers; home page redesigned the same day with scroll-driven motion (pinned feature story, animated app mock-ups). Deploys as Cloudflare Workers static assets (`wrangler.jsonc`); live once the repository is connected, the domain added and the support and privacy addresses exist (see the website runbook in configuration-and-operations). |
| 0.5 | API domain | Point `api.vyago.app` (CNAME) at the Render service and add it as a custom domain in Render. Update `EXPO_PUBLIC_API_URL` and `GOOGLE_REDIRECT_URI`. | `https://api.vyago.app/api/v1/health` answers. **Done 2026-12-07:** custom domain on Render, CNAME in Cloudflare (DNS only); the app builds (`eas.json`), the website's `/setup` page and its CSP now use `api.vyago.app`. The Google OAuth client lists both redirect URIs; `GOOGLE_REDIRECT_URI` on Render moves to the new host. |
| 0.6 | Inbound mail | Cloudflare Email Routing on `in.vyago.app`: a catch-all rule that sends mail to an **Email Worker**. The Worker base64-encodes the raw message and POSTs it to `/api/v1/emails/inbound` with the `X-Inbound-Secret` header. Set `INBOUND_EMAIL_DOMAIN=in.vyago.app`, `INBOUND_EMAIL_SECRET`, and `INBOUND_AUTHSERV_ID` (the host name Cloudflare writes in `Authentication-Results`; read it off the first real message). **Worker written 2026-12-07** in `workers/inbound-mail` (retries for about a minute while Render wakes); setup steps are in the inbound mail runbook in configuration-and-operations. | A mail sent from your own Gmail to your address appears as a booking or a held sender |
| 0.7 | Keep the API awake | Render's free plan sleeps after 15 minutes, and a cold start can outlast the Worker's request. Either have the Worker retry three times with a back-off, plus a GitHub Actions ping every 10 minutes, or move to Starter ($7 a month). | 10 mails sent after an hour idle all arrive |
| 0.8 | Outbound mail | A Resend account (free: 3,000 mails a month, 100 a day) with `vyago.app` verified (SPF, DKIM, DMARC records in Cloudflare). It sends the setup test mail (step 1.5) and support replies. New settings: `OUTBOUND_EMAIL_API_KEY`, `OUTBOUND_EMAIL_FROM`. | A test mail from `setup@vyago.app` reaches Gmail's inbox, not Spam |

---

## 3. Phase 1: forwarding setup backend (≈ 3 days)

### 1.1 One list of booking senders
- New `apps/api/app/services/booking_senders.py`. It is the only list of booking sender domains, grouped by category: stays, flights (OTAs plus the top ~60 airlines), activities, trains and buses, car rental, cruises, and regional OTAs (MakeMyTrip, Cleartrip, Goibibo, Yatra, ixigo, Traveloka, Tiket.com, Rakuten Travel, Trip.com/Ctrip, Despegar, eDreams, Opodo, lastminute.com, Wego and others).
- The provider catalogue (1.6) and the Gmail trip search (`gmail.py`, which today has its own list of 26 names) both read from this list.
- The list includes `vyago.app`, so the setup test mail (1.5) matches the filter.
- **Tests:** every launch provider in `provider_links.py` has at least one sender domain, and the list has no duplicates.

### 1.2 Gmail filter text
- `gmail_filter_queries()` builds `from:(booking.com OR agoda.com OR …)`, split into as few queries as possible. Gmail rejects very long filters, so stay under about 1,400 characters per query. Find the real limit in step 2.1.
- `gmail_filter_xml(address)` builds a Gmail filter export file (one `<entry>` per query, with `forwardTo` set to the user's address and `shouldNeverSpam`). On a laptop it can be imported in four clicks.
- **Tests:** every query is under the limit, all domains appear exactly once across the queries, and the XML parses.

### 1.3 Setup status on the user
- New migration with columns on `users`:
  - `forward_setup_status`: `not_started`, `confirmation_received`, `active`;
  - `forward_setup_gmail`: the Gmail address read from Google's confirmation mail;
  - `forward_confirmation_code`: kept for 24 hours, then cleared;
  - `forward_last_received_at`.
- `_gmail_confirmation()` in `forwarding.py` also:
  - saves the code and the requesting Gmail address;
  - sets the status to `confirmation_received`;
  - adds that Gmail as a **pending** sender, so the next screen can ask "Is this yours?" with one tap. It is not verified automatically, because anyone who learns the address could otherwise push mail into the account.
- Any mail that arrives through a verified sender sets `forward_last_received_at`. The setup test mail (1.5) sets the status to `active`.
- **Tests:** a confirmation mail stores the code and the address, a second one replaces them, and the code is gone after 24 hours.

### 1.4 Setup endpoint
`GET /users/me/forwarding/setup` returns:
- `address`;
- `status`;
- `gmail` (the detected address, or null);
- `code` (while it is fresh);
- `filters` (the query strings);
- `links`, the Gmail web links with `authuser` set when the address is known:
  - forwarding settings: `https://mail.google.com/mail/?authuser=<gmail>#settings/fwdandpop`;
  - filters: `#settings/filters`;
  - a search for the filter text: `#search/<query>`, which shows the "Create filter" option;
- `confirm_url`, the confirmation link from Google's mail, so a single tap confirms;
- `steps_done`.

### 1.5 End-to-end check
- `POST /users/me/forwarding/setup/test` sends a mail from `setup@vyago.app` to the detected Gmail, with the subject "Vyago setup check – reservation <random id>".
- If the filter works, Gmail forwards it back. The inbound handler recognises the setup id, marks the setup `active`, sends a push ("Forwarding is on ✓") and does **not** create a booking.
- Rate limit: 3 an hour per user.
- **Tests:** the setup mail sets `active` and creates no booking, and a wrong id is ignored.

### 1.6 Provider catalogue
- `GET /providers/catalogue` returns every well-known booking brand with `name`, `category`, `regions` and `popular` (true for the default chips).
- It is served by the API, so the list grows without an app update. About 120 entries, using the same names as 1.1.
- **Tests:** names are unique, and each one maps to sender domains.

### 1.7 Laptop hand-off
- `POST /users/me/forwarding/setup/link` returns a one-time link, `https://vyago.app/setup?t=<token>`. The token lasts 30 minutes and is stored hashed.
- `GET /forwarding/setup/public?t=` returns the same data as 1.4, without a session.
- `GET /forwarding/setup/public/filters.xml?t=` downloads the filter file.
- **Tests:** an expired token or a reused token gives 410, and the response has no email address in it other than the user's own forwarding address.

### 1.8 Gmail beta allowlist and "Sync Gmail"
- New setting `GMAIL_DIRECT_MODE`: `off`, `allowlist` (the launch value) or `everyone`. New column `users.gmail_direct_allowed`. New admin route `POST /admin/users/{id}/gmail-direct`, which takes the same secret header as `/admin/plan`.
- `GET /integrations/gmail` adds `mode: "direct" | "forwarding"`. `POST /integrations/gmail/connect` gives 403 "Gmail connection is in private beta" outside the allowlist.
- `POST /integrations/gmail/sync`:
  - **Direct mode:** syncs as today.
  - **Forwarding mode:** releases any held mail from verified senders and returns `{mode, status, last_received_at, imported_since_last_check}`, so the button always gives an answer.
- **Tests:** each mode, and that a non-allowlisted user can't connect.

### 1.9 Provider stats for you
- `GET /admin/provider-stats` (secret header). It returns counts per provider from `preferred_providers`, split by home country, the top 50 typed-in "other" names (lower-cased, trimmed), and which typed names have no sender domain yet.
- It returns only counts. No user ids or emails.
- **Tests:** the counts are correct, and the response holds no personal fields.

**Phase 1 done when:** `uv run pytest -q` passes with the new tests, and a real Gmail forwards to your `in.vyago.app` address through to `active`.

---

## 4. Phase 2: onboarding screens (≈ 4–5 days)

### 2.1 Spike first (half a day, on real devices)
Measure, and write the results in this page:
1. On an iPhone with the Gmail app installed:
   - Does `mail.google.com` open in Safari or jump into the Gmail app?
   - Does `expo-web-browser` (an in-app Safari view) keep the user signed in to Google?
   - Can it request the desktop site?
2. The same on Android, with Chrome Custom Tabs, which has a "Desktop site" option in its menu.
3. Does `#search/<query>` show "Create filter"? What is the real filter length limit? Does importing the filter XML keep the `forwardTo` action?
4. Time each path from start to finish. If the phone path is over 90 seconds, make "Faster on a computer" the first button.

### 2.2 New onboarding order
1. Welcome
2. Home country and currency (exists)
3. **Which apps do you book with?** (new, 2.3)
4. **Bring your bookings in automatically** (new, 2.4)
5. Notifications (exists)
6. "You're set" (exists)
7. Optional: **Tune your suggestions**, which holds the remaining current steps. Each one can be skipped, and the flow can be resumed from Profile.

The `onboarding_step` resume logic stays. Renumber the steps in `app/onboarding.tsx` and keep `onboarding_complete` as it is.

### 2.3 Provider picker
- A grid of chips from `GET /providers/catalogue`. The popular ones show first, with a search box above and category tabs (Stays, Flights, Activities, Trains and buses, Cars).
- **"Something else?"** is a text box that adds a chip.
- It saves to `preferred_providers` through `PUT /preferences`. Raise the API's tag cap for this one field to about 40 if it is lower.
- The step's caption: "We'll make sure emails from these come straight in."

### 2.4 Guided forwarding setup (the animated flow)
- **Animation.** One screen with a short looping animation per step. It shows a simple drawn browser window (not real Gmail screenshots or logos), a moving finger or cursor, and the field filling in. Built with `react-native-reanimated` (already installed). Each loop runs about 3 seconds. Reduce Motion shows still frames instead.
- **Buttons.** Every step has one big action button. The user never types.

| Step | The user sees | The button does | The app knows it worked when |
|---|---|---|---|
| A. Copy your address | Their `…@in.vyago.app` address | **Copy** (`expo-clipboard`, new dependency, works in Expo Go) | Tapped |
| B. Add it in Gmail | Animation: Settings → Forwarding → Add address → Paste → Next | **Open Gmail forwarding** (the link from 1.4) | `status = confirmation_received` (the screen polls every 3 s and moves on by itself) |
| C. Confirm | "Gmail sent a code – here it is": the code with **Copy**, plus **Confirm in one tap** (`confirm_url`). Also "Is name@gmail.com yours? **Yes**" | Copy, open the link, verify the sender | The sender is verified and the user taps "Done" |
| D. Copy the filter | "This catches confirmations from Booking.com, Agoda, Airbnb and 140 more", listing the user's picks first | **Copy filter**. If there are two queries, it shows "Filter 1 of 2" | Tapped |
| E. Make the filter | Animation: paste in search → Show options → Create filter → Forward to → Never send to Spam → Create | **Open Gmail** (the search link) | The user taps "I've created it" |
| F. Check it works | "We're sending a test email…" | Calls 1.5 by itself | `status = active` → a check mark and a confetti tick → next step |

- **Escape routes.** "Faster on a computer" (QR code and link from 1.7), "I use Outlook or iCloud" (short guides for their rules screens), "Skip for now" (a Home card keeps reminding), and for allowlisted beta users, **Connect Gmail instead**.
- **Profile.** `ForwardingCard.tsx` replaces its "how" text with a "Set up automatic import" button that opens the same flow, and shows the status: Not set up, Waiting for Gmail's code, or Active · last email 2 h ago.
- **Sync Gmail.** In forwarding mode the button shows the result from 1.8. If the setup is not finished, it opens the setup instead.

### 2.5 Analytics events
Use Sentry breadcrumbs or a small `POST /events` (append-only rows, no personal data). Record the start of setup, each step reached with its time, the path chosen (phone or computer), and whether the user reached `active`. This tells you where people drop off. Target: at least 60% reach `active`.

### 2.6 Laptop page (`vyago.app/setup`)
A plain HTML and JS page served from Cloudflare with the rest of the site. It shows the same steps A–F with copy buttons and the **Download filter file** option (import route: Settings → Filters → Import filters). It calls the public endpoints from 1.7.

**Phase 2 done when:** a new user on each of iPhone, Android and laptop goes from sign-up to `active` with no typing, and the times are recorded in 2.1.

---

## 5. Phase 3: rest of the launch scope (≈ 5–7 days)

| # | Step | Details | APIs |
|---|---|---|---|
| 3.1 | Paste a link into a trip | A "Paste a link" box on a trip and in Discover. The app reads the clipboard for an Airbnb, Booking.com or other link, previews it, and sends it to the trip for a vote. New `POST /link-preview` reads the Open Graph title, image and price from the page (5 s timeout, 1 MB cap, http/https only, private addresses blocked). It then reuses `POST /travel-spaces/{id}/suggest`. | Existing suggest endpoint; any page's Open Graph tags |
| 3.2 | "Did you book it?" from Discover | The return loop only asks for links opened from a decision. Record clicks on Discover cards too (`POST /discover/open`) and ask on the next app open. | `GET /return-loop` |
| 3.3 | Push | Upload the APNs key and the FCM credentials to EAS. Test a push for an import, a vote, a price change and "Forwarding is on". | Expo Push Service |
| 3.4 | Payments | RevenueCat products for monthly and yearly premium with store prices. Point the webhook at `/api/v1` with `PLAN_WEBHOOK_SECRET`. Test a sandbox purchase, a cancellation and a restore. | RevenueCat, App Store Connect, Play Console |
| 3.5 | Provider keys | Owner's list items 1–4 and 6 in [launch-plan §6](launch-plan.md#6-what-the-owner-must-do): LiteAPI, Travelpayouts (plus `TP_PROGRAM_KLOOK`), Viator and Google Places with a daily cap. | Those providers |
| 3.6 | Gmail beta | The Google Cloud OAuth consent screen stays in **Testing**. Add up to 100 test users there and the same people with `POST /admin/users/{id}/gmail-direct`. Tell them they must reconnect every 7 days. | Google OAuth, Gmail API (read-only) |
| 3.7 | AI | OpenAI project with a hard budget. Run the evaluation in [launch-plan §5](launch-plan.md#5-ai-test-plan-before-launch) until it passes. | OpenAI |
| 3.8 | Monitoring | Sentry in the API (already a dependency) and in the app (`@sentry/react-native`). Add an alert for any 5xx on `/emails/inbound`. | Sentry |
| 3.9 | Config clean-up | Fix the gaps in [configuration-and-operations](configuration-and-operations.md#gaps-and-open-questions): `render.yaml` settings, a separate production API and EAS profile, `.env.example`, and a mobile `typecheck` script (`tsc --noEmit`). | – |
| 3.10 | Privacy | Update the privacy policy for forwarding: only mail the filter sends arrives; non-booking mail is recorded as ignored with no body kept; held mail is deleted after 7 days. Make sure Delete account also deletes forwarded mail. Fill in the store privacy labels. | – |

---

## 6. Phase 4: testing (≈ 4 days, then the beta)

### 4.1 Automated (must stay green on every commit)
- API: `cd apps/api && env -u DATABASE_URL uv run pytest -q`, which covers the current suite plus the new tests from Phase 1. Also run `uv run ruff check`.
- Mobile: `npx tsc --noEmit` and `npx expo-doctor`.
- Migrations: `alembic upgrade head` on a copy of production data, then `alembic downgrade -1` and `alembic upgrade head` again.

### 4.2 Forwarding test matrix (manual, recorded in `docs/TEST_SHEET.md`)

| # | Case | Expected |
|---|---|---|
| F1 | Setup on iPhone, from start to `active` | Under 90 s, no typing |
| F2 | Setup on Android | Same |
| F3 | Setup on a laptop through the QR code | Under 45 s |
| F4 | Laptop route with the filter XML | Filters created, `active` |
| F5 | A real Booking.com, Airbnb, Agoda, airline and GetYourGuide confirmation | Each imported into the right trip within 1 minute |
| F6 | A marketing mail from Booking.com | Ignored, no booking |
| F7 | A cancellation mail | A review, not an edit |
| F8 | Mail to the address from a stranger | Held, with the "Is this yours?" prompt |
| F9 | Spoofed `From` with no DKIM | Refused, with one notification |
| F10 | Wrong `X-Inbound-Secret` | 401 |
| F11 | Unknown token address | 404, nothing stored |
| F12 | Rotate the address | Old address gives 404, setup shows "Needs updating" |
| F13 | API asleep (idle 1 h), then 5 mails | All 5 arrive |
| F14 | A 9 MB PDF attachment | Read |
| F15 | Sync Gmail in forwarding mode | Shows the last-received time |
| F16 | Sync Gmail as an allowlisted user | Direct sync runs |
| F17 | Outlook.com rule and iCloud rule | Mail arrives and imports |
| F18 | Reduce Motion on | Still frames, the flow still works |

### 4.3 Whole-app regression
Run every section of `docs/TEST_SHEET.md` and the nine-step three-phone script in [configuration-and-operations](configuration-and-operations.md). Record pass or fail with a date for each.

### 4.4 Beta
1. **Internal (5–10 friends, 1 week):** EAS internal build. Check Sentry and the AI cost view every day. Read `/admin/provider-stats` at the end of the week.
2. **Closed (50–100 people, 2 weeks):** TestFlight and the Play closed track. A new Google Play personal account needs **12 testers for 14 days** before production, so start this early. Run at least 5 real group trips through decide → book → return loop.
3. **Measures to pass before launch:**
   - at least 60% of new users reach forwarding `active`;
   - at least 90% of real booking mails import without needing review;
   - no crash affecting more than 1% of sessions;
   - AI cost per active user is under its cap.

---

## 7. Phase 5: stores and launch (≈ 1 week, mostly waiting)

1. Store listings: screenshots (6.7" iPhone, Android phone), description, keywords, support and privacy URLs on `vyago.app`.
2. Review notes:
   - a demo account with a seeded trip;
   - an explanation that Gmail access is only for invited testers;
   - an explanation that forwarding is optional and set up by the user.
3. Submit the iOS build, then promote Android from the closed track to production.
4. Launch day:
   - raise the AI caps only after a week of cost data;
   - keep `AI_KILL_SWITCH` ready;
   - watch `/emails/inbound` errors and Resend's daily limit (100 a day on the free plan, which allows about 100 setups a day; move to the paid plan if signups go above that).

---

## 8. After launch (when revenue allows)

| Step | Trigger | Work |
|---|---|---|
| CASA and Gmail for everyone | About 20 paying users cover the yearly assessment | Submit the OAuth app for verification, pass CASA Tier 2, then set `GMAIL_DIRECT_MODE=everyone` and put Connect Gmail first in onboarding (step 2.4 already has the button) |
| Share sheet ("Share → Vyago" from Airbnb and others) | After launch | `expo-share-intent` in an EAS build (not Expo Go). It feeds the same `/link-preview` and suggest endpoints |
| Outlook direct | If the stats show many Outlook users | Microsoft Graph `Mail.Read` with free publisher verification, reusing the ingest pipeline |
| Calendar backfill | If backfill is a common request | Google Calendar `calendar.readonly` (sensitive, not restricted, so no CASA). Read "Events from Gmail" to find upcoming trips |
| India affiliate links | When approved | INRDeals or Cuelinks adapter |

---

## 9. All APIs and services

### Our API (`/api/v1`)

| Endpoint | State | Used for |
|---|---|---|
| `POST /emails/inbound` | Exists | The Cloudflare Worker delivers every forwarded mail here |
| `GET /users/me/forwarding`, `/rotate`, `/senders/{id}/confirm`, `/reject`, `DELETE /senders/{id}` | Exists | Address, sender checks |
| `GET /users/me/forwarding/setup` | **New (1.4)** | Everything the setup screen shows |
| `POST /users/me/forwarding/setup/test` | **New (1.5)** | End-to-end check |
| `POST /users/me/forwarding/setup/link` | **New (1.7)** | Laptop hand-off link |
| `GET /forwarding/setup/public`, `/filters.xml` | **New (1.7)** | The `vyago.app/setup` page |
| `GET /providers/catalogue` | **New (1.6)** | Provider picker |
| `GET`/`PUT /preferences` | Exists | Saves `preferred_providers` |
| `GET /admin/provider-stats` | **New (1.9)** | Which providers people use |
| `POST /admin/users/{id}/gmail-direct` | **New (1.8)** | Gmail beta allowlist |
| `GET /integrations/gmail`, `POST /connect`, `POST /sync` | Exists, **changed (1.8)** | Mode-aware Connect and Sync |
| `POST /link-preview` | **New (3.1)** | Paste-a-link previews |
| `POST /travel-spaces/{id}/suggest` | Exists | Sends a pasted link or a Discover result to a vote |
| `POST /discover/open`, `GET /return-loop` | New and existing (3.2) | "Did you book it?" |
| `POST /events` | **New (2.5), optional** | Setup funnel |
| `POST /documents`, `POST /emails/import` | Exists | Upload or paste a confirmation by hand |

### Outside services

| Service | What for | Cost while testing |
|---|---|---|
| Gmail web settings (links only, no API) | Users add forwarding and the filter | Free |
| Cloudflare Email Routing and Email Workers | Receive mail on `in.vyago.app` and post it to the API | Free |
| Cloudflare Pages, DNS and Registrar | `vyago.app` site, `/setup` page, domain | About $14 a year |
| Resend | Setup test mail, support mail | Free up to 3,000 a month (100 a day) |
| Render | API | Free, or $7 a month Starter |
| Supabase | Postgres, document storage | Free |
| Google OAuth and the Gmail API (read-only) | Beta direct sync, 100 test users | Free |
| Expo, EAS, Expo Push, APNs, FCM | Builds and push | Free tier |
| RevenueCat | Subscriptions | Free until $2.5k monthly revenue |
| OpenAI | Planner and companion | Pay per use, under a hard budget |
| LiteAPI, Travelpayouts, Viator, Google Places | Live prices, affiliate links, places | Free (Places within its monthly allowance) |
| Sentry | Errors | Free |
| Apple Developer, Google Play | Stores | $99 a year, $25 once |

### New settings (names only; values live in Render)
`GMAIL_DIRECT_MODE`, `OUTBOUND_EMAIL_API_KEY`, `OUTBOUND_EMAIL_FROM`, `WEB_BASE_URL`, plus the existing `INBOUND_EMAIL_DOMAIN`, `INBOUND_EMAIL_SECRET` and `INBOUND_AUTHSERV_ID` set for `in.vyago.app`.

---

## 10. Launch checklist

**Phase 0: groundwork**
- [x] 0.1 Pending work committed
- [x] 0.2 Bundle ID and package `app.vyago` set (2026-12-06). Store and trademark checks for the name are still to do by hand.
- [x] 0.3 `vyago.app` bought (Cloudflare Registrar, 2026-12-06)
- [x] 0.4 Site live with privacy, terms, support and delete-data pages; `support@` and `privacy@` forward through Cloudflare Email Routing (2026-12-07)
- [x] 0.5 `api.vyago.app` serving the API (2026-12-07)
- [ ] 0.6 Mail to `…@in.vyago.app` reaches `/emails/inbound`
- [ ] 0.7 Cold-start test passed (F13)
- [ ] 0.8 Mail from `setup@vyago.app` lands in the Gmail inbox

**Phase 1: backend**
- [ ] 1.1 Sender list in one place, with tests
- [ ] 1.2 Filter text and XML, with tests
- [ ] 1.3 Setup status, code capture and Gmail sender prompt
- [ ] 1.4 Setup endpoint
- [ ] 1.5 End-to-end test mail
- [ ] 1.6 Provider catalogue
- [ ] 1.7 Laptop hand-off link
- [ ] 1.8 `GMAIL_DIRECT_MODE`, allowlist, mode-aware Sync
- [ ] 1.9 Provider stats
- [ ] Docs: feature pages, API reference, data model, configuration, edit log

**Phase 2: onboarding**
- [ ] 2.1 Spike results written in this page
- [ ] 2.2 New onboarding order
- [ ] 2.3 Provider picker with "Something else"
- [ ] 2.4 Animated setup A–F, escape routes, Profile card, Sync button
- [ ] 2.5 Funnel events
- [ ] 2.6 `vyago.app/setup` page

**Phase 3: launch scope**
- [ ] 3.1 Paste a link into a trip
- [ ] 3.2 "Did you book it?" from Discover
- [ ] 3.3 Push working on both platforms
- [ ] 3.4 RevenueCat sandbox purchase, cancel, restore
- [ ] 3.5 Provider keys set
- [ ] 3.6 Gmail beta allowlist filled
- [ ] 3.7 AI evaluation passed
- [ ] 3.8 Sentry in the API and the app, with inbound alerts
- [ ] 3.9 Config gaps fixed; separate production API
- [ ] 3.10 Privacy policy and store labels updated

**Phase 4: testing**
- [ ] 4.1 pytest, ruff, tsc and expo-doctor green; migrations round-trip
- [ ] 4.2 F1–F18 passed and recorded
- [ ] 4.3 Full test sheet and three-phone script passed
- [ ] 4.4 Internal beta week done
- [ ] 4.4 Closed beta (12+ Play testers for 14 days) done
- [ ] 4.4 Beta measures met (60% active, 90% clean imports, crash-free, AI cost)

**Phase 5: stores**
- [ ] Listings, screenshots, review notes and demo account
- [ ] iOS approved
- [ ] Android production approved
- [ ] Launch-day watch list ready (kill switch, inbound errors, Resend limit)

Estimated total: about 4 weeks of build and testing, plus the 14-day Play closed test running in parallel with Phase 3 and Phase 4.
