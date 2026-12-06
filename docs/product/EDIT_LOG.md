# Edit log

> Every meaningful change to Travel OS, newest first. Each entry says what changed, why it matters, the commit, and which documentation pages were updated.

**How to keep this current:** after any commit that changes behaviour, add a row at the top of the right date (or a new date section) and update the feature pages it touches. See [README.md](README.md#keeping-the-docs-current).

**Logged through commit:** 021b7e8 (2026-12-07)

**Pending (uncommitted):** the onboarding redesign (see 2026-12-04) and planning documents: `docs/PRD_V3_GAP_REVIEW.md`, `docs/PRD_V3_ADDENDUM_DEC2.md`, `docs/PRD_V3_ADDENDUM_DEC4.md`, `docs/PROVIDER_INTEGRATION_PLAN.md`, `docs/AI_AGENT_AND_BUSINESS_PLAN.md`, `docs/DESIGN_BRIEF.md`, `docs/PRD_V4.md` (consolidated PRD, supersedes v3 and the addenda).

Entries before 2026-12-02 were reconstructed from git history. Their "Docs updated" column reads *initial docs set* because the whole documentation set was first written on 2026-12-02.

## 2026-12-07

| Commit | What changed | Docs updated |
|---|---|---|
| 021b7e8 | Booked cities are the town, never the property name: hotels take the town from the address, then from a known city in the name ("MEININGER Hotel München Olympiapark" → Munich), else no city (new `services/city_names.py`, `app/data/cities.json`). Local and old names match the app's (München = Munich, Köln = Cologne, Bangalore = Bengaluru). Planned cities are no longer deleted when a booking covers them, so the plan stays whole. When every planned city has nights and a booked stay is in another city than planned, `GET /days` returns `conflicts` and the trip shows "There's a conflict" with **Change the nights?** → **Which is right?**: as booked changes the plan (`POST /travel-spaces/{id}/cities/follow-booking`), as planned points to the booking. | features/trip-cities, api-reference, data-model, mobile-app |
| 29e0ade | Every start-and-end date pair now uses the one-calendar range picker: first tap is the start, second tap the end. Changed on Add a booking (Starts and Ends fields replaced by one Dates field) and Add your own stay (From and Until steppers replaced by "Nights here", at least one night). Trip dates already worked this way. | features/bookings, features/journeys-and-stays, features/travel-spaces, mobile-app |
| 7846aa3 | Trips with no dates (or no nights) now show the cities chosen when they were made: `GET /days` returns them as stops with null dates and nights, and the Cities card reads "Madrid · Lisbon" instead of asking to add cities. A trip with exactly one city no longer shows the Cities card; its days read "In Goa". | features/trip-cities, features/itinerary-and-stay-gaps, api-reference, mobile-app |
| 7801d97 | The day's city now also heads the item detail sheet (with "This plan is in …" when the item is elsewhere), and the Calendar tab lists each month's cities and marks arrival days with a short city name. Both refresh when the Cities card is saved. | features/trip-cities, features/itinerary-and-stay-gaps, mobile-app |
| 2403f9a | Cities are the shape of a trip; the Route card is gone. Planned cities carry `nights` (migration `c3e7a9d1f4b2`); `PUT /travel-spaces/{id}/cities` replaces the plan and `GET /travel-spaces/{id}/days` gives every day its city (booked cities win for the nights they cover, planned ones fill the rest), the city it came from and the next one. Each itinerary day shows "In X", "A → B" or "Leaving X" and the next city; a Cities card ("Goa 3n · Mumbai 2n") edits the plan. The new-trip wizard asks "More than one country?" (international) and "Going to more than one city?", lists cities instead of states (India), and takes the dates in one calendar (first tap start, second tap end). The AI planner's brief carries the cities with nights and the draft saves them. Planned city changes also ask how you get there. | features/trip-cities, features/travel-spaces, features/itinerary-and-stay-gaps, features/ai-planner, api-reference, data-model, mobile-app |
| b33cc9a | Trip status: a trip stays Planning until its start date, then Active, then Completed; "upcoming" is no longer produced and older rows roll on the next read. New-trip wizard step 2: Domestic or International against the home country, with a searchable regions or countries list instead of the suggestion chips. Trip cities: new `trip_cities` table and `itinerary_items.city` (migration `b8d4f2a6c3e7`), built from bookings (flight arrival, hotel town, train/bus/ferry destination, drop-off), with planned cities you add; Route card on the trip page; cities endpoints; city on itinerary rows. "Add travel" now only appears when two nights are in different known cities: changing hotel in the same city or staying at your own place never asks; the prompt reads "Travel to {city}". | `features/trip-cities.md` (new), `features/README.md`, `features/travel-spaces.md`, `features/itinerary-and-stay-gaps.md`, `features/home-dashboard.md`, `api-reference.md`, `data-model.md`, `mobile-app.md`, `EDIT_LOG.md` |
| b33cc9a | A booking no longer decides a trip's dates. The trip-dates card only appears when a booking falls outside the trip and offers to extend it ("A booking falls outside this trip"), never to shrink it. "Yes, create it" on a trip suggestion asks for the name, then opens the full new-trip form with the destination filled in; the trip's own dates are asked for and must include the booking, and the bookings are filed into the new trip. Overnight travel rows use a neutral ⇢ icon instead of a plane. | `features/trip-suggestions.md`, `features/travel-spaces.md`, `mobile-app.md`, `api-reference.md`, `EDIT_LOG.md` |
| 84bbf30 | Travel booking types: flight, bus, train, ferry (new), cruise, transfer and car rental grouped as Travel in the app, with a Type and "Travel by" picker and From/To fields. Changing a booking's type reshapes its details. Email import: bus/train/ferry detection, no more "PM05" flight numbers from clock times, labelled journey dates over cancellation-policy dates, short years and 12-hour clocks, overnight arrivals, forwarded `*bold*` markers stripped (operator read from "<name> Ticket Number"), invoices no longer overwrite a ticket's type or dates, references lose a leading "-". | `features/bookings.md`, `features/gmail-inbox-sync.md`, `features/email-forwarding.md`, `api-reference.md`, `data-model.md`, `mobile-app.md`, `EDIT_LOG.md` |
| 84bbf30 | Cloudflare Email Worker `workers/inbound-mail` for `in.vyago.app`: posts the raw message to `/emails/inbound` with the shared secret, retries while the API wakes, bounces unknown addresses, optional fallback address. Inbound mail runbook added. | `features/email-forwarding.md`, `configuration-and-operations.md`, `architecture.md`, `roadmap-to-launch.md`, `EDIT_LOG.md` |
| e9c77a9 | Logged the API domain commit hash. | `EDIT_LOG.md` |
| a6be6e8 | The API moves to `https://api.vyago.app`: app builds (`eas.json`), the website's `/setup` page and its CSP `connect-src`. Roadmap 0.4 (support and privacy mail now forwards) and 0.5 ticked. | `roadmap-to-launch.md`, `configuration-and-operations.md`, `HOSTING_SETUP.md`, `TEST_SHEET.md`, `EDIT_LOG.md` |
| 97fd3bb | Logged the favicon commit hash. | `EDIT_LOG.md` |
| 1a73d97 | Favicon is now the bare mark (mint ring, salmon spark, transparent background) on the website and the app's web build; the Apple touch icon stays the full teal app icon. | `configuration-and-operations.md`, `mobile-app.md`, `EDIT_LOG.md` |
| 1a20d88 | Logged the logo commit hash. | `EDIT_LOG.md` |
| 753889a | New logo everywhere. Website: header lockup in light and dark versions on every page, PNG favicon and Apple touch icon (old `assets/icon.svg` removed), footer wordmark drawn from the logo through a CSS mask. App: light and dark iOS icons, Android adaptive layers cut from the new mark, stacked-lockup splash with a dark image, and the logo lockup on the sign-in screen. | `mobile-app.md`, `configuration-and-operations.md`, `EDIT_LOG.md` |

## 2026-12-06

| Commit | What changed | Docs updated |
|---|---|---|
| dc5871e | Logged the light/dark mode commit hash. | `EDIT_LOG.md` |
| 338a58b | Website light and dark mode: a sun/moon toggle in the header of every page (`assets/theme.js`, loaded in `<head>` so there is no flash), choice saved in `localStorage` (`vyago-theme`), follows the system until the visitor picks one, circular View Transition from the button. Light palette matches the app. Mobile header fixes: beta button hidden, menu opens as one column. | `configuration-and-operations.md`, `architecture.md` |
| 18a3e07 | Website redesign: new home page with heavy motion (floating hero cards, kinetic marquee, counters, a pinned scroll story through bookings, group planning, wallet, shared costs and the trip map, a typing assistant demo with a working AI switch, feature bento, trust section, beta call to action), new `assets/home.css` and `assets/motion.js`, pill header and new footer on every inner page. CSP unchanged: no inline scripts or styles. | `configuration-and-operations.md`, `architecture.md`, `roadmap-to-launch.md` |
| 24c07b6 | Website for vyago.app (roadmap 0.4) in `apps/web/`: Home, Privacy, Terms, Support, Delete my data, 404 and the laptop `/setup` page (fills in the forwarding address, code and filters from a one-time link once the 1.7 endpoints exist; text only via `textContent`, links only to Google), `_headers` with a strict CSP, `_redirects`, `robots.txt`; deployed as Cloudflare Workers static assets via `wrangler.jsonc` at the root. Google sign-in now returns to `vyago://auth-callback`. | `configuration-and-operations.md`, `architecture.md`, `roadmap-to-launch.md`, `mobile-app.md`, `features/sign-in-and-account.md`, `features/privacy-and-data.md` |
| 9321e90 | Logged the Vyago rename commit hash. | `EDIT_LOG.md` |
| aa96e55 | Renamed to Vyago (roadmap 0.2): app name, iOS bundle ID and Android package `app.vyago`, schemes `vyago` and `travelos` (kept for old links and Google sign-in until Supabase allows `vyago://**`); invite and Gmail links use `vyago://`; user-facing text, API title, assistant prompt, calendar PRODID, provider disclosure and Gmail return pages say Vyago; the API accepts `vyago` Gmail return links; `vyago` is a reserved username. EAS slug unchanged. | `roadmap-to-launch.md`, `mobile-app.md`, `configuration-and-operations.md`, `features/invites.md`, `features/sign-in-and-account.md` |
| 451fdbd | Light / dark toggle in Settings: an inline System / Light / Dark switch (Profile › More settings › Appearance) that applies at once and saves to preferences, reverting if the save fails; the choice now works on iPhone as well as Android (`appearanceChoiceAvailable` removed); "Android only" note dropped from the Appearance screen, which stays as "Preview and options". | `features/dark-mode-and-appearance.md`, `features/settings-and-calendar-export.md`, `mobile-app.md`, `architecture.md` |
| d5677a4 | Dark mode from the wireframes (L1 to L3): light and dark palettes in `tokens.ts` with new hero, tab bar, sheet, floating and placeholder roles; live tokens with `ThemeProvider`, `useScheme` and `createStyles` (`components/theme.tsx`) across every screen; `userInterfaceStyle` automatic and `expo-system-ui`; Android-only Appearance screen (System default, Light, Dark) saved to preferences and cached on the device, iPhone follows the system; dark web background. Light mode unchanged. | `features/dark-mode-and-appearance.md` (new), `features/README.md`, `features/settings-and-calendar-export.md`, `mobile-app.md`, `architecture.md`, `configuration-and-operations.md` |
| d27a666 | UI/UX plan built (phases 1 to 5). Foundation: `components/tokens.ts`, shared primitives in `ui.tsx`, `lib/haptics.ts` with a Profile Haptics switch, `lib/categories.ts`, `SwipeRow`. Money: one shared `ExpenseSheet` for adding and editing trip expenses (new `PATCH` ledger expense, `can_edit`, splits visible to the adder), category chips, smaller buttons, personal expenses send group splits to the ledger, "Split this with the group" on bookings. Navigation: trip hub with six tiles and a More sheet, single Leave trip, AI banner on Home only when AI is on, Subscription row. Polish: hex colours replaced by tokens in 48 files, no text under 12 pt. Onboarding cut to 6 first-run steps with "Finish your profile" for the rest; notification permission asked through a priming screen after the first trip, not at launch. | `ui-ux-plan.md`, `mobile-app.md`, `api-reference.md`, `data-model.md`, `features/onboarding-and-travel-profile.md`, `features/notifications-and-push.md`, `features/shared-expense-ledger.md`, `features/personal-expenses.md`, `features/travel-spaces.md`, `features/home-dashboard.md`, `features/living-abroad.md`, `features/bookings.md`, `features/settings-and-calendar-export.md` |
| 3ad6ef0 | Plan only, no code: roadmap to launch. Forwarding becomes the default import with a guided, animated Gmail auto-forward setup in onboarding; direct Gmail sync stays for up to 100 allowlisted beta testers until CASA; a provider picker in onboarding feeds an admin stats report. Lists every step, API, test case and the launch checklist. | `roadmap-to-launch.md` (new), `launch-plan.md`, `README.md` |
| d82d8c0 | Launch provider set on Discover: new link cards for Expedia and Hotels.com stays, KAYAK, Expedia and Trip.com flights, Klook and Tripadvisor; Trip.com stays and GetYourGuide now carry guests, rooms and dates; Hostelworld (whose search address 404s) opens a web search for its city page; new `TP_PROGRAM_KLOOK` setting. Live prices and photos stay limited to LiteAPI, Viator, Aviasales and Google Places. | `features/discover-and-providers.md`, `configuration-and-operations.md`, `launch-plan.md` |

## 2026-12-05

| Commit | What changed | Docs updated |
|---|---|---|
| d4fa775 | Invited members (non-owners) get "Leave trip" in the trip's ••• menu; owner-only Merge, Archive and Restore are hidden from them, and an archived trip tells them only the owner can restore it. | features/trip-members-and-roles.md, features/memories.md, mobile-app.md |
| 4d3d46f | PRD v4 launch work: live LiteAPI (stays), Aviasales (flights) and Google Places adapters; Travelpayouts affiliate links; home-currency search with provider errors and the search query; options sent to a trip keep their listing and are price-watched (`price_changed`, `option_unavailable`, refresh-price endpoint, migration `a7c3e9f1b5d2`); vote deadline reminders; Companion open to every trip member; push data carries the trip id so price, deadline and decision pushes open the trip's Decisions; mobile cleanup (button-style delete, decluttered trip space, grouped activity feed, live price and Refresh price on options, Discover freshness and provider errors, AI hidden when off, no placeholder paywall prices). Launch plan written. | `launch-plan.md`, `README.md`, `api-reference.md`, `data-model.md`, `configuration-and-operations.md`, `mobile-app.md`, `features/discover-and-providers.md`, `features/decisions-and-voting.md`, `features/notifications-and-push.md`, `features/nightly-sync-and-morning-summary.md`, `features/ai-companion.md`, `features/ai-planner.md` |

## 2026-12-04

| Commit | What changed | Docs updated |
|---|---|---|
| 2c61b37 | Animated vote tally bars on decisions (K2). | `mobile-app.md`, `features/decisions-and-voting.md` |
| 2d0749b | Date and category pickers on the shared ledger form; date picker on personal expenses. | `features/shared-expense-ledger.md`, `features/personal-expenses.md` |
| 2445c96 | App icon, Android adaptive layers, splash and favicon redrawn as the compass with the AI spark, with a generator script (K3). | `mobile-app.md` |
| 4860f12 | Motion tokens and curves from the K2 spec; reduced-motion cross-fade; slower linear skeleton shimmer. | `mobile-app.md` |
| e3507be | Colour tokens aligned to design system v2 and ink labels on coral buttons for contrast (K1). | `mobile-app.md` |
| 709da64 | Compare options screen with scored ranking and option details (free cancellation, breakfast, rating); expenses hero gains budget progress, daily pace and a group balance card with Record settlement (J13, J14). | `features/decisions-and-voting.md`, `features/personal-expenses.md`, `api-reference.md`, `data-model.md`, `mobile-app.md` |
| 6d96790 | Empty states with an icon tile and an action for Trips, Saved, Expenses and Memories (J9); skeleton loading confirmed on Home, Trips and the hub (J10); offline banner, Sync screen and an offline queue for shared expenses with server-side `Idempotency-Key` replay and migration `d4e8f2a6b0c5` (J11). | features/shared-expense-ledger.md, features/home-dashboard.md, api-reference.md, data-model.md, mobile-app.md |
| (this commit) | New-trip wizard (wireframes J5-J7): three steps (how you are starting, where and when with fixed, flexible or open-ended dates and a trip currency, name it and invite). New `GET /travel-spaces/preview` gives the starting status, length, Schengen flag and suggested currency; trips with dates now start Upcoming, Active or Completed. Migration c3d7e1f5a9b4. Not yet tried on a phone. | features/travel-spaces.md, api-reference.md, data-model.md, mobile-app.md |
| (this commit) | Residence permit (wireframe J12): add a permit with valid-until and renewal dates on the Living screen; a Resident, Renewal open, Expiring soon or Expired badge with a progress bar; the Schengen counter hides while the permit is valid; renewal and expiry reminders. Migration b2c6d0e4f8a3. Not yet tried on a phone. | features/visa-day-tracking.md, features/living-abroad.md, api-reference.md, data-model.md, mobile-app.md |
| (this commit) | Notifications and settings (wireframes J1-J4, J8): inbox filters and Mark all read, per-trip notification topics, quiet hours that hold pushes, Username with who-can-find-you (everyone, invited, nobody), Settings (units, light/dark/auto, price source), calendar (.ics) export per trip, server-side profile progress. Migration a1b5c9d3e7f2. Not yet tried on a phone. | features/notifications-and-push.md, features/usernames.md, features/settings-and-calendar-export.md, features/README.md, api-reference.md, data-model.md, mobile-app.md |
| (this commit) | Premium screens (wireframes I1-I6): paywall, Free or Premium comparison with real limits, welcome, AI allowance and Subscription views on Plan and usage, and a "Free plan limit reached" card on Trips. No purchase yet (billing not connected, prices are placeholders). Not yet tried on a phone. | features/premium-and-costs.md, mobile-app.md |
| (this commit) | Privacy and data (wireframes H1-H10): wallet opens locked and relocks after 60 s, revealed numbers hide after 30 s, documents can be shared for 7 days, 30 days or until revoked, retention adds 180 days, delete-all documents, a Use AI switch enforced in the model gateway, an access log, and Privacy and data screens (hub, retention, connected accounts, your data, access log). Migration d1f5a7c3e9b2. Not yet tried on a phone. | features/privacy-and-data.md, features/wallet-and-documents.md, features/README.md, api-reference.md, data-model.md, mobile-app.md |
| (this commit) | Booking picker and one-tap fix dates (PRD v4 open fixes): marking a decision as booked now shows the trip's bookings to tap instead of a pasted id (`GET /slots/{id}/bookable`); old or wrong trip dates get a "Trip dates look off" card that applies the span of the trip's bookings in one tap (`GET /travel-spaces/{id}/date-suggestion`). Not yet tried on a phone. | features/decisions-and-voting.md, features/travel-spaces.md, api-reference.md, mobile-app.md |
| (this commit) | Premium plans and cost view (PRD v4 A11): free and premium limits enforced on the server for AI requests, shared-photo storage and active trips (free trip cap applies on creation only); `GET /plan`, secret-guarded `POST /plan/webhook` for a payment provider and `GET /admin/costs` (model spend per active user, storage); Plan and usage screen in Profile. No in-app purchase or billing provider yet. Migration c8e2a4f6b1d3. | features/premium-and-costs.md, features/README.md, features/memories.md, api-reference.md, data-model.md, mobile-app.md, configuration-and-operations.md, ../STORAGE_AND_COSTS.md |
| (this commit) | Shared trip photos: members choose photos (or everything from the trip dates) to share; originals stored byte for byte with a small preview, viewable and saveable by every member at identical quality; per-person storage quota and file cap, duplicate refusal, owner or sharer delete; leave trip button on the trip page with option to take your photos; new `docs/STORAGE_AND_COSTS.md` (storage layout, cost model, quota plan). Migration b3d7f1a9c5e2. Not yet tried on a phone. | features/memories.md, features/trip-members-and-roles.md, features/README.md, api-reference.md, data-model.md, mobile-app.md, configuration-and-operations.md, ../STORAGE_AND_COSTS.md |
| (this commit) | Document upload fix and pass ingestion (PRD v4 A10): the storage bucket is created if missing and clearer upload errors in the app; boarding-pass barcode and `.pkpass` files are read by code into the same review and dedupe flow as mail (new `POST /documents/barcode`). Share extension, Outlook and calendar read not built. | features/wallet-and-documents.md, features/gmail-inbox-sync.md, api-reference.md |
| (this commit) | Lint and error tracking (PRD v4 A2): mobile lint restored (eslint and eslint-config-expo installed, findings fixed, two React compiler rules relaxed), API lint limited to bug rules, CI workflow runs API lint and tests and mobile lint and type check, Sentry error tracking on the API (off without `SENTRY_DSN`), phone crashes reported through new `POST /client-errors`. | configuration-and-operations.md, api-reference.md, mobile-app.md |
| `0b16c83` | AI planner (PRD v4 A9): a request becomes a checked brief, then a draft of stays and days saved as open decisions with sourced options only; model sees minimal data, nothing booked. New `/planner/brief` and `/travel-spaces/{id}/planner/draft`, Plan with AI screen. Voice, paywall and iterate not built. | features/ai-planner.md, features/README.md, api-reference.md, mobile-app.md |
| `e151adc` | Model gateway (PRD v4 A8): every model call goes through one gateway that logs tokens and cost, enforces per-user daily, monthly and spend caps, honours a kill switch and can fall back to a second model; new `GET /ai/usage`; the companion uses it (migration a9c3e5b7d1f2). | features/ai-companion.md, api-reference.md, data-model.md, configuration-and-operations.md |
| `1846342` | Viator as the first live provider (PRD v4 A7): activity search returns live tours with price, rating and photo when `VIATOR_API_KEY` is set; off otherwise. Field names not yet checked against a real response. | features/discover-and-providers.md, configuration-and-operations.md |
| (this commit) | Booking return loop (PRD v4 A6): opening an option's link is remembered and Home and Decisions ask "Did you book?"; a confirmation that matches an option by provider, kind, dates and place is offered for one-tap linking, which marks the decision Booked, files the booking and adds its price as a shared expense. New `/return-loop`, `/slots/{id}/confirm-booking`, `/options/{id}/open` and `/not-booked` (migration e4b8c2d6a9f1). | features/booking-return-loop.md, decisions-and-voting.md, features/README.md, api-reference.md, data-model.md, mobile-app.md |
| `4abd090` | More link providers (PRD v4 A4): Agoda, Trip.com, Hostelworld, MakeMyTrip and Cleartrip (India only), Skyscanner, Omio and 12Go. Discover gains a Trains & buses pill and sends the home country. No affiliate tracking yet. | features/discover-and-providers.md |
| (uncommitted) | Suggest to a trip (PRD v4 A5): Discover cards and listings can be suggested to a trip as a decision option carrying provider, link and price-seen date (new `POST /travel-spaces/{id}/suggest`, migration d2a6f4c8e1b3); decisions show provider and an Open link. | features/decisions-and-voting.md, features/discover-and-providers.md, api-reference.md, data-model.md |
| (uncommitted) | Provider foundation (PRD v4 A3) and Discover: provider records, extended query and listing, in-memory cache, ranking in code, region filter, failure isolation, provider disabled when its key is missing, and link adapters for stays (Booking.com, Airbnb, Google Hotels), flights (Google Flights) and activities (Viator, GetYourGuide). Discover restyled with Stays/Flights/Activities pills and provider cards. Profile, Trips, Wallet, Map and Expenses restyled to the wireframes. No live provider yet. | features/discover-and-providers.md, api-reference.md, mobile-app.md |
| (uncommitted) | Onboarding: home country, city and nearest airport are now dependent dropdowns (new `lib/places.ts`); currency is asked before nightly spend, which is entered in the home currency (API limit on `nightly_spend` raised to 50,000,000). Gmail import: promotional mail, including Booking.com offers and review requests, is no longer filed as a booking; cancellations and changes still detected (new `is_marketing`, stricter booking evidence). Existing wrongly imported bookings are not removed automatically. | features/onboarding-and-travel-profile.md, features/gmail-inbox-sync.md, api-reference.md, mobile-app.md |
| (uncommitted) | Visual refresh to the wireframe design: teal/coral/cream palette and bolder type app-wide, pill tabs on the trip page, itinerary items as cards with Booked/Confirmed/Proposed tags and a dashed coral open-slot card, Add item and View on map buttons, coral assistant banner on Home. No data or API changes. Not yet seen on a device. | mobile-app.md, features/itinerary-and-stay-gaps.md, features/home-dashboard.md |
| (uncommitted) | Onboarding redesign (Phase A1): 16 animated single-question steps saved as you tap, resumable, with a Setting up screen and a You are set summary. Profile shows a compact summary with Edit. API gains 14 optional planning fields (migration c7e1a9d3b5f2). Not yet tried on a device. | features/onboarding-and-travel-profile.md, data-model.md, api-reference.md, mobile-app.md |

## 2026-12-03

| Commit | What changed | Docs updated |
|---|---|---|
| `ca3cc61` | Phase 3b (complete): wallet files and numbers encrypted at rest with per-user keys, masked numbers with an audited reveal, per-document grants for trip companions, owner-only delete, audit entries, account export decrypts numbers. Mobile viewer shows a masked number with a Show button. Also: expired-document retention setting (migration b5d8f2a1c3e7, GET/PUT /wallet/retention, picker in the wallet), Face ID/passcode lock on the document viewer, and a People screen for sharing (GET /wallet/companions). Biometric flow not yet tried on a device. | features/wallet-and-documents.md, api-reference.md, data-model.md, configuration-and-operations.md |

## 2026-12-02

| Commit | What changed | Docs updated |
|---|---|---|
| (uncommitted) | Added the full product documentation set: feature pages, reference pages, index and docs rule | all pages in docs/product |
| `662e5b6` | Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile. | initial docs set |
| `d6f6ada` | Make invite links personal and single-use, and have everyone join as a viewer until the owner sets their role. | initial docs set |
| `84bbeea` | Add travel profile settings: language, time zone override, budget, interests, food, stays and accessibility. | initial docs set |
| `ad955c2` | Merge pull request #1 from andreroy-dev/timezones-sync-reviews-forwarding | initial docs set |
| `0237405` | Add a test sheet for time zones, the nightly sync, cancellation reviews and forwarding. | initial docs set |
| `d1fc5f1` | Run the nightly sync from a free GitHub Actions schedule instead of a paid Render cron. | initial docs set |
| `92e6f04` | Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks. | initial docs set |

## 2026-11-29

| Commit | What changed | Docs updated |
|---|---|---|
| `62c3d66` | Add group vs solo trips and a Splitwise-style Trip expenses screen with per-currency balances, partial settle-up, per-person views and a payments log. Share invite links that open in Expo Go. | initial docs set |
| `0ff1e27` | Fix the trip members migration on sqlite: convert space and user ids to UUIDs when backfilling owners. | initial docs set |
| `ca2fab3` | Add the shared expense ledger: one trip currency, rate fixed at entry, splits linked to members, balances, suggested settle-up transfers and payments, with a mobile Split costs screen. | initial docs set |
| `10a3593` | Make creating a trip effortless: name-only form, modal dates with approximate month, and Gmail-based trip suggestions. | initial docs set |
| `8a04f3a` | Let users re-open their travel profile questions from Profile. | initial docs set |
| `95d589e` | Add mobile screens for people, invite sharing and joining, shared decisions with voting, and the activity feed, with hub tiles and notification routes. | initial docs set |
| `598ab65` | Add trip invites and shared decisions: invite links, options, one-vote-per-person voting, owner close/reopen/book, and owner reminders for ties and unbooked decisions. | initial docs set |
| `a4d9000` | Record who changed what: audit log for bookings and trip members, with a per-trip activity feed. | initial docs set |
| `6a4372d` | Send push notifications for new booking notes, register phones for push, and add a notification inbox. | initial docs set |
| `2219076` | Catch missed booking emails and let users add unfiled bookings to the itinerary in one tap. | initial docs set |

## 2026-11-28

| Commit | What changed | Docs updated |
|---|---|---|
| `ddc7ca4` | Trim stray spaces and line breaks from settings so a pasted Google client ID still works. | initial docs set |
| `4694dea` | Keep the sign-in token fresh and stop a crash when first requests race to create the user. | initial docs set |
| `735bd6a` | Fix Google sign-in in Expo Go, keep the keyboard off the sign-in fields, add EAS updates. | initial docs set |
| `9a48369` | Refuse unsafe production settings and point the app at the Render API. | initial docs set |
| `8161cca` | Add trip members and roles, booking identity fields and onboarding profile. | initial docs set |

## 2026-11-25

| Commit | What changed | Docs updated |
|---|---|---|
| `9482baa` | Connect several Gmail inboxes, fix gallery photos in Memories, use the traveller's local date. | initial docs set |

## 2026-11-24

| Commit | What changed | Docs updated |
|---|---|---|
| `d719058` | Fix bugs found in a full sanity pass and add an end-to-end test of every module. | initial docs set |
| `fca77a7` | Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos. | initial docs set |

## 2026-11-23

| Commit | What changed | Docs updated |
|---|---|---|
| `3daa776` | Prepare Travel OS for a hosted launch with real sign-in and trip coverage. | initial docs set |

## 2026-11-12

| Commit | What changed | Docs updated |
|---|---|---|
| `a354592` | Use the Expo dev host for the API so the phone follows the current Wi-Fi. | initial docs set |

## 2026-11-10

| Commit | What changed | Docs updated |
|---|---|---|
| `0e99b1b` | Add Travel OS with Gmail booking import and typed booking details. | initial docs set |
