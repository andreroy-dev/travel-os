# Travel OS: Launch Plan

Written 1 Dec 2026. This builds on `NEXT_PHASE_PLAN.md` and checks it against PRD v2 and the PRD v3 addendum. Where the two conflict on dates, this plan wins. Sections 3–5 are the three features you asked for.

## 1. Where we are

**Built and working on staging (Render + Supabase, Virginia):**
- **Bookings:**
  - Gmail import across several inboxes, with dedup keys (provider + confirmation + surname + date)
  - pending/missed-email review
  - manual booking entry
  - wallet uploads to a private bucket
- **Trips:**
  - travel spaces (solo and group) with members and roles (owner, editor, contributor, viewer)
  - invite links, suggestions and slot votes with owner tie-break
  - audit log
- **Money:**
  - shared expense ledger: one trip currency, rate fixed at entry
  - balances, settle-up and payments log
- **Other features:**
  - onboarding profile
  - adaptive home screen
  - map, memories gallery, visa day counting and tools
  - AI assistant
  - push notifications and an inbox
- **Sign-in:** Apple and Google through Supabase Auth. Dev login is off in production.
- **Production safety checks:** the service refuses to start on SQLite or without storage keys.

**Not done yet, and blocking launch:**
- There is no production environment. The single Render service is staging, even though `render.yaml` says `ENVIRONMENT=production`.
- Nothing runs on a schedule, so there is no background sync.
- Times are not handled per place. The email parser labels a local time like "10:05" as 10:05 UTC, and the app reads the digits back off the string. It looks right only by accident. Any conversion (reminders, "flight in 3 hours", calendar export, sorting across zones) will be wrong by the zone offset.
- **Cancellation emails:**
  - Matched ones silently mark the booking cancelled, with no prompt to the user.
  - Unmatched ones are dropped, but the PRD requires a review item (A, "confident match only").
- **Ingestion paths the PRD lists as Release 1** are missing:
  - ~~forwarding address~~ (built 2 Dec; see section 5b)
  - iOS share extension
  - PDF and screenshot OCR
  - boarding-pass barcode (BCBP)
  - `.pkpass` import
- No in-app account deletion check. Apple requires it (J).
- Identity-document protection is still planned (Phase 3b): per-user encryption, masked values, biometric gate.
- Google's restricted-scope verification for Gmail has not been submitted. It's the slowest external dependency.

## 2. iOS: what to set up

### Should you download Xcode?
**Yes, but you don't need it for most work.**
- **What you don't need it for:** EAS builds iOS apps in the cloud, so day-to-day work needs neither Xcode nor a Mac build.
- **What it gives you (it's free):**
  - the iOS Simulator, to test on many iPhone sizes without devices
  - local dev builds on your own iPhone, needed for native features like the share extension
  - readable crash logs

### The four ways to run the app on a phone

| | Cost | Your phone | Other people's phones | Push | Sign in with Apple | Share extension, universal links |
|---|---|---|---|---|---|---|
| **Expo Go** (today) | Free | Yes | Yes, they install Expo Go and open your link | No | Yes, through Expo Go's own ID (already set up) | No |
| **Free Apple ID + Xcode** (`npx expo run:ios --device`) | Free | Yes, but the build stops working after 7 days | Only by plugging each phone into your Mac | No | No | Share extension yes; universal links no |
| **EAS internal distribution** (ad hoc) | $99/yr | Yes | Yes. Register each device's ID, then they install from a link (up to 100 iPhones) | Yes | Yes | Yes |
| **TestFlight** | $99/yr | Yes | Yes. Email or public link, up to 10,000 testers, builds last 90 days | Yes | Yes | Yes |

### Can you do this without the $99?
**Only for early testing.**
- **What works free:** Expo Go on several phones against staging can test almost everything today:
  - invites and joining a trip
  - roles and votes
  - the expense ledger and Gmail import
  - multiple users seeing each other's changes
- **What can't be tested free:**
  - server push notifications
  - the share extension
  - universal links (tapping an invite opens the real app)
  - the App Store itself
- **Those are all Release 1 features,** so the $99 program is required before launch.
- **My advice:** enroll now as an individual (approval takes 1–2 days) and use TestFlight for all outside testers.

### Recommended setup
1. **Now:** keep testing on Expo Go across your phone and 2–3 friends' phones, all pointed at staging. Use the multi-phone test script in section 7.
2. **Once Apple enrollment clears:**
   - Change the bundle ID to its final form, e.g. `com.andreroy.travel`. Keep the app name out of it so a later rename costs nothing. It doesn't have to match a domain you own. It can't change after the first TestFlight build. Decide now.
   - Make two app variants that can sit side by side on one phone:
     - **"Travel OS Staging":** `.staging` bundle suffix, points at the staging API, `preview` channel
     - **"Travel OS":** production
3. **Shipping changes:**
   - App-only fixes go out as EAS Updates, staging channel first, then production.
   - Native changes need a new TestFlight build.

## 3. Feature: booking cancellations

**Goal:** When an email says a booking was cancelled, the user is asked before anything changes: "We noticed *Hotel Adlon, 12–15 Dec* was cancelled. Remove it from your itinerary?"

**Design:**
1. **Detection.** The existing classifier in `extraction.py` already spots cancellation emails. Add the confidence rules from Part A:
   - **Strong match:** same provider and confirmation number, or the same dedup key.
   - **Weak match:** same provider, overlapping dates, and a matching surname or place.
2. **Every match becomes a cancellation review item. Nothing is changed silently.** The item holds the booking, the email it came from, and the match strength. This reuses the pending-email model.
3. **Notify:**
   - a push notification and an inbox entry with two buttons, **Remove from itinerary** and **Keep it**
   - a banner on the trip and on the booking itself
4. **Remove:**
   - Marks the booking `cancelled` and takes it off the itinerary (`sync_booking_itinerary` already does this).
   - Keeps it in a "Cancelled" filter, as a record rather than a deletion.
   - If the booking has a linked expense, asks whether to remove that too or mark it "refund pending".
   - Writes an audit-log entry.
5. **Keep:** dismisses the item and remembers the choice, so the same email never asks twice.
6. **No match:** a review item reads "We found a cancellation for *Lufthansa LH 400* but couldn't tell which booking. Pick one or dismiss." This is what the PRD requires.
7. **Group trips:**
   - The person who owns the booking, or the trip owner, decides.
   - Other members see "cancelled by …" once it's confirmed.
8. **The same flow covers modification emails** (new time or new room). The user sees "Flight time changed 10:05 → 11:40. Update?" instead of a silent overwrite.

**Tests:** strong, weak and no match; keep vs remove; the same email twice; a group trip with a non-owner; a linked expense.

**Status (built, 2 Dec 2026):**
- API: `apps/api/app/api/v1/routes/reviews.py` with `GET /reviews`, `POST /reviews/{id}/apply`, `/keep` and `/match`. Ingest saves a `booking_reviews` row and a "booking_review" notification instead of changing the booking. Tests: `apps/api/tests/test_booking_reviews.py`.
- App: `components/BookingReviews.tsx` shows on Home, on each trip and on the booking itself. A modification shows old → new in the place's local time. If costs are linked, it asks: refund pending, remove the cost, or leave it (open question 5 answered as "ask each time").
- Unmatched emails ask the person to pick the booking. Other trip members see the card read-only and are notified once it's decided.
- Cancelled bookings stay on the trip, dimmed with a "Cancelled" label.

## 4. Feature: daily Gmail sync at the user's local midnight

**Design:**
1. **Store each user's time zone.** `user_preferences.timezone` exists but defaults to UTC. The app already reads the phone's zone (`lib/api.ts`).
   - Send it at sign-in and whenever it changes.
   - The user can override it in Profile (PRD C1).
2. **Run a job every 15 minutes.**
   - A scheduled GitHub Actions workflow (`.github/workflows/daily-sync.yml`) calls `POST /api/v1/jobs/daily-sync`. It is free and also wakes a sleeping free-tier service. It proves where it comes from with a GitHub OIDC token, so no secret is stored. A Render Cron Job (`python -m app.jobs.daily_sync`, about $1 a month) is the paid alternative.
   - Each run picks every connected Gmail account whose owner's local time is between 00:00 and 00:15 and that hasn't synced today. Every zone, including half-hour and 45-minute zones, gets its midnight run.
3. **Incremental, not a full rescan.**
   - Query Gmail with `after:<last_synced_at>` plus the existing booking-email filters.
   - Store the new `last_synced_at` only when the run succeeds.
   - The dedup keys make a repeat run harmless.
4. **One at a time per account.** A database lock stops a manual "Sync now" and the nightly run from overlapping.
5. **Results:**
   - New bookings, changes and cancellations go through the normal ingest path, so cancellations reach the review flow in section 3.
   - One morning push sums up the night, e.g. "2 new bookings, 1 cancellation to review". Nothing is sent if nothing changed.
6. **Failures:**
   - An expired Google token creates "Reconnect Gmail" in the inbox. In Gmail's testing mode this happens every 7 days until Google verifies the app.
   - Other errors retry on the next run and appear in the error reports.
7. **Background jobs on the server.** Render's free tier sleeps, but staging and production run the Starter plan. The GitHub trigger retries for about two minutes, which covers a cold start. Redis/Celery from the PRD isn't needed yet. Cron plus a Postgres lock covers this volume.

**Tests:** zone selection (UTC, Asia/Kolkata +5:30, America/Los_Angeles, a DST change day); incremental window; lock; token expiry turning into an inbox item.

**Status (built, 2 Dec 2026):**
- Job: `apps/api/app/jobs/daily_sync.py`, triggered every 15 minutes by `.github/workflows/daily-sync.yml` through `app/api/v1/routes/jobs.py` (enabled by `DAILY_SYNC_REPOSITORY`). Tests: `apps/api/tests/test_daily_sync.py` and `apps/api/tests/test_jobs_trigger.py`.
- An inbox is due once its owner's local date has moved past the date of its last sync, so a missed run catches up on the next one instead of skipping a day.
- Per-booking pushes are held during the run. The summary and "Reconnect Gmail" notices are stored with `notifications.push_at`, set to the next 08:00 local time when the run happens between 22:00 and 08:00. Each run sends the pushes that are due, and skips any the user already read in the app.
- Time zone: the API saves the phone's `X-Timezone` header while `user_preferences.timezone_auto` is on. Picking a different zone in Profile turns it off. Sending `timezone_auto: true` turns it back on, but the Profile screen has no switch for this yet.
- Not done: a manual "Sync now" doesn't take the per-inbox advisory lock, so it can overlap a nightly run. Message-id dedup makes that harmless, so the lock can wait.

## 5. Feature: time zones on every booking and flight

**Rule:** Store the true moment in UTC and store each end's IANA zone. Always show times in the zone of the place.

**Data:**
- Bookings and itinerary items already have a `timezone` column, but it's rarely filled.
- **Add an end zone,** because flights and trains start and end in different zones:
  - `start_timezone`: the existing `timezone` column, renamed in code only
  - `end_timezone`: new
- **Fill zones automatically:**
  - **Flights:** from the airport code, using an offline airport table such as `airportsdata` (IATA → zone).
  - **Hotels and activities:** from the coordinates (`timezonefinder`, offline) or the city.
  - **Manual entry:** the zone is chosen from the place the user picks. They can change it.

**Parsing fix:** Read email times as local to that place's zone, never as UTC. If the zone can't be found, keep the time as "local, zone unknown" and show it without converting, rather than guess.

**Moving existing data:**
- A migration reinterprets stored times: "this was really 10:05 in the place's zone". Bookings get zones from their airport or coordinates first.
- Any it can't place are listed for review, not changed.
- It runs on staging first, with a dry-run report.

**In the app:**
- **Flight card:**
  - **LHR 10:05 → JFK 13:20**, each in its own zone and labelled with it ("GMT", "EST").
  - Arrival on a later day shows **+1**.
  - Duration comes from the real instants: 8h 15m.
- **Your time on another line,** shown only if it differs from the place's: "Leaves 10:05 London · 15:35 your time".
- **Hotels:** "Check-in 15:00 (Berlin)". Dates never shift with your phone's zone.
- **Itinerary days:** grouped by the date at the place, so a 23:30 Tokyo arrival sits on its Tokyo day.
- **Reminders and countdowns** ("Flight in 3 h") use the real instant.
- **One shared formatting helper** (`lib/dates.ts`) using `Intl.DateTimeFormat` with `timeZone`. It replaces the string slicing in `bookings/[id].tsx` and similar screens.
- **API response:** return ISO times with their offset plus the zone names. The app never guesses.

**Tests:** London to New York across midnight; India +5:30; Nepal +5:45; a DST change week; unknown zone; old data migrated correctly.

**Order:** time zones first, then the daily sync, then cancellations. The cancellation prompts quote times, and the sync feeds the cancellation flow.

## 5b. Feature: forwarding address with sender checks

**Status (built, 2 Dec 2026):**
- Each user gets a private address `<token>@<INBOUND_EMAIL_DOMAIN>`. "New address" retires the old one straight away. It's off until both `INBOUND_EMAIL_DOMAIN` and `INBOUND_EMAIL_SECRET` are set.
- The mail provider posts to `POST /api/v1/emails/inbound` with the `X-Inbound-Secret` header, as parsed fields or the raw MIME message. PDF attachments and forward-as-attachment are read too.
- Sender checks: mail is accepted only when SPF or DKIM passes and lines up with the From domain (DMARC). Only the `Authentication-Results` header written by our own provider (`INBOUND_AUTHSERV_ID`) counts. Gmail auto-forwarding is recognised by `X-Forwarded-For` plus SPF on gmail.com. Mail that fails is refused, and the user is told once.
- Senders: the sign-in email and connected Gmail are trusted. Any other inbox is held as "Is this yours?" and, once confirmed, its mail is imported. "Not me" blocks it. Held mail is deleted after 7 days by the daily job.
- Gmail's forwarding confirmation code is shown as a notification.
- App: `components/ForwardingCard.tsx` on Profile (address, share, new address, confirm or block senders, setup help). Tests: `apps/api/tests/test_forwarding.py`.
- Not done: no inbound mail provider is set up yet. That needs the domain. Until then it's only testable locally. The Profile card typechecks, and its API flow was checked against a local server, but it hasn't been looked at in a browser or on a phone yet.

## 6. Everything else the PRD needs, in order

The PRD splits the product into Releases 1–8. Its own sequencing (Part P) puts community at Release 8, behind trust and safety, and partner booking feeds at Release 7. You asked for all of it to work at launch.

**My recommendation:** launch with a complete Release 1, plus the collaboration features you already have from Release 2. Ship the rest as monthly releases. These items depend on outside parties and can't be finished on our timeline:
- **Marketplace and providers:** needs affiliate and partner contracts per market, plus legal review (B, L, Q: which launch markets?).
- **Community:** needs moderation, reporting, an 18+ check and separate terms (F, J). Launching it half-built risks App Store rejection.
- **Gmail for everyone:** needs Google's security assessment (CASA), which takes weeks.
- **Microsoft Outlook:** needs its own Microsoft app review.

**Decided 2 Dec: launch is held until every PRD feature is built.** The order below stays the same, but the launch line moves to after wave G. Building continues while the name, domain and Apple/Google accounts are settled. Waves A–C and most of E–G don't need them.

| Wave | Contents (PRD reference) | Gate before moving on |
|---|---|---|
| **A. Foundations** (now) | Time zones · daily sync · cancellations and modifications · forwarding address with SPF/DKIM checks · Phase 2 profile fields (C1: currency, language, zone, budget, interests, food, accessibility) | All new tests pass; 3-phone test on staging |
| **B. Release 1 ingestion** | iOS share extension · PDF and screenshot OCR, every field validated · boarding-pass barcode · `.pkpass` import · raw email bodies discarded, unsafe attachments quarantined (A5) | Each path imports a real sample of each booking type |
| **C. Security and compliance** | Identity documents: per-user encryption, masked values, biometric view, per-document sharing (I) · in-app account deletion · data export · rate limits · CORS locked down · row-level security on Supabase · isolation test for every endpoint · privacy policy, terms, store privacy answers (J) · regulated features record-only (K) | Security review done; findings fixed |
| **D. Production and store** | Production Render + Supabase Pro, separate secrets, backups with a tested restore · Sentry and uptime check · custom domain · final bundle ID · TestFlight · universal links · server push · App Store submission · start Gmail verification | TestFlight with 10+ outside testers for a week, no blockers |
| **— Launch (v1.0) —** | | |
| **E. Release 2** | Outlook · calendar read · presence and versioned edits (D) · provider adapter interface and capability matrix, first adapters (B) · discovery and "Where should I go?" (G) | |
| **F. Releases 3–6** | AI companion actions and itinerary proposals with evals (H) · long-stay and local-life · photo intelligence · flight status, weather, calendar export, receipt scanning (N) | |
| **G. Releases 7–8** | Partner booking feeds, subscriptions and rewards · community, after trust and safety | |

**Rough timing**, if Apple enrollment clears this week:
- Waves A–B: about 2–3 weeks
- Wave C: about 1 week
- Wave D: about 1 week, plus Apple review

That puts iOS launch in **early to mid January**. The 16 Dec date in `NEXT_PHASE_PLAN.md` no longer holds with Release 1 ingestion in scope. Christmas week also slows Apple review.

## 7. Testing with several phones before production

**Now, free, Expo Go on staging:**
1. You and 2–3 testers install Expo Go. Each signs in with their own Apple or Google account.
2. Run the script below in order and write down anything wrong:

| # | Who | What to do |
|---|---|---|
| 1 | A | Create a group trip, add a hotel and a flight |
| 2 | A | Share an invite as editor (to B) and as viewer (to C) |
| 3 | B, C | Open the links and join |
| 4 | B | Add an expense split three ways |
| 5 | C | Try to edit something. It should be refused |
| 6 | A, B | Vote on a slot; A breaks the tie |
| 7 | A | Settle up with B |
| 8 | A | Remove C from the trip |
| 9 | C | Confirm the trip is gone |

3. **Gmail:** each tester has to be added as a test user in Google Cloud while Gmail is unverified. The limit is 100 testers, and they must reconnect every 7 days.

**After enrollment, TestFlight:**
- The same script, plus:
  - push notifications
  - the share extension
  - tapping an invite link opening the installed app
  - the overnight sync arriving the next morning

## 8. Production: what changes from today

| | Staging (today) | Production |
|---|---|---|
| API | `travel-os-mh5v.onrender.com` | `api.<domain>` on a separate Render service, Starter plan or higher |
| Database | Supabase `travel-os-staging-us` (free) | New Supabase project on Pro: daily backups, no pausing |
| Secrets | Staging keys | New keys. Never copy staging keys. Only `TOKEN_ENCRYPTION_KEY` must stay fixed once real users connect Gmail |
| Daily sync | GitHub Actions trigger every 15 min | Same trigger, pointed at the production URL (or a Render Cron Job) |
| Deploys | Every push to `main` | A manual "promote" step after staging is checked |
| App | Expo Go / "Travel OS Staging" | "Travel OS" from the App Store, `production` channel |
| Gmail | Testing mode, 100 users | Verified app after the CASA assessment. Until then, forwarding is the main path for public users |

`render.yaml` gets a second set of services (`travel-os-api-staging`, `travel-os-api`, each with `DAILY_SYNC_REPOSITORY` set), and `ENVIRONMENT` becomes `staging` on the staging service.

## 9. Decisions I need from you

1. ✅ **Launch scope (decided 2 Dec):** hold launch until every PRD module is built.
2. **Apple Developer:** have you enrolled? It gates TestFlight, push and the share extension.
3. **Final bundle ID and domain.** Both are needed before the first TestFlight build.
4. **Launch markets** (Part Q): US only, or also India and Qatar? This sets how many provider adapters and legal reviews come later.
5. **Cancellations:** when the user taps Remove, should a linked expense ask each time (my default), or always become "refund pending"?
