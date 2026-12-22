# Travel OS mobile app (apps/mobile)

> **2026-12-08 profile rebuild:** profile has no travel-profile card or onboarding. New screens: `details`, `currency`, `units`, `export-calendar`, `connections`; removed: `onboarding`, `tour`, `settings`. Tools takes `?part=`. Decision form limits days to the chosen city's nights.

This page describes the Expo / React Native app in `apps/mobile`, based only on the code at the commit named at the bottom. Where the code did not settle a detail, it is marked **Unclear** or **Not verified**. No secrets or IDs are recorded here; settings are named, not valued.

## App icon, splash and logo

The brand files are the designer's final logo set (ring-and-spark mark with the lowercase "vyago" wordmark, light and dark versions), cut into app assets in `assets/images/`:

- **iOS icon:** `ios.icon` has `light` (`icon.png`: teal ground, cream ring, coral spark) and `dark` (`icon-dark.png`: near-black ground, mint ring, salmon spark). Both are full-bleed 1024 px squares; iOS rounds the corners. No tinted variant yet.
- **Android adaptive icon:** teal `android-icon-background.png`, the cream-and-coral mark alone in `android-icon-foreground.png` (inside the safe zone), and a black `android-icon-monochrome.png` for themed icons.
- **Splash:** the stacked lockup (mark above the wordmark), `splash-icon.png` on cream `#F5F5ED` and `splash-icon-dark.png` on `#101513` in dark mode, 200 px wide.
- **Sign-in screen:** the horizontal lockup from `assets/images/brand/lockup-light.png` or `lockup-dark.png`, picked by `useScheme()`, 180 px wide (replaces the old "Vyago" text heading).
- **Web favicon:** `favicon.png` (48 px), the mint ring and salmon spark on a transparent background, the same mark as the website favicon.

`brand/stacked-light.png` and `brand/stacked-dark.png` are there for future screens (about, empty states). `scripts/make-icons.py` draws the old placeholder icon; do not run it, it would overwrite the real artwork.

## Motion

`components/motion.tsx` exports `duration` (instant 100, quick 160, base 240, slow 360, moment 600, reduced 120 ms) and `curve` (decelerate, accelerate, standard, pop) from the K2 spec. Appear and FadePanel use them (FadePanel slides 24 px). The skeleton shimmer is a 1.4 s linear left-to-right sweep. With Reduce Motion on there is no slide, stagger or shimmer, only a 120 ms cross-fade. `TallyBar` animates vote bars on the decisions screen (standard curve, leader coral). Not yet built: the AI button breathing, confirmed-to-booked ring pulse, vault unlock animation and haptics.

## Design tokens

`components/ui.tsx` `theme` follows the design system v2 (K1): ink `#1C342F`, muted `#566962`, line `#E3E3D6`, mint `#DFEAE3`, coral `#FF8A65`, coral deep `#B8391A` (danger), blush `#FFF0EA`, forest `#243B36`, sage `#90B9A5`. White on coral fails AA (about 2.3:1), so labels on coral use ink (Plan a day, Confirm, the new-trip plus).

## 1. Overview

- Framework: Expo SDK 58 (`expo ~58.0.26`), React 19.3, React Native 0.88, `expo-router ~58.0.32` with typed routes on, TypeScript ~6.0 in strict mode. Path alias `@/*` maps to the `apps/mobile` root.
- Web is supported through `react-native-web` (Metro bundler, single-page output), but the map and some native features are placeholders or no-ops there (see section 8).
- Routes live in `apps/mobile/app/` (not `src/app/`; see section 15).
- The app talks to the Travel OS API under `/api/v1` with a Bearer token. Sign-in is Supabase; a developer email-only login exists for local work.
- Light mode only (`userInterfaceStyle: light`).

## 2. Conventions from `apps/mobile/CLAUDE.md` and `AGENTS.md`

`CLAUDE.md` contains only an include of `AGENTS.md`. `AGENTS.md` is the standard Expo template. It sets these rules:

- Do not trust memory for Expo APIs. Check the installed Expo major version (58) and read the matching docs (`docs.expo.dev/versions/v58.0.0/`, `docs.expo.dev/llms.txt`).
- Install packages with `npx expo install` (use `bunx` if a `bun.lock` exists).
- Use Expo Router for all navigation. Keep non-route code outside the routes directory.
- Use EAS for build, submit and update, run as `npx eas-cli@latest` (or `bunx eas-cli`).
- Do not hand-edit `ios/` or `android/` (Continuous Native Generation). Configure native behaviour in `app.json` and config plugins.
- Expo Go only bundles some native modules. A library with its own native code needs a development build.
- Prefer Expo modules.
- Run lint and type-check before calling a task done (commands in section 14).

## 3. Navigation structure

The root layout is `app/_layout.tsx`. It wraps everything in `SafeAreaProvider` and `SessionProvider` on a paper-coloured background, loads the SpaceMono font and holds the splash screen until the font is ready.

Stack options: paper header with no shadow, serif 18pt title, `slide_from_right` for 280 ms, swipe-back gestures on (full-screen gesture on iOS).

Presentation per screen:

| Screen | Presentation |
|---|---|
| `(tabs)`, `sign-in`, `auth-callback`, `spaces/[id]`, `map` | header hidden |
| `new-space`, `new-booking`, `import-confirmation` | modal, slides from bottom |
| `add-journey`, `add-stay`, `invite/[token]`, `join` | modal |
| `document/[id]` | full-screen modal, header hidden |
| `onboarding` | header hidden (full-screen teal flow) |
| others | titled headers (Notifications, Expenses, Trip expenses, Bookings, Merge spaces, Living, Booking) |

Tab bar (`app/(tabs)/_layout.tsx`): five tabs. Home (house icon), Discover (magnifier), a centre Companion tab (sparkles in a 56 px clay circle, no title), Spaces (briefcase; screen title and accessibility label stay "Travel Spaces"), Profile (person). Active tint is moss green, inactive is muted grey. White bar, 88 high on iOS and 64 elsewhere. Icons are `SymbolView` with a spring scale that respects the reduced-motion setting. The Companion tab is hidden when AI is off (`useAiEnabled()` from `lib/aiEnabled.ts`).

Other app-level files:

- `app/+html.tsx`: web-only HTML shell (viewport meta, scroll-view style reset, hidden body overflow, `#f3efe6` background).
- `app/+not-found.tsx`: not-found screen built from the app's own components, with a button to `/`.

### 3.1 Tab screens

All API paths below are under `/api/v1`.

| Route | File | Purpose | Main API calls |
|---|---|---|---|
| `/` (Home) | `app/(tabs)/index.tsx` | Dashboard: the trip hero falls back to the dashboard's place photo, with its credit, when the trip has no photo of its own (uncommitted, after 769761a). A trip's name shows once (when the heading is already the trip, the situation card shows only its status). The heading is the trip switcher (trip name with a down arrow, with more than one trip; shared with Discover through `lib/currentTrip.ts`), situation panel, reminders strip, bell to notifications, shortcuts, current trip, booking sections that open `/trip-bookings` (Travel first, covering every travel kind; with one travel booking the tile shows its kind and route). Also schedules local reminder notifications and runs a throttled background photo sync for the current trip. | `GET /dashboard[?travel_space_id=]` (cached as `home:<token>:<trip id or now>`), `GET /travel-spaces`, `GET /reminders`, `GET /preferences` |
| `/discover` | `app/(tabs)/discover.tsx` | Provider inventory search and saved listings. Switching tabs shows the `SlowSearch` screen until the new tab's results arrive. A top-right bookmark (with a count) opens the **Saved for {place}** sheet: open or remove each saved item. Flight results show the airline logo and open `/discover/flight`. The trip is shared with Home (`lib/currentTrip.ts`). A search that takes over a second shows the animated `SlowSearch` screen. The open-nights button lists only the selected trip's nights. Under the title, the trip name with a down arrow (upcoming trips or Anywhere) and, for a trip with several cities, the city beside it (All cities or one); results are grouped by city. Open nights sit behind a top-right bed button with a count badge that opens the "Nights to book" sheet (hidden when nothing is open). With no text typed it searches the next trip's destination; All searches stays, things to do and flights (flights only with a nearest airport) and labels each result; Food, Coworking and Gyms search Google Maps places. Live results show a provider badge, how long ago the price was updated ("Price on the provider" when there is none) and the provider's live-price caveat. A provider that fails gets a line "{Provider} didn't respond, try again." "No results yet" shows only after a search finishes. "Send to trip" opens "Send to which trip?" and passes the provider ids, search query and listing details so the option is price-watched; it confirms "Sent to {trip}". | `GET /travel-spaces`, `GET /saved-listings`, `GET /inventory/search`, `GET /travel-spaces/{id}/coverage`, `POST /saved-listings` (inferred from the save flow), `POST /saved-listings/{id}/open` |
| `/companion` | `app/(tabs)/companion.tsx` | AI Travel Companion chat. Before the first message it shows "Ask me anything about your trip"; trip chips are 44 pt and show which is selected. The assistant proposes an action (add stay, add plan, save place); the user confirms and the app writes it. When AI is off it shows "AI is turned off" with an Open Privacy button. | `POST /ai/chat` (sends message, `conversation_id`, `travel_space_id`; returns reply and optional proposal), `GET /travel-spaces`, then on confirm `POST /stays`, `POST /itinerary/plans`, `POST /saved-places`. The chip "Draft a whole itinerary for me" asks for a tile draft; **Yes, go ahead** (or typing yes) sends `POST /travel-spaces/{id}/planner/push`. |
| `/trips` | `app/(tabs)/trips.tsx` | Travel Spaces page (tab titled "Travel Spaces"): active and archived list, restore, Connect Gmail. The plus button rotates and reveals "Join a Trip with an Invite Link" (opens `/join`) and "Create a New Trip" (opens `/new-space`). | `GET /travel-spaces`, `GET /travel-spaces?archived=true` (cached as `trips:<token>`), `GET /bookings?travel_space_id=`, `GET /itinerary?view=chronological&travel_space_id=`, `POST /travel-spaces/{id}/restore` |
| `/profile` | `app/(tabs)/profile.tsx` | Account, travel profile, notifications toggle, Gmail, forwarding address, import, wallet, tools, data export, account delete (double confirmation). With the share cards flag on, a group with two rows: **Share** ("Trips, badges, Wrapped", opens the Share hub at `/share-card`) and **{year} Wrapped** ("Your year in travel", this year's from 1 December, otherwise last year's, opens `/share-card/wrapped/{year}?entry=profile_wrapped`). | `GET`/`DELETE /users/me`, `GET /users/me/forwarding`, `GET /integrations/gmail`, `GET`/`PUT /preferences`, `GET /users/me/export` (shared through the share sheet) |

### 3.2 Stack screens

| Route | File | Purpose | Main API calls |
|---|---|---|---|
| `/sign-in` | `app/sign-in.tsx` | Sign in, three steps inside `AuthShell` (2026-12-21): welcome (Apple on iOS, Google, "Continue with email", Developer sign-in when the API allows it), email (`BigInput`), then code (`EmailCodeStep`). Steps slide sideways (fade under reduced motion); Back control and Android hardware back return one step. The Apple and Google buttons carry their own logos (`assets/images/google-g.png`), both 22 pt (Apple's symbol uses `Button` `iconSize={22}`). "Email me a code" validates the address, calls the API, then moves to the code step. | `GET /auth/config` (dev-login flag), `POST /auth/email/start`; Apple and Google go through Supabase |
| `/tour` | `app/tour.tsx` | Guided tour of 5 tappable cards after the building screen (best days, flights, plan with AI, Memories example, Gmail booking example); Start exploring opens Home. | `GET /onboarding/preview` |
| `/onboarding` (current, 2026-12-16) | `app/onboarding.tsx`, `components/onboarding/FlightMap.tsx` (animated dotted world map with the route, progress bar and "trip so far" pills), `components/onboarding/parts.tsx` (Rise, Ask, OptionCard, PlaceTile, StopSlider, Counter, BuildStep, AlertPreview, Note), `lib/geo.ts` | One route with a step machine: dream, home, party, style, taste, building, payoff, dates, notify. Redirected to from `_layout.tsx` when `onboarding_done` is false and the profile is incomplete. Home shows the logo lockup. The older description of this row follows. | `GET`/`PUT /preferences`, `GET /onboarding/preview`, `POST /travel-spaces`, planner push, `POST /onboarding/events` |
| `/onboarding` (older) | `app/onboarding.tsx` | 6 animated single-question first-run steps: home, passport, who you travel with, budget, currency, interests (home country, city and airport are dependent dropdowns; teal, coral progress bar, Back, Skip, Continue), each answer saved immediately with the step number for resume; ends with Setting up and You are set screens. `?part=more` (from Profile's "Finish your profile (N)") runs only the other questions, without touching the resume point. Tokens: teal #176B61, coral #FF8A65, cream #F5F5ED. Home country and passport are needed for `onboarding_complete`. Can be skipped until the app is closed. Profile shows a summary card with Edit that reopens it. | `GET`/`PUT /preferences` |
| `/memories/story/[id]` | `app/memories/story/[id].tsx` | Trip story: a Moments / Film switch and a who-picker (Everyone or one person's point of view). Moments lists each moment with cover, day, photo count and who shared. Film plays the storyboard as a slideshow with play, pause and restart; free shows the 20-second teaser with a Vyago mark and an unlock card linking to the paywall; a person's own cut on free shows the 402 message as an upgrade card. Opened from the Memories screen's Moments and film button. No rendered video yet. | `GET /memories/moments`, `GET /memories/film`, `GET /travel-spaces/{id}/members` |
| `/share-card/[id]` | `app/share-card/[id].tsx` | Share card builder for one trip (2026-12-21, d1cc6d9), a full-screen modal with no header. Opened from the Memories screen's **Make a share card** button (`entry=memories`), the trip overflow menu's **Share trip** (`entry=trip_menu`) and the after-trip prompt (`entry=trip_ended`); the entry value is for analytics only. A Trip / Map switch (flag only) picks the object; Map mode adds map templates and loads outlines (2026-12-21, 2889c6b). A **New country** option appears in the Card control only when the trip unlocked a country (2026-12-21, db5a977), and a **Badge** option only when it crossed a milestone tier (2026-12-21, 2f5810c). Redirects to Home when the `SHARE_CARDS` flag is off or there is no trip id. Screen code is in `features/shareCards/screen/ShareScreen.tsx`. Its share row (fd77284, share actions) is **Share · Copy sticker · Instagram Stories · Save to Photos**; Instagram shows only with `EXPO_PUBLIC_META_APP_ID`, on a phone, with Instagram installed. Button rules and Story payloads are in `features/shareCards/shareActions.ts`; native clipboard and Instagram calls are in `shareNative.ts`. | `GET /share-cards/trip/{id}`, `GET /share-cards/map/{id}`, `GET /geo/countries`, `GET /share-cards/trip/{id}/new-countries`, `GET /share-cards/new-country/{code}`, `GET /share-cards/trip/{id}/milestones`, `GET /share-cards/milestone/{kind}`; AsyncStorage for remembered choices and cached outlines |
| `/share-card/wrapped/[year]` | `app/share-card/wrapped/[year].tsx` | Travel Wrapped builder for one year (2026-12-21, 093eed1): the same `ShareScreen` in Wrapped mode, a full-screen modal with no header. Redirects to Home when the flag is off or the year is not an integer from 2000 to 2100. Title "Share Wrapped"; a Wrapped card control (Card 1 to Card 4), template carousel, format and background; stats and object pickers hidden; **Save all 4** saves the four cards of the current template to Photos; sharing stays per card. A 404 shows "No {year} Wrapped yet..." with a Close link. Opened from the Profile row. | `GET /share-cards/wrapped/{year}` |
| `/share-card` | `app/share-card/index.tsx` | Share hub (2026-12-21, Step H, bf3f2ab), title "Share", from Profile › Share. Lists the trips that can become a card (newest first, up to 8, archived left out; drafts marked "Draft"), the countries with a New Country card, the three badges (locked ones greyed and not tappable, with the first tier to reach) and the Wrapped years (up to 5). With no trips: "Your first card is one trip away" with **Add a past trip** (`/new-space`) and **Import from email** (`/gmail`). Redirects to Home when the flag is off. | `GET /share-cards/overview`, `GET /travel-spaces` |
| `/share-card/badge/[kind]` | `app/share-card/badge/[kind].tsx` | Badge card opened from the hub (`entry=profile`), a full-screen modal with no header. Redirects to Home when the flag is off or the kind is empty. | `GET /share-cards/milestone/{kind}` |
| `/share-card/country/[code]` | `app/share-card/country/[code].tsx` | New Country card opened from the hub's country list (`entry=profile`), a full-screen modal with no header. Redirects to Home when the flag is off or the code is not two letters. | `GET /share-cards/new-country/{code}` |
| `/share-card-lab` | `app/share-card-lab.tsx` | Development only: other builds redirect to the tabs. Trip / map / new country / milestone / wrapped toggle (Wrapped has a Card 1 to Card 4 toggle); shows every template of the chosen object in every format for sample trips (`features/shareCards/fixtures.ts`, `mapFixtures.ts`), with background choices and a Slots switch. Wired into the sign-in gate in `_layout.tsx` under `__DEV__`, so it opens signed out. No API calls. Not checked whether it also opens when signed in. | none |
| `/premium` | `app/premium/index.tsx` | The paywall (2026-12-21 rebuild, wireframe A). Opens with the reason it was reached: heading and chip follow the trigger (`paywallContext` in `lib/paywall.ts`). Memory Keeper and Premium cards with a monthly/yearly toggle; Trip Pass tiers Weekend, Week and Month, shown only when opened with `?trip=<id>`. Continue starts a RevenueCat purchase in a development or store build with a key; elsewhere it says plans are not open and charges nothing. Restore purchases (only when billing is ready). Shows the store's localized price from `loadPrices()` in `lib/billing.ts` when there is one, otherwise the launch list price in `listPrices`. Rises in with a short transition; after a purchase it runs the blocked action (`takeContinuation`). Redirects to welcome when already Premium. Since 2026-12-22 it loads the plan first and does not buy if that fails, billing is off or the person already has the plan; Restore says whether it restored, found nothing or failed. | `GET /plan` |
| `/premium/compare` | `app/premium/compare.tsx` | Free vs Premium comparison (wireframe B) with the real limits and video sizes. Picking a plan returns to `/premium` with that plan chosen (`choosePlan`). Choose buttons show only when billing is on. | `GET /plan` |
| `/premium/welcome` | `app/premium/welcome.tsx` | Welcome after a purchase (wireframe C). Then continues the action that was blocked (`openPaywallThen`). If the server has not confirmed the purchase yet, it shows a confirming state and does not run the blocked action. | none |
| `/plan` | `app/plan.tsx` | Plan and usage (wireframe F, 2026-12-21): plan badge and "Paid until" or "No end date" line, animated meters for AI today and this month, drafts, shared storage and active trips against the plan's limits, active Trip Passes, Change plan, Restore purchases and Manage subscription (store settings). Linked from the Profile tab's Plan group. | `GET /plan` |
| `/auth-callback` | `app/auth-callback.tsx` | Landing for `vyago://auth-callback`; redirects to `/`. | none |
| `/join` | `app/join.tsx` | Paste an invite link or code, then replaces to `/invite/{code}`. | none |
| `/invite/[token]` | `app/invite/[token].tsx` | Preview and accept an invite. Says the joiner joins as a viewer. 404 and 410 show friendly messages. On accept, goes to `/spaces/{id}`. | `GET /invites/{code}`, `POST /invites/{code}/accept` |
| `/new-space` | `app/new-space.tsx` | Create a trip in three steps (Where are you starting, Where and when with Domestic or International against the home country, "More than one country?" for international trips and "Going to more than one city?" for all, a searchable list of cities (`CityPlan`, `SearchPicker`, `lib/places.ts`) with nights per city when there are several, fixed dates in one calendar (`DateRangeField`), flexible or open-ended dates and a trip currency, Name it and invite with an optional invite link), or edit one in a single form. Opened from a trip suggestion (params `bookings`, `title`, `place`, `booked_from`, `booked_to`, `headline`) it shows the booking on each step, offers only fixed dates that must include the booking, files the bookings and opens the new trip. | `GET /travel-spaces/preview`, `GET /travel-spaces/{id}`, `POST /travel-spaces` (create), `POST /travel-spaces/{id}/invites`, `POST /bookings/{id}/add-to-itinerary` (from a suggestion), `/travel-spaces/{id}` (edit; method inferred as PATCH, not verified) |
| `/compare/[id]` | `app/compare/[id].tsx` | Compare a decision's options: sort chips, score, tags, Vote for this. | `GET /slots/{id}/compare`, `POST /slots/{id}/vote` |
| `/sync` | `app/sync.tsx` | "Sync paused" / "Waiting to sync": the queue of changes made offline, Try again, Remove, and a no-duplicates note. | none directly (replays queued writes) |
| `/spaces/[id]` | `app/spaces/[id].tsx` | Space hub: calendar, bookings by section, itinerary (tapping a plan or journey row opens a detail sheet with the day's city, Show on map and a Remove button), suggestion links ("<name> has pushed a thing to be decided", opening `/decision/[id]`), picks with a listing that open their hotel/flight/activity page (never a decision) with Open to book and Remove, an "Add to itinerary" sheet (Restaurant via Google Places, Stay, Activity, Flight, each opening Discover on that tab), Booked / Not booked yet on accepted tiles, coverage gaps, move cards ("Travel to {city}", only between different cities), the city on each itinerary row, the city line on each day ("In X", "A → B", "Leaving X", "Next: Y from …"), the Cities card (hidden when the trip has exactly one city), a bell with a count beside ••• that opens "Needs your attention" (TripAlerts: date fixes, email changes, booking clashes, people gaps, plan vs booking conflicts, open nights, missing travel), one-line gap and travel chips in the itinerary, Gmail sync, archive/restore (owner) or leave (non-owners), dismiss prompts. Share cards (flag only, 2026-12-21, Step H, bf3f2ab): the overflow menu gets **Share trip** when the trip has a city stop or a destination, and the After view shows the **Your {title} card is ready** prompt for a trip that ended 1 to 14 days ago (once per trip, dismissed or opened). Uses TripAlerts, TripCitiesBar, SpaceCalendar, SpaceHub, SpacePlaces, StaySearchSheet. | `GET /travel-spaces/{id}`, `/coverage`, `/days`, `/summary` (cached as `space:<id>:<token>`), `GET /bookings?travel_space_id=`, `GET /itinerary?view=chronological`, `GET /integrations/gmail`, `POST /integrations/gmail/sync?travel_space_id=`, `POST /travel-spaces/{id}/archive`, `/restore`, `/leave`, `/prompts/dismiss`, `POST /travel-spaces/{id}/cities/follow-booking`, `GET /travel-spaces/{id}/members`, `DELETE /itinerary/plans/{id}`, `/journeys/{id}`, `/stays/{id}` |
| `/new-booking` | `app/new-booking.tsx` | Add or edit a booking: Type picker (Travel, Stay, Tour or activity, Restaurant, Insurance, Other), a "Travel by" picker for Travel, From and To for bus, train, ferry, cruise and transfer, and one Dates range calendar. On a group trip, "Who is this booking for?" chips (Everyone or each member). Seat fields for flight, train, bus, ferry and cruise: one per traveller on a group trip, else a single Seat that takes several ("L4, U4"). Seats read from an email with nobody named fill the travellers' fields in order. | `POST`/`PATCH /bookings`, `GET /bookings/{id}`, `GET /travel-spaces`, `GET /travel-spaces/{id}/members` |
| `/bookings/[id]` | `app/bookings/[id].tsx` | Booking detail with its sources; kicker "Travel · Bus" for travel kinds; "Edit, change type, status or trip". | `GET`/`DELETE /bookings/{id}` |
| `/trip-bookings` | `app/trip-bookings.tsx` | All bookings of one section (`travel` covers every travel kind), optionally for one trip; travel rows show the kind, route and departure time. | `GET /bookings` (optional `travel_space_id`) |
| `/import-confirmation` | `app/import-confirmation.tsx` | Import a booking: paste text, or pick a PDF, text, `.eml` file or a photo. | `POST /emails/import`, `POST /documents` (multipart, via `uploadDocument`) |
| `/gmail` | `app/gmail.tsx` | Manage connected Gmail inboxes. | `GET /integrations/gmail`, `POST /integrations/gmail/connect` (via `connectGmail` and the in-app browser), `DELETE /integrations/gmail/{id}` |
| `/add-journey` | `app/add-journey.tsx` | Add a flight, train or similar journey. | `POST /journeys` |
| `/add-stay` | `app/add-stay.tsx` | Add a stay: kind, name and a "Nights here" range calendar. | `POST /stays` |
| `/merge-space` | `app/merge-space.tsx` | Merge one trip into another. | `GET /travel-spaces` (including archived), `GET /travel-spaces/{id}`, `POST /travel-spaces/{id}/merge` |
| `/expenses` | `app/expenses.tsx` | Private spending, exchange totals and a trip summary. With no expenses only the list shows "Nothing logged yet"; the By category card shows a muted line. | `GET`/`POST`/`DELETE /living/expenses`, `GET /living/exchange`, `GET /travel-spaces`, `GET /travel-spaces/{id}/summary`, `GET /preferences` (cached as `expenses:<space>:<scope>:<token>`) |
| `/ledger/[id]` | `app/ledger/[id].tsx` | Shared trip expenses, Splitwise style, with settle and undo. Settle up has one tile per person (one line per currency); tapping it lists each amount with Mark paid and Part payment. The New expense sheet offers Group or Personal expense (personal posts to `/living/expenses`, no split). Delete is a `DangerButton` and Undo a `LinkButton`. | `/travel-spaces/{id}/ledger` and other mutation paths under it, plus `/members`. **Not verified:** exact mutation paths and methods. |
| `/living/[id]` | `app/living/[id].tsx` | Living-abroad space: residence permit, budget, recurring costs, events, services, neighbourhoods, expenses, visa logs. | `/living/summary`, `/living/budget`, `/living/events`, `/living/expenses`, `/living/neighbourhoods`, `/living/recurring`, `/living/services`, `/living/permit`, `/living/visa-logs` and `/living/visa-logs/{id}/spans`, `GET /bookings`, `GET /travel-spaces/{id}` |
| `/memories/[id]` | `app/memories/[id].tsx` | Shared trip photos and videos (share all or choose, play videos, save originals to phone) and day notes. | `GET /memories?travel_space_id=`, `GET /memories/storage`, `POST /memories/photos/upload`, `GET /memories/photos/{id}/file`, `DELETE /memories/photos/{id}`, `POST /memories/notes`, `GET /travel-spaces/{id}` |
| `/people/[id]` | `app/people/[id].tsx` | Members, roles, invites, leave the trip. Shares an invite with the system share sheet. | `GET /travel-spaces/{id}/members`, `GET`/`POST /travel-spaces/{id}/invites`, `DELETE /travel-spaces/{id}/invites/{id}`, `PATCH`/`DELETE /travel-spaces/{id}/members/{userId}`, leave under `/travel-spaces/{id}/leave` (method **not verified**) |
| `/planner/[id]` | `app/planner/[id].tsx` | Plan with AI: request, check the brief (with a Cities row when there are several), draft proposals and save the city plan. When AI is off it shows "AI is turned off" with an Open Privacy button. | `POST /planner/brief`, `POST /travel-spaces/{id}/planner/draft` |
| (none) | `lib/report.ts` | Global error handler reports uncaught errors (max 5 a session) once signed in. | `POST /client-errors` |
| `/decision/[id]` | `app/decision/[id].tsx` | One decision: options with votes, owner Confirm choice / Reopen, tie and waiting banners, booking picker with split switch, Booked and Expense cards, state trail. | `GET /slots/{id}`, `/members`, `POST /slots/{id}/vote`, `/close`, `/reopen`, `/confirm-booking`, `GET /slots/{id}/bookable`, `DELETE /slots/{id}` |
| `/decision/new` | `app/decision/new.tsx` | Make a decision (with param `edit=<slot id>` it edits that decision, type locked, saving with `PATCH /slots/{id}`): needs trip dates (else a Set trip dates button); type, title, then a check-in/check-out range for Stays (`DateRangeField`, limited to the trip, shows nights), a day (`DateField`) for other kinds, and a required time (`TimeField`) for Activities and Restaurants; then Add stays to Discover. | `GET /travel-spaces/{id}`, `POST /travel-spaces/{id}/slots` |
| `/decisions/[id]` | `app/decisions/[id].tsx` | The trip's decisions grouped by type with state chips (Proposed, N of M voted, Voted, Confirmed, Not booked, Booked + ref), Make a decision, owner nudge, owner-only **Clear all decisions** (confirm first), return-loop cards. | `GET /travel-spaces/{id}/slots`, `/members`, `GET /return-loop`, `DELETE /travel-spaces/{id}/slots` |
| `/activity/[id]` | `app/activity/[id].tsx` | Activity feed for a trip, grouped under day headers (Today, Yesterday, then dates) with compact rows. | `GET /travel-spaces/{id}/activity` |
| `/map` | `app/map.tsx` | Native map of the trip's itinerary as numbered pins joined by road routes (dashed line where none), plus saved places and photos, with a list in visiting order; auto-pins addresses on open; tap a pin then Open for the booking. Uses `lib/route.ts` (OSRM). | `GET /map/points`, `GET /travel-spaces`, `PATCH /bookings/{id}`, `PATCH /itinerary-items/{id}/location`, `PATCH /saved-places/{id}/location`, router.project-osrm.org |
| `/wallet` | `app/wallet.tsx` | Emergency wallet, locked until Face ID/passcode, 60 s unlocked window: documents, contacts, visa logs. | `GET`/`POST /wallet/documents`, `GET`/`POST /wallet/contacts`, `GET /living/visa-logs`, `POST /wallet/documents/upload` (via `uploadWalletFile`); cached as `wallet:<token>` |
| `/privacy`, `/privacy/retention`, `/privacy/accounts`, `/privacy/data`, `/privacy/log` | `app/privacy/*.tsx` | Privacy and data hub, retention and delete-all, connected accounts, export and delete, access log. | `GET`/`PUT /preferences`, `GET`/`PUT /wallet/retention`, `DELETE /wallet/documents`, `GET /users/me/access-log`, `GET /users/me/forwarding`, `/integrations/gmail`, `GET /users/me/export`, `DELETE /users/me` |
| `/privacy/shared-links` | `app/privacy/shared-links.tsx` | Shared links (flag only): the public share links the person has made, with a thumbnail and title each. Stop sharing asks first, then revokes the link. Empty, loading and error states; pull to refresh. Redirects to Privacy when the flag is off. | `GET /share-links`, `DELETE /share-links/{shareId}` |
| `/document/share/[id]` | `app/document/share/[id].tsx` | Owner picks which trip companions can open a document. | `GET /wallet/companions`, `GET`/`PUT`/`DELETE /wallet/documents/{id}/grants[/{user}]` |
| `/document/[id]` | `app/document/[id].tsx` | Biometric-locked. Full-screen document viewer that works offline through a local copy; shareable with `expo-sharing`. | `GET /wallet/documents/{id}/reference`, `GET /wallet/documents`, `GET /wallet/documents/{id}/file`, `DELETE /wallet/documents/{id}` |
| `/tools` | `app/tools.tsx` | Packing list, trip budget, currency convert, settlement, world clocks. "To pack" and "Documents to bring" appear only when they have items; otherwise an empty state. | `/packing`, `/trip-budgets`, `/fx/convert`, `/living/exchange`, `/settlement`, `GET /bookings`, `GET /travel-spaces`, `GET /preferences` (cached as `tools-trips:<token>` and `tools:<space>:<token>`) |
| `/notifications` | `app/notifications.tsx` | Notification inbox with All, Votes, Bookings, Money chips, Today and Earlier headings, an SF Symbol per type, a "Nothing new" empty state, Mark all read. Tapping an item routes by type (section 11). | `GET /notifications?group=`, `POST /notifications/{id}/read`, `POST /notifications/read-all` |
| `/notification-settings` | `app/notification-settings.tsx` | Per-trip topic switches and quiet hours; "Turn on notifications on this phone" (opens `/notify-prime`) while the phone has not been asked. | `GET`/`PUT /travel-spaces/{id}/notification-settings`, `PUT /preferences` |
| `/notify-prime` | `app/notify-prime.tsx` | Modal priming screen before the system notification prompt: three reasons, "Turn on notifications" and "Not now". Pushed after the first trip is created when `pushNotAskedYet()`. | `PUT /preferences` (`notifications_enabled`), `POST /push-tokens` |
| `/settings` | `app/settings.tsx` | Language, currency, time zone, units, look, price source, calendar export. A **Labs** card ("Free place photos") shows only on an iOS 18+ build that includes the `apple-place-card` module. | `GET`/`PUT /preferences`, `GET /travel-spaces/{id}/calendar.ics` |
| `/place-card-lab` | `app/place-card-lab.tsx` | Development only: other builds redirect to Home. Prototype, titled "Free place photos": searches Apple Maps (sample chips such as "Restaurants in Ubud", "Temples in Ubud", "Cafes in Shibuya"). Picking a result shows a card with a horizontal photo strip from Wikimedia Commons (photos within 150 m, with author and licence; tap opens the Commons page) and the business website's share image, plus **Look Around** (Apple street-level imagery as a sheet; says so when Apple has none) and **Apple card** (Apple's place card). Free, no key; iOS 18+ development or store build only (not Expo Go, not Android). Uses `lib/free-place-photos.ts` and the local module `modules/apple-place-card`. Development builds can open it signed out via `vyago://place-card-lab` (`_layout.tsx` bypasses the sign-in gate for this route under `__DEV__` only). Findings: Apple's card has no photos; Wikimedia suits sights, not single cafés; Look Around works in Tokyo, not in Ubud (see `docs/DISCOVER_COSTS.md` §4.2). | Wikimedia Commons API, the place's website (both from the device) |
| `/discover/flight` | `app/discover/flight.tsx` | Flight detail: back, route title, bookmark save; airline logo, name and flight number; Direct/stops, low-cost and price-label tags; Outbound and Return legs (local times with +1, your own time, airport name and city, flight time, "Connection airports are listed on the provider"); total time; price per person and for all travellers with fare type and freshness; Good to know (baggage, stops, times); Book it (the fare's provider, then other flight sites); footer with price, Suggest to a trip and View. | `POST`/`DELETE /saved-listings`, `POST /travel-spaces/{id}/suggest` |
| `/discover/listing` | `app/discover/listing.tsx` | Listing detail: photo strip (the stored free photo first, with a credit line linked to its Commons page; Google photos only when there is no stored photo) with back and bookmark, rating, address, tags, description, room types, a map icon beside the name and a View on map button, "Not verified as bookable", footer with price, Suggest to a trip and View on provider. For places, up to 4 Google photos with credit and "See photos on Google" (in-app browser). For a live-rates hotel, `components/discover/StayDetails.tsx` adds the hotel's photos, description, check-in and check-out, Rooms (photos, size, beds, amenities, each rate with price in your currency, the charged amount when converted, board, cancellation and perks, Book this room, which opens that room's own checkout when one exists), Book on another site (Booking.com, Expedia, Hotels.com, Agoda, Google Maps), What guests say, Reviews, Facilities and Good to know; the footer shows the cheapest rate, nights and "Book on {site} ↗". No provider name is shown for hotels. Booking links open through `lib/openOutside.ts`: the link is handed to the phone, so the site's app opens if installed, else the browser (falling back to the in-app browser). | `GET /stays/{hotel_id}`, `GET /places/photos`, `POST`/`DELETE /saved-listings`, `POST /travel-spaces/{id}/suggest` |
| `/discover/map` | `app/discover/map.tsx` | Results map: price pins. From the list it opens with nothing picked (browse and tap a price); from a stay's own "View on map" it zooms to that stay. The picked stay's card has a close button (a tap on the map also closes it), which goes back to the view before it. After the user moves the map, **Search this area** searches live stays inside the visible map (`GET /inventory/search` with `latitude`, `longitude`, `radius`) and replaces the pins, with nothing picked; a card for the picked one with walk and drive times (Apple directions via `appleEta`, else estimates) and a scooter estimate, from you or the centre; Directions (Apple Maps) and Open on Google Maps leave the app. | none |
| `/discover/compare` | `app/discover/compare.tsx` | Compare: the listing you opened, other live prices by best match, lowest price or free cancellation, then "Search on" provider cards. | `POST /travel-spaces/{id}/suggest` |
| `/discover/providers` | `app/discover/providers.tsx` | Every provider site for the search, one row each with its disclosure. | none |
| `/username` | `app/username.tsx` | Edit username and who can find you. | `PATCH /users/me`, `GET /users/username-check` |

The file names above follow the route names; the `File` column gives the expected path for each route. **Unclear:** file extensions and exact file names were taken from the route list, not re-listed after this summary, so confirm with `ls apps/mobile/app` if a path looks off.

## 4. Shared components (`apps/mobile/components`)

| Component | What it does |
|---|---|
| `tokens.ts` | Design tokens (UI/UX plan): `theme` colours (including `onAccent`, `mossSoft`, `coralSoft`, positive, negative and warning pairs, `scrim`, and `viewer`, `viewerText`, `viewerMeta` for the always-dark viewers), `tints` for icon tiles, `type` scale (nothing under 12 pt), `space`, `radius`, `elevation`. Screens use these instead of hex values. |
| `ExpenseSheet.tsx` | The trip ledger's add and edit sheet: what, amount, currency, date, category chips, Paid by, split tabs (Equally, %, Amounts, Shares). |
| `SwipeRow.tsx` | Row with swipe left to delete and swipe right to edit; the same actions are also in the row's menu, and web renders no swipe. Used on ledger expenses. |
| `ui.tsx` | The theme object, serif font stack and primitives: `Screen` (scroll view with keyboard handling, pull-to-refresh, optional safe top, optional `compactTitle` that fades in under the status bar after scrolling, and tap-active-tab-to-top), `DangerButton` (optional `holdToConfirm`: hold about 0.8 s with a fill and a success haptic; a short tap shows "Press and hold to confirm"; used for removing an itinerary plan or journey in place of the dialog; screen readers get a normal activate action), `Title`, `Muted`, `Card`, `Field`, `Button` (tones, busy state, optional `iconSize` to size a symbol icon, used to match Apple's logo to Google's 22 pt image), `ErrorNote`, `Chip`, `Empty` (optional icon tile and one action button), `DangerButton` (destructive actions), `LinkButton` (text-only), `IconTile`, `ChipRow`, `ListRow`, `RowGroup`, `SwitchRow` (springy `BouncySwitch`), `Button` `disabledReason` (a line under a disabled button saying why), `Button` `tone="quiet"` and `icon`, `Badge` (moss, danger, clay or muted), `timeAgo(iso)` ("5 min ago"), `labelize`. |
| `motion.tsx` | `useReducedMotion`, `PressableScale`, `Appear`, `FadePanel`, `SkeletonBlock`, `SkeletonList`, `SharedTitle`, `RiseNote` (error notes rise in; they no longer shake), `Toast`. |
| `Sheet.tsx` | Modal bottom sheet. |
| `Dropdown.tsx` | `Dropdown`: a select that opens a menu anchored under it. Styles: `box` (caption, current choice, chevron), `title` (the screen heading with a down arrow; Home's trip) and `link` (text with a down arrow; Discover's trip and city). |
| `Pickers.tsx` | `CurrencyPicker`, `ChoicePicker`, `TimeZonePicker`. |
| `DateField.tsx` | `isoDate`, `dateFromIso`, `DateField` (uses `@react-native-community/datetimepicker`). |
| `auth/AuthShell.tsx` | Shared frame for sign-in steps (2026-12-21): `FlightMap` world header (optional Vyago lockup and progress), rounded paper panel, keyboard avoidance, keyed slide transitions (`step` and `direction`; fade under reduced motion) and an optional pinned footer. Also used by `AccountDetails`. |
| `auth/BigInput.tsx` | Large labelled one-question input (2026-12-21): icon, roomy text, focus highlight, and a checkmark that pops in when `valid`. Passes autofill hints through. Used by sign-in and `AccountDetails`. |
| `EmailCodeStep.tsx` | Code step of email sign-in (2026-12-21; 2026-12-22: the Paste code button and `expo-clipboard` use were removed, and a paste fills all six boxes through `lib/otpCode.ts`), in the onboarding "Ask" header style, with an iOS "Open Mail" button: "Check your email", six code boxes over a hidden input, auto-submit on the sixth digit. Phases: checking (the Vyago mark with three dots orbiting, shown at least about 1.1 s), success (green burst, haptic, about 1.5 s, then the session is created and onboarding follows), error (red shake, message, boxes clear, refocus). Resend after a 45 s countdown (`POST /auth/email/start`); the dev hint shows `dev_code` when the API returns one; "back" returns to the email field. Respects reduced motion with shorter timings. Calls `POST /auth/email/verify`. |
| `AccountEditor.tsx` | Edit name and username with a live availability check (`GET /users/username-check`, then update on `/users/me`). When the sign-in email is missing or hidden by Apple, an optional contact email field is shown. |
| `AccountDetails.tsx` | "Finish your account" gate (2026-12-17; one question per step since 2026-12-21: name, then email if needed, then username if needed, with step dots, Back, sliding steps in `AuthShell`, a "Continue" or "Start planning" footer). Shown by the root layout when the signed-in person lacks a name, username or email; asks for first and last name when unknown, email when required or optional (Apple relay), and a username with a live check (`UsernameStatus.tsx`, `lib/useUsernameCheck.ts`). Saves in one `PATCH /users/me` at the end, then onboarding follows. "Use a different account" signs out. Rules in `lib/accountDetails.ts` (tests in `lib/accountDetails.test.mjs`); Apple's first-sign-in name is kept by `lib/appleName.ts` until saved. |
| `TravelProfile.tsx` | Travel profile fields (language, time zone override, budget, interests, food, stays, accessibility), saved one at a time with `PUT /preferences`. Exports `LANGUAGES`. |
| `ReturnLoop.tsx` | "Did you book?" and "This is the booking for X" cards (Home and Decisions) with a split switch: `GET /return-loop`, `POST /slots/{id}/confirm-booking`, `/options/{id}/not-booked`. |
| `BookingReviews.tsx` | Cancellation and change reviews: `GET /reviews`, `POST /reviews/{id}/apply`, `/match`, `/keep`, `GET /bookings`. |
| `PendingBookings.tsx` | Bookings waiting for review: `GET /bookings/pending`. Shows "For N of M people" with a note when another booking is needed, and an "Add for everyone on the trip" button. |
| `OfflineBanner.tsx` | Home banner when the phone is offline or changes are queued; opens `/sync`. |
| `TripSuggestions.tsx` | Trips suggested from email: `GET /trips/suggestions`, `POST /integrations/gmail/sync`. "Yes, create it" asks for a name, then opens `/new-space` with the bookings. |
| `ForwardingCard.tsx` | Personal forwarding address: `GET /users/me/forwarding`, `POST /users/me/forwarding/rotate`, approve or block senders at `/users/me/forwarding/senders/{id}/{verdict}`, delete senders. |
| `HomeSituation.tsx` | Situation cards on Home: at home, planning, on holiday, living abroad, paused, just back. |
| `paywall/parts.tsx` | Paywall pieces (2026-12-21): rise-in, segmented toggle, choice cards, CTA, benefits, usage meters, price shimmer, arrival badge. |
| `paywall/moments.tsx` | Limit moments and nudges (2026-12-21): `AiLimitCard`, `AiResting`, `DraftLimitSheet`, `TripLimitSheet`, `StorageFullSheet`, `VideoTooLargeSheet`, `UnlockFilmBar`, `NudgeChip`, `StorageBar`, `AfterTripCard`, `FillBar`. See [Premium and costs](features/premium-and-costs.md#limit-moments-nudges-and-the-resting-state-2026-12-21-uncommitted). |
| `TripCitiesBar.tsx` | The "Cities" card above the itinerary ("Goa 3n · Mumbai 2n" from `/days` stops; names only when nights are not set) and its editor sheet: booked cities read only, the plan for the whole trip in `CityPlan` (booked cities stay in it). `GET`/`PUT /travel-spaces/{id}/cities`. |
| `BookingChecks.tsx` | Booking checks above the itinerary from `/days`: "There's a conflict in bookings" (one booking says Munich, another Berlin, same night; Open each) and people gaps ("Cy has no stay": Add Cy to the booking via `PATCH /bookings/{id}` `traveller_ids`, Add a booking, or Not needed via `POST /travel-spaces/{id}/prompts/dismiss` kind `people`). |
| `TripConflicts.tsx` | "There's a conflict" alert for each run of nights where a booked stay is in another city than the plan, and the "Which is right?" sheet: as booked (`POST /travel-spaces/{id}/cities/follow-booking`, then reload) or as planned (the booking needs changing; Open the booking). |
| `CityPlan.tsx` | Ordered city list with ↑, − nights +, ✕ and "+ Add a city" (cities of the given countries or a typed name), or a single city picker. Exports `PlanStop`, `shownNights`, `planLine`. |
| `DateRangeField.tsx` | Start and end dates in one calendar sheet (2026-12-21: opens on the current month, rings today, **Today** link when on another month): first tap the start, second tap the end, a tap before the start starts again. Used for every start-and-end pair (trip dates, booking dates, your own stay); `minNights` keeps a stay's end after its start, `firstPrompt` sets the first instruction. Exports `nightsBetween`. |
| `SearchPicker.tsx` | `SearchPicker` (full-screen searchable list, optional "Use “…”" row for a typed name) and `PickerField`. |
| `FixDates.tsx` | (Saves through `lib/tripDates.ts` `patchTrip`, which asks before clearing an itinerary on a date change, 2026-12-21.) "A booking falls outside this trip" card with a one-tap "Extend to …", shown on the trip page to the owner. Never shrinks the trip. Reappears fresh whenever a booking's dates or status change, so an old "Extend to …" never lingers. |
| `BookingPicker.tsx` | List of the trip's bookings to link to a decision (replaces pasting an id). |
| `TileDecision.tsx` | `TileCard` (compact and full Discover tile for a decision, with suggester, day, message, status and actions) and `useTileDecisions` (role, busy state, accept/decline/remove actions). |
| `SpaceHub.tsx` | Trip hub: hero line with the status and a trip type pill (Group trip / Solo trip, plus the trip kind), Add booking and Import, at most six tiles (Money first: the ledger on a group trip, the spending overview on a solo trip) and a "More" row that opens a "More for this trip" sheet with the rest. The ••• sheet shows edit, Merge and Archive/Restore to the owner; other members get a single "Leave trip" (`canLeave`, `onLeave`). The planner tile is hidden when AI is off. `alerts`/`onAlerts` show the trip's alert bell beside •••. Exports `SpaceSummary`. |
| `SpaceCalendar.tsx` | Calendar of a space (starts at today's month when the trip is within a year ahead): nights coloured by stay status, plan dots, each month's cities and a short city name on arrival days (`stops` from `GET /travel-spaces/{id}/days`). |
| `SpacePlaces.tsx` | Saved places and plans: `GET`/`POST`/`DELETE /saved-places`, `POST /itinerary/plans`. |
| `StaySearchSheet.tsx` | Stay search for a space: `GET /travel-spaces/{id}/stay-search`; opens provider links. |
| `FlightCard.tsx` | Boarding-pass style flight card. |
| `StayCard.tsx` | Stay card. |
| `MoneyRow.tsx` | Money line with confirm-to-delete; the delete control is a 44×44 trash button with an accessibility label. |
| `discover/parts.tsx`, `discover/sheets.tsx`, `discover/useSuggest.tsx` | Discover pieces: photo strip with a credit line under the photo (`PhotoCarousel` `credit`), stars and tags; dates, party, filter and suggest sheets; the suggest-to-a-trip flow. |
| `discover/SlowSearch.tsx` | `useSlow` (true once a load passes one second) and the animated loading screen used by Discover and the hotel's rooms; respects reduced motion. |
| `discover/StyledMap.tsx` | Map with price pins for Discover; `onArea` reports where the map settled and whether the user moved it. Uses Google's map only in builds made with a Google Maps key and never in Expo Go (which has no Google Maps on iOS); otherwise Apple Maps. Google's map with the app's light and dark styles when the build has a Google Maps iOS key (`extra.googleMaps`), otherwise Apple Maps. `StyledMap.web.tsx` is a stub. |
| `TripMap.tsx` | `react-native-maps` map. Exports `MapPoint`, `TripMapHandle`, `pinColor`. |
| `TripMap.web.tsx` | Web placeholder: "The map opens in the iPhone and Android app." |
| `theme.tsx` | `ThemeProvider`, `useScheme()` and `createStyles()` for light and dark mode (section 6). |
| `Themed.tsx`, `useColorScheme.ts`, `useColorScheme.web.ts`, `constants/Colors.ts` | Leftover Expo template files with the template palette. `Themed` is no longer used by any screen. |

## 5. `lib/` modules and how they fit together

| Module | What it does |
|---|---|
| `api.ts` | The only HTTP client. `apiBase()` picks the API address: the `EXPO_PUBLIC_API_URL` setting first; otherwise the Expo Go host (`Constants.expoConfig.hostUri`) on port 8002; otherwise `http://127.0.0.1:8002`. `api<T>(path, {method, token, body})` sends a Bearer token, an `Accept` header and an `X-Timezone` header from the device. Defaults to GET without a body and POST with one; 204 returns nothing; a network failure becomes `ApiError(0, "Travel OS is unreachable...")`. FastAPI validation errors are turned into readable sentences. `normalizeAmounts` accepts "24,50" and "1 000" for the `amount` and `price_amount` keys. Also exports `apiUrl`, `ApiError`, `uploadDocument` (multipart to `/documents`), `optionalDate`, `optionalDateTime`. |
| `session.tsx` | `SessionProvider` and `useSession`: `ready`, `token`, `user`, `signIn` (developer login), `realAuth`, `signOut`, `refreshUser`. The developer token is kept in SecureStore (localStorage on web) under the key `travelos.token`. With Supabase configured, it reads the session, listens for auth changes, and calls `GET /users/me`; a sign-out event clears state, including the picked trip. A 409 from `/users/me` signs the person out and sets `refused`, the reason shown on the sign-in screen. At start-up a stored token is dropped only when `/users/me` answers 401; being offline does not sign the person out (2026-12-22). |
| `supabase.ts` | Builds the Supabase client from `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. The client is `null` when either is missing. Uses AsyncStorage on native, auto token refresh, persisted session and the PKCE flow. Token refresh starts and stops with the app's foreground state. |
| `cache.ts` | `loadCached(key, load)`: tries the network first, saves the result to AsyncStorage, and on failure returns the saved copy (otherwise rethrows). A 401 or 403 is always rethrown, so a refused account never sees saved data. |
| `push.ts` | Sets the notification handler (banner and list, no sound or badge). `registerForPush(token, enabled, ask = false)` asks for permission only when `ask` is true (the priming screen); at launch it registers only if permission was already granted. Uses the EAS project setting, gets the Expo push token and posts it to `POST /push-tokens`; returns whether push is allowed. `pushNotAskedYet()` is true while the system prompt is still unused. Never throws; does nothing on web. |
| `notify.ts` | `scheduleReminderNotes`: schedules a local notification at 09:00 on each reminder date, de-duplicated through the AsyncStorage key `scheduled-reminders`; past dates are skipped. |
| `geo.ts` | Onboarding map maths: `MAP_ASPECT`, `project()` and `locate(name, country)`. The projection must match `scripts/make-world-dots.py`, which draws `assets/images/world-dots.png` (needs Pillow). |
| `invite.ts` | `inviteMessage(code, name)`: builds the share text with `Linking.createURL('invite/<code>')` and repeats the code for the Join screen. |
| `PassportPrompt.tsx` | Trip-screen card asking for the passport country until one is saved. |
| `onboarding.ts` | In-memory "skipped this launch" flag, welcome-seen flag and the dream preview hand-off. |
| `gmail.ts` | `loadGmail`, `connectGmail` (`POST /integrations/gmail/connect` with a return link from `Linking.createURL('/gmail')`, then `WebBrowser.openAuthSessionAsync`), `accountName`. |
| `photoSync.ts` | Photo window, permission and place names; home's quiet metadata sync (section 10). |
| `VideoPlayer.tsx` (components) | `TripVideo`: plays a trip video with `expo-video` from a presigned link, API route as fallback. |
| `photoShare.ts` | Lists trip gallery photos, uploads originals with a preview (videos go straight to R2 via a presigned link, with a preview frame), saves originals to the phone (see [Memories](features/memories.md)). |
| `leaveTrip.ts` | Confirm, then offer to take your shared photos when leaving a trip. |
| `photoMeta.ts` | Turns EXIF data into photo fields. |
| `walletFiles.ts` | Document kinds, `uploadWalletFile` (`POST /wallet/documents/upload`), `localCopy` (downloads once to the app document directory under `wallet/<id>.<ext>` for offline use), `forgetLocalCopy`. |
| `confirm.ts` | `confirmAction`: `Alert` on native, `window.confirm` on web. |
| `appearance.ts` | System, Light or Dark choice on iPhone and Android: `applyAppearance(choice)` calls `Appearance.setColorScheme` (skipped on web) and caches the choice on the device (`travelos.appearance`) so it applies from the first frame next launch. Set from the Appearance switch in `app/settings.tsx` or the `app/appearance.tsx` screen. |
| `haptics.ts` | One haptic per meaning: `select`, `light`, `medium`, `success`, `warning`, `error` (`tap` is an alias of `select`). The tab bar fires `select` on every tab press, and long-pressing the Travel Spaces tab fires `medium` and opens Create a New Trip. Silent on web and when the Profile Haptics switch is off (stored on the device as `travelos.haptics.enabled`). |
| `categories.ts` | Spending categories with label, SF Symbol and tint; `tripCategories`, `livingCategories`, `category(id)`, `categoryName(id)`. Unknown or older ids fall back to Other. |
| `currentBooking.ts` | Picks one booking per category or group (`travel`): in progress, else next, else latest non-cancelled. Exports `categoryNames`. |
| `dates.ts` | Time-zone-aware date formatting. Booking times are UTC instants plus a zone. |
| `display.ts` | Money display helpers. |
| `bookingFields.ts` | Category labels, sections and form fields. `travelKinds`, `travelCategories`, `otherKinds`, `isTravel`, `categoryGroup`, `kindLabel`, `groupCategories`. |
| `countries.ts`, `currencies.ts` | Static lists. |
| `types.ts` | API response types, including the live-price fields on slot options. |
| `aiEnabled.ts` | Stores the AI on/off preference; `useAiEnabled()` hides AI entry points (Companion tab, planner tile, planner and companion screens). Updated by the Privacy switch. |
| `pushTarget.ts` | Where a tapped push opens (section 11). |
| `plan.ts` | Plan helpers and launch list prices. `TripPassInfo` types `GET /plan`'s `trip_passes`. |
| `paywall.ts` | Paywall triggers and copy (`paywallContext`), `openPaywall` and `openPaywallThen` (continue the blocked action after purchase), `limitFromError` (maps the API `code`), Trip Pass tiers, `formatBytes`, and the plan choice passed from compare to the paywall (2026-12-21). |
| `billing.ts` | RevenueCat purchases: lazy SDK load (off in Expo Go and web), `identify`, `loadPrices`, `buyPlan`, `buyTripPass`, `restorePurchases` (`restored`, `none` or `error`). Needs `EXPO_PUBLIC_REVENUECAT_KEY`. |
| `billingIdentity.ts` | Keeps RevenueCat signed in as the current user: calls run one at a time, failures are retried, and purchases wait for confirmation. Tests in `billingIdentity.test.mjs`. |

How they fit: screens call `api()` with the token from `useSession()`. Read-heavy screens wrap that call in `loadCached()` so they still render offline. `session.tsx` uses `supabase.ts` when configured and `api.ts` for `/users/me`. The root layout uses `push.ts` after sign-in. Home uses `notify.ts` and `photoSync.ts`. Sharing uses `invite.ts`. Imports and Gmail use `gmail.ts` and `uploadDocument`.

## 6. Theming and colours

Light and dark mode follow the dark mode wireframes (L1 to L3). See [Dark mode and appearance](features/dark-mode-and-appearance.md).

- **Palettes:** `components/tokens.ts` holds a `light` and a `dark` palette with the same colour roles (`paper`, `card`, `ink`, `muted`, `line`, `clay`, `moss`, `hero`, `heroStrong`, `onHero`, `onHeroSoft`, `onHeroMuted`, `heroGlass`, `tabBar`, `sheet`, `floating`, `onClay`, `trackOff`, `segmentTrack`, `placeholder`, `shimmer` and more), plus light and dark `tints`. Light values are the UI/UX foundation colours, unchanged. Dark uses a near-black green ground (`#101513`), slightly lighter cards (`#171E1B`) and softened brand colours (moss `#7FD1C0`, clay `#FF9E80`).
- **Live tokens:** `theme`, `tints` and `elevation` are objects that `setScheme()` rewrites in place, so code reading `theme.ink` during render gets the current colour. Shadows are stronger in dark.
- **`components/theme.tsx`:** `ThemeProvider` (in the root layout) reads `useColorScheme()` and calls `setScheme` before its children render. `useScheme()` subscribes a component to scheme changes. `createStyles(() => ({...}))` replaces `StyleSheet.create` for any style that uses tokens: it builds one StyleSheet per scheme on first use.
- **Rules for new code:** read tokens only inside components or `createStyles` factories, never at module level; call `useScheme()` in any component that reads tokens; in Reanimated worklets copy the colours into local constants first (a worklet must not capture the live `theme` object).
- **Stays dark in both schemes:** the photo viewer in Memories and the document viewer (tokens `viewer`, `viewerText`, `viewerMeta`, and `viewerDanger` for destructive text).
- **Native headers:** the root layout passes a navigation theme built from the tokens, so headers and Back buttons follow dark mode.
- **Web:** `+html.tsx` paints the page background `#101513` under `prefers-color-scheme: dark` so there is no white flash.

Fonts: bold system sans for titles (`serif` export kept but unused) and SpaceMono loaded in the root layout.

## 7. Onboarding and sign-in flow

1. The root navigator renders a blank view until the session is ready.
2. With no token it shows the sign-in screen directly.
3. Sign-in is a three-step flow (welcome, email, code; 2026-12-21). Options: Apple (iOS only, `usesAppleSignIn` is on) and Google OAuth (through Supabase, PKCE), email one-time code (sent by our API; the app swaps the returned token for a Supabase session with `verifyOtp` after the success animation), and a Developer sign-in. The Developer option appears only when `GET /auth/config` says dev login is enabled; it posts an email to the API's `/auth/dev-login`. When Supabase variables are not set, developer login is the only path.
4. After sign-in, if the account lacks a name, username or (when required) email, the layout shows the `AccountDetails` gate first (2026-12-17). Then, unless onboarding was skipped this launch, the layout calls `GET /preferences`. If `onboarding_complete === false` it replaces the route with `/onboarding`.
5. Onboarding (a Back control on every step after the first; none once the trip is created; Android hardware back too, 2026-12-21) saves each answer with `PUT /preferences` (partial), resumes from `onboarding_step`, needs home country and passport to count as complete (first run is 6 steps; the rest is under Finish your profile), and can be skipped; the skip lasts until the app process closes (in-memory flag in `onboarding.ts`).
6. The layout then registers for push (`registerForPush`, respecting `notifications_enabled`).
7. OAuth returns to `vyago://auth-callback`, which immediately redirects to `/`.

## 8. Web variants (`.web.tsx`)

- `components/TripMap.web.tsx`: replaces the map with a text placeholder.
- `components/useColorScheme.web.ts`: template leftover; the app's scheme comes from React Native's `useColorScheme()`, which follows the browser's `prefers-color-scheme` on web.
- `app/+html.tsx`: web-only HTML shell.
- Web behaviour differences handled in `lib`: SecureStore falls back to localStorage, `confirmAction` uses `window.confirm`, haptics and push do nothing, photo sync returns `unavailable`.
- `app.json` sets `web.bundler` to metro, `web.output` to single, and `extra.router.asyncRoutes.web` to true.

## 9. Deep links and invite links

- The app registers two URL schemes (`app.json`): `vyago` and `travelos`. Invite and Gmail links pass `{ scheme: 'vyago' }` to `Linking.createURL(...)`, so they are `exp://...` in Expo Go and `vyago://...` in a build. `travelos://` stays registered so links from older builds still open.
- An invite share message (from `/people/[id]`) contains the link `invite/<code>` and repeats the code. Opening the link goes to `/invite/[token]`. In Expo Go, tapping an `exp://` link opens it in Expo Go; if the recipient has no link handler, they can paste the code on `/join`, which replaces to `/invite/<code>`.
- `/invite/[token]` shows a preview, then accepts. The preview says the joiner joins as a viewer (the owner sets the role later). Unknown (404) and used or expired (410) codes show friendly messages.
- Gmail connect returns to `Linking.createURL('/gmail', { scheme: 'vyago' })`. Google sign-in returns to `vyago://auth-callback` (Supabase allows `vyago://**`).
- `scripts/dev-remote.sh` (repo root) starts the API on port 8002, publishes it through a Cloudflare quick tunnel, starts Metro with an Expo tunnel and sets `EXPO_PUBLIC_API_URL`, so Expo Go works on any network. It refuses to start with a weak JWT secret.

## 10. Offline and caching behaviour

- Network-first with a fallback: `loadCached` keys are `home:<token>`, `trips:<token>`, `space:<id>:<token>`, `expenses:<space>:<scope>:<token>`, `wallet:<token>`, `tools-trips:<token>`, `tools:<space>:<token>`, `discover:spaces:<token>` and `discover:saved:<token>`. Every key holds the token, so one account never reads another's copy. Screens not listed here call the API directly and show an error when offline.
- Wallet documents are downloaded once to the phone and opened from that copy (`localCopy`), so the viewer works offline.
- Local reminder notifications are scheduled on the device, so they fire without a connection.
- Photo sync (`photoSync.ts`):
  - Window: from the day before a trip starts to the end of the day after it ends, capped at now.
  - Needs gallery permission. Automatic runs never prompt and run at most every 30 minutes.
  - Reads up to 400 assets per run, 50 at a time. Reverse geocoding gives place names (Android needs location permission, which is never prompted).
  - Checks `GET /memories?travel_space_id=`, then `POST /memories/photos`; a 409 means already added. The photo stays in the gallery; only the reference, date, coordinates and place are saved.
  - AsyncStorage keys: `memory-asset-uris` and `photo-sync:<spaceId>`.
- Offline queue (`lib/outbox.ts`): shared-ledger expenses added with no connection are saved on the phone (AsyncStorage key `outbox:v1`) with an `Idempotency-Key` and sent oldest-first when `expo-network` reports a connection (flushed from the root layout). A server refusal (4xx) marks the item "Refused" and it stays until retried or removed; a 5xx or no connection leaves it waiting. Other screens still fail with the "unreachable" message when offline.
- Connectivity: `lib/online.ts` `useOnline()` wraps `expo-network`'s `useNetworkState`; unknown counts as online.

## 11. Notification routing

- Push token registered at `POST /push-tokens`; foreground notifications show as banner and list entry (no sound or badge).
- Tapping a push (the response listener in the root layout) goes to `pushTarget(data)`: `price_changed`, `option_unavailable`, `deadline` and `slot_*` pushes that carry a `travel_space_id` open `/decisions/{travel_space_id}`; everything else opens `/notifications`. The API puts `kind` and, when there is one, `travel_space_id` in the push data.
- In the inbox, an item marks read (`POST /notifications/{id}/read`) and routes by type:
  - `booking_pending`, `import_needs_review`: `/(tabs)`
  - `booking_import`, `slot_new`, `slot_option`, `slot_decided`, `slot_vote_changed`, `slot_tie`, `slot_not_booked`, `member_joined`: `/(tabs)/trips`
  - anything else: `/(tabs)`
- Local reminders: 09:00 on each reminder date, scheduled from Home.

## 12. EAS and `app.json` settings (by name)

`app.json`:

- `name` Vyago, `slug` travel-os, `version` 1.0.0, `orientation` portrait, `scheme` [`vyago`, `travelos`], `userInterfaceStyle` automatic.
- iOS: `bundleIdentifier` `app.vyago`, `supportsTablet` false, `usesAppleSignIn` true, `ITSAppUsesNonExemptEncryption` false.
- Android: `package` `app.vyago`, `versionCode` 1, predictive back off. Permissions include storage and media read, `ACCESS_MEDIA_LOCATION`, coarse and fine location; `RECORD_AUDIO` is blocked.
- Config plugin `./plugins/withInstagramQueries` (`apps/mobile/plugins/`, fd77284, share actions): adds an Android `<queries>` entry for `com.instagram.android`. iOS `LSApplicationQueriesSchemes` gets `instagram-stories` and `instagram` in `app.config.ts`.
- Plugins: `expo-router`, `expo-splash-screen` (stacked lockup, cream `#F5F5ED`; dark image and `#101513` in dark mode), `expo-apple-authentication`, `expo-secure-store`, `expo-status-bar`, `expo-web-browser`, `expo-media-library` (photo permission text, no save-photos permission, access media location, granular photo), `expo-location` (when-in-use text), `expo-sharing`, `expo-image-picker` (camera and photo text, microphone off), `expo-image`.
- `experiments.typedRoutes` true. `runtimeVersion.policy` appVersion. `extra.eas.projectId` and `owner` are set. `updates.url` points at EAS Update.

`eas.json`:

- `cli.version` ">= 16.0.0", `appVersionSource` remote.
- `development`: `developmentClient` true, internal distribution, env `APP_VARIANT=development`. A note says to run `npx expo install expo-dev-client` before the first development build.
- `preview`: internal distribution, update channel `preview`, env `EXPO_PUBLIC_API_URL` pointing at the hosted API (a public address, not a secret).
- `production`: `autoIncrement` true, channel `production`, same `EXPO_PUBLIC_API_URL`.
- `submit.production`: iOS block empty, Android track `internal`.

**Unclear:** `expo-dev-client` is not confirmed as installed; `expo-updates` is installed and channels match the profile names.

## 13. Dependencies of note

- Auth and storage: `@supabase/supabase-js`, `@react-native-async-storage/async-storage`, `expo-secure-store`, `expo-apple-authentication`, `expo-web-browser`, `expo-linking`.
- Notifications and updates: `expo-notifications`, `expo-updates`.
- Device access: `expo-media-library`, `expo-location`, `expo-image-picker`, `expo-document-picker`, `expo-file-system`, `expo-sharing`, `expo-haptics`.
- UI: `expo-symbols`, `expo-image`, `react-native-maps` 1.29.11, `react-native-reanimated` 4.7.1 with `react-native-worklets`, `react-native-webview`, `react-native-safe-area-context`, `react-native-screens`, `@react-native-community/datetimepicker`, `react-native-url-polyfill`.
- Share cards (2026-12-21, d1cc6d9): `react-native-svg` 15.16.0 (card shapes and the route map) and `react-native-view-shot` 6.1.1 (capturing the card as an image). Both have native code, so they need a new development build. Expo Go does not have them.
- Share cards, Share actions (fd77284): `react-native-share` ^12.3.1 (Instagram Stories) and `expo-clipboard` (Copy sticker). Both are native, so they need a new development build. The native modules load lazily, so Expo Go and web don't crash.
- Share cards, Adaptive scrim (2026-12-21, 222f32f): `@shopify/react-native-skia` 2.14.0 (reads photo pixels to set the shade). Native code, so it needs a new development build; until then cards use the 0.68 fallback.
- Several of these have native code, so the full feature set (maps, push, Apple sign-in) may need a development build rather than Expo Go. **Not verified** which features run in Expo Go.

## 14. Lint and type-check commands

Run from `apps/mobile`:

- `npx expo lint` (also `npm run lint`). ESLint config is `eslint-config-expo/flat`, ignoring `dist/*`.
- `npx tsc --noEmit` (there is no `typecheck` script in `package.json`).
- `npx expo-doctor` and `npx expo install --fix` for dependency health.
- Start: `npx expo start` (scripts `start`, `android`, `ios`, `web` all wrap `expo start`).

## 15. Open questions and things that don't match

- `AGENTS.md` says routes live in `src/app/`, but this repo uses `apps/mobile/app/`. Treat `app/` as correct.
- Exact paths and methods not verified: ledger mutations, decisions mutations, people "leave", new-space edit, AccountEditor update.
- Template leftovers (`Themed.tsx`, `constants/Colors.ts`, `useColorScheme`) may be unused; `Themed.tsx` is.
- Splash and web paper colour differs from the in-app paper colour (section 6).
- No offline write queue (section 10).
- Developer login is a server-controlled flag (`/auth/config`); confirm it is off in production API settings.

**Visual refresh (2026-12-04):** theme tokens in `components/ui.tsx` now follow the wireframe design system (teal #176B61, coral #FF8A65, cream #F5F5ED, bold system sans, 22px cards, 52px buttons). The `serif` export remains but screens no longer use it. Centre tab button is coral with an ink sparkles icon.

**UI/UX foundation (2026-12-06, see `ui-ux-plan.md`):** tokens moved to `components/tokens.ts` and hard-coded colours across screens were replaced by them; no text under 12 pt; shared primitives (`IconTile`, `ChipRow`, `ListRow`, `RowGroup`, `SwitchRow`, quiet buttons) and one haptics map; smaller expense and split buttons; one Money place per trip; six hub tiles plus More; short onboarding with Finish your profile; notification priming instead of a launch prompt. Screens and flows match the wireframes; only density, sizes and where a few secondary actions live changed.

Restyle (2026-12-04, uncommitted): Profile has a teal avatar header, a "Your travel profile" card (Edit, answered count) and icon tiles on its rows; Trips has a bolder title and bordered filter pills; Discover has Stays/Flights/Activities pills and provider cards for a searched city (see [Discover and providers](features/discover-and-providers.md)). Wallet now has icon tiles per document type, a header with a saved-count badge and rounder cards; Map and Expenses have rounder cards, a teal hero and bolder type; Memories already matched. Layout and data are unchanged.

**PRD v4 cleanup (2026-12-05, 4d3d46f):** button-style delete and undo, decluttered space hub, day-grouped activity feed, live prices and Refresh price on decisions, Discover freshness and provider errors, AI entry points hidden when AI is off, push deep links to Decisions, no placeholder paywall prices, a single expenses empty state.

**Decisions, cities (2026-12-08):** `decision/new.tsx` asks for a city (chips of the trip's cities) or a flight's From and To, and shows **Set cities** until every planned city has nights. `TripCitiesBar` asks before changing nights that disagree with unbooked decisions and shows the refusal for confirmed bookings. `SuggestSheet` is locked to the current trip. Discover opens on the trip's first city and lists saved cities even before trip dates exist. `ApiError` has an optional `code`.

- `components/TravelWindowSheet.tsx`: "Your days on this trip" sheet (arrive/leave dates) opened from the "I join later / leave earlier" action in `BookingChecks`; `BookingChecks` now words each alert for the viewer ("You have no flight booked...") with Find flights/Find stays (sets the current trip, opens Discover on that tab via a `tab` param). The trip itinerary hides days outside the viewer's window.

- **Onboarding results and dates (2026-12-16):** `components/onboarding/parts.tsx` adds `StayCard` (small stay option), `ActivityTile` (photo card, activities only), `FlightTile` (filled card). The results screen lists recommended stays, then the day-by-day itinerary (activities as tiles, meals as plain lines), then flights. The dates step shows recommended date chips above the picker. Finishing onboarding replaces to `/(tabs)`.
- **Back navigation and results widgets (2026-12-16 evening):** `lib/nav.ts` `goBack()` replaces every `router.back()`. `parts.tsx` adds `StayHero`, `PlanLine`, `FlightTicket` (animated boarding pass) and drops `FlightTile`.

Itinerary rows show time and planned/confirmed/booked looks and open the Discover tile with `PlanActions` (confirm toggle, attach booking, show on map). The companion's draft is a checklist.

*Last reviewed: 2026-12-16 against the confirm/booked itinerary change. Discover detail pages now offer Push to itinerary and Make a decision; one-city trips no longer need a city to decide; restaurants never show Not booked.*

**2026-12-08 changes:** the trip map (`/map`) now uses Discover's palette-styled map where Google Maps is available (Apple Maps in Expo Go) and opens on the trip's main city; the stay form's Location is a `CityField` typeahead (suggestions after two letters, from `/places/cities`); the passport prompt re-checks on focus so it disappears once a passport is saved; Discover's guest count follows the trip's `travellers`.

## Booked rows open the tile (2026-12-16)
Tapping a booked itinerary row (not a flight) now opens the Discover tile for the place, like an unbooked row, instead of `/bookings/[id]`. The tile shows the green "Booked" bar, a "Your booking" card (provider, category, date, reference, from `GET /bookings/{id}`) and **Booking details ›** to the booking page. Photos, rooms and reviews appear when the row has coordinates or a hotel-provider id; rows pushed from the plan without either show an empty photo area. Booked flights still open their booking page. Night cards still open the booking. Files: `app/spaces/[id].tsx`, `components/discover/PlanActions.tsx`, `app/discover/listing.tsx` (footer layout fix). The redesign brief is in `docs/product/design-brief/`.

*Last reviewed: 2026-12-16 against the booked-rows-open-tile change.*

## 2026-12-16: Vyago redesign v1

Behind `REDESIGN_V1` (`lib/flags.ts`, on by default, `EXPO_PUBLIC_VYAGO_REDESIGN_V1=0` turns it off). Colours and type come from the updated `components/tokens.ts` (mint, moss fill, clay and coral sets, radius and text scales).

| Route | File | What it shows |
|---|---|---|
| `/spaces/[id]` | `app/spaces/[id]/index.tsx` (moved) | Redesigned trip space (`components/itinerary/TripSpace.tsx`); classic hub in the More menu or with the flag off. |
| `/spaces/[id]/itinerary` | `app/spaces/[id]/itinerary.tsx` | Full itinerary by city and day, filters, row sheets. `?day=` scrolls to that day. |
| `/spaces/[id]/bookings` | `app/spaces/[id]/bookings.tsx` | The trip's bookings grouped by kind. |
| `/spaces/[id]/calendar` | `app/spaces/[id]/calendar.tsx` | Month calendar of the trip; a day opens the itinerary at that day. |
| `/spaces/[id]/places` | `app/spaces/[id]/places.tsx` | Saved places for the trip. |
| `/companion` | `app/(tabs)/companion.tsx` → `components/companion/CompanionChat.tsx` | Redesigned chat: header with trip switcher, memory and Chat history (2026-12-21: `HistorySheet`, `ClosedNote` read-only closed chats, `ActivityCards` and `ActivitySheet` with Ask about this and Open in the trip, word-by-word reveal that is instant with Reduce Motion), greeting, option-card rail, pick bar and review sheet, change receipt with Undo, follow-up chips, context chip. Reads params `space`, `about`, `itemId`, `prompt`. Calls `GET /ai/greeting`, `GET /preferences`, `POST /ai/chat`, `POST /travel-spaces/{id}/planner/push`, `POST /ai/changes/{id}/undo`, `POST /ai/feedback`, `GET /ai/conversations`, `GET`/`DELETE /ai/conversations/{id}`. |

New components: `components/itinerary/` (`parts.tsx` with `TripPageHeader` and `TripTabBar`, `RowSheets.tsx`, `TripSpace.tsx`, `HomeTrip.tsx` for the simplified Home hero, `useTrip.ts`, `open.ts`) and `components/companion/` (`Chat.tsx`, `CompanionChat.tsx`). Several screens switched clay text to `clayDeep` for contrast.

*Last reviewed: 2026-12-16 against the commit c59ab1b (Vyago redesign v1).*

*Last reviewed: 2026-12-16 against commit eb610c2 (redesign fixes): simplified Home, trip bookings, calendar and places pages.*

## 2026-12-17: trip phases

The trip space and Home lay themselves out by trip phase (before, during, after). See [Trip phases](features/trip-phases.md). No new routes; these gained parameters or views:

| Route | Change |
|---|---|
| `/spaces/[id]` | Three layouts, the phase label and the Trip view menu |
| `/spaces/[id]/itinerary` | List / Day / Week switch |
| `/map` | `?space=&day=` opens the day map; `?space=&mode=itinerary` shows only the trip's itinerary in day order (2026-12-22); `mode=all` shows the full map with filters |
| `/wallet` | `?space=` opens the trip wallet, today first (the trip's Documents tile opens it, 2026-12-22) |
| `/memories/[id]` | Opens by day, 4-column grid, city chips (`?city=`) |

New in `components/itinerary/`: `PhasePill`, `PhaseBefore`, `PhaseDuring`, `PhaseAfter`, `DayMap`, `DayCalendar`, `Segments`, `WalletToday`. New in `lib/`: `tripPhase.ts`, `dayCalendar.ts`, `directions.ts`, `useOnce.ts`. `TripMap` takes `compact` and `bottomInset`, and `MapPoint` an optional `state` that colours the pin. `npm test` runs the `lib/*.test.mjs` tests.

## 2026-12-21: paywall and limit moments

The Premium screens were rebuilt from the designer's wireframes (A paywall, B compare, C welcome, F Plan and usage) using the app's own tokens, and limit moments and nudges were added to the companion, planner, trips, new-trip wizard and memories screens. Every animation respects Reduce Motion; limit moments give a haptic warning. Routes are unchanged; the new components are listed in section 4 and `lib/paywall.ts` in section 5. Behaviour is in [Premium and costs](features/premium-and-costs.md).

Also in `lib/billing.ts`: Trip Pass purchase helpers (`buyTripPass`, sets the trip before buying) and `loadPrices()`. `lib/photoShare.ts` reports `storage_full` and `video_too_large` (with the video's size) and stops at the quota so the rest of the photos wait.

## 2026-12-21: share cards (d1cc6d9)

Share cards are a new feature, behind the `SHARE_CARDS` flag (`lib/flags.ts`). The Memories screen gets a **Make a share card** button when the flag is on. Routes: `share-card/[id]` and the dev-only `share-card-lab` (both in section 3.2). Code is in a new folder, `apps/mobile/features/shareCards/`, which holds one feature's code: pure rules in `logic.ts` (no React Native imports, tested in Node), design values in `tokens.ts`, `theme.ts` and `maps.ts`, card parts in `parts/`, the Trip templates in `templates/` (`registry.tsx`, `trip/`), `capture.ts` for export, and the builder in `screen/ShareScreen.tsx`. Card fonts are in `assets/fonts/share/`. The two new native packages are listed in section 13. `npm test` now runs `features/*/*.test.mjs` as well as `lib/*.test.mjs`. Behaviour is in [Share cards](features/share-cards.md).

**Share cards, Map object (2026-12-21, 2889c6b).** New under `features/shareCards/`: `geo/` (d3-geo projection, outline loading and cache, faded land, bundled 110m land), `templates/map/` (Route Line, Country Fill, Compass Stamp), `mapFixtures.ts` and `projection.test.mjs`. `TemplateDef<D>` and `TemplateProps<D>` are generic over the data type, and the registry holds `trip` and `map` template lists. `ShareScreen` gets the flag-gated Trip / Map switch. Route Poster draws faded land. New packages `d3-geo` and `@types/d3-geo` (plain JavaScript, no new development build).

**Share cards, New Country (2026-12-21, db5a977).** New under `features/shareCards/`: `templates/country/` (`Unlock.tsx`, `PassportStamp.tsx`, `Tally.tsx`, `common.tsx`), `geo/countryShapes.ts` (mainland boxes for countries with far islands, short names, ordinal suffix, name fitting, rarity copy, tally layout), `geo/fixtureVisited.json` (25 simplified outlines for the lab), `countryFixtures.ts` and `countryShapes.test.mjs` (6 tests). `parts/index.tsx` gets `Pill` and `RarityLine`. The registry holds a `newCountry` template list. `ShareScreen` shows **New country** in the Card control only when the flag is on and the trip unlocked at least one country; it uses the first unlocked country, hides the Stats tile and exports as `newCountry`. Name and number widths use a character-width estimate, not measured text. No new packages.

**Share cards, Badge (2026-12-21, 2f5810c).** New under `features/shareCards/`: `templates/milestone/` (`BadgeArt.tsx`, the shared SVG rosette; `Medal.tsx`, `Ladder.tsx`, `Headline.tsx`, `common.tsx`), `milestones.ts` (pure tier targets, progress and copy), `milestoneFixtures.ts` and `milestones.test.mjs` (6 tests). The registry holds a `milestone` template list (object `badge`). `ShareScreen` shows **Badge** in the Card control only when the flag is on and the trip crossed a tier; the title becomes "Share badge", the Stats tile is hidden, and a load failure shows "Could not load the badge card." with a "Back to trip cards" link. It uses the first kind when several apply. The lab gets a milestone object with three fixtures. No new packages.

**Share cards, Travel Wrapped (2026-12-21, 093eed1).** New under `features/shareCards/`: `templates/wrapped/` (`BigNumber.tsx`, `Spotlight.tsx`, `Chart.tsx`, `common.tsx`), `wrapped.ts` (pure copy, chart scaling, `wrappedYearFor`, `wrappedExportId`), `wrappedFixtures.ts` and `wrapped.test.mjs` (10 tests). The registry holds `WRAPPED_TEMPLATES` (`TEMPLATES.wrapped`); template props gain an optional `card` (`WrappedCard`, 0 to 3). `ShareScreen` takes an optional `wrappedYear` (its `tripId` is now optional; the trip flow is unchanged): in Wrapped mode it loads the year's data, shows a Card 1 to Card 4 control, hides the stats and object pickers, and adds **Save all 4**. Wrapped exports are named `vyago-wrapped-<template>-card<N>-<format>.jpg`. New route `share-card/wrapped/[year]` (registered in `_layout.tsx` as a full-screen modal) and a flag-gated Profile row; the Subscription group is untouched. The lab gets a wrapped object. No new packages.

**Share cards, Adaptive scrim (2026-12-21, 222f32f).** New under `features/shareCards/`: `scrimSampler.ts` (native, lazy guarded Skia load), `scrimSampler.web.ts` (stub that returns null) and `useScrimAlpha.ts` (hook with a session cache). `CardFrame` in `parts/index.tsx` calls the hook for photo backgrounds and passes the result to `Scrim`; this covers every photo-backed template in the share screen, the export and the lab. Route Poster keeps its own gradient. New pure helpers in `logic.ts` (`greyForLuminance`, `coverZoneRect`, `brightestInRgba`, `scrimAlphaFromPixels`, `scrimKey`) with 4 new tests (`logic.test.mjs`, now 15).

**Share links (2026-12-21, 33023bf).** The share row gains **Copy link** last (hidden on web and when the flag is off). Copy link makes or reuses the public link for the card and copies it ("Link copied"). Share sends the image with "See my trip on Vyago: {url}" for Trip and Map cards, or "See it on Vyago: {url}" otherwise; it waits up to 8 seconds for the link and shares the image alone if the link is not ready. A 429 shows "You've made a lot of links. Try again in an hour." New files: `features/shareCards/linkLogic.ts` (pure rules and copy, with `linkLogic.test.mjs`), `links.ts` (create, list, revoke and a session cache), `shareNative.ts` gets `shareImageWithMessage`, and the Shared links screen at `/privacy/shared-links`, which is reached from a flag-gated row on Privacy. `app/_layout.tsx` registers the route. `npm test` runs 93 tests.

## 2026-12-21: share card entry points, states, accessibility and analytics (Step H, bf3f2ab)

No new package and no new native build. Everything is behind `SHARE_CARDS`.

**Entry points.** Profile › **Share** opens the hub at `/share-card`. The trip overflow menu gets **Share trip** (only when the trip has a city stop or a destination). The trip's After view shows **Your {title} card is ready** for a trip that ended 1 to 14 days ago; opening it or dismissing it hides it for good on this phone (AsyncStorage key `share:ended-prompt:{tripId}`). The Memories button and the trip Cover's "Share this trip" button are unchanged (Cover still opens Memories). Files: `app/share-card/index.tsx`, `components/itinerary/TripSpace.tsx`, `features/shareCards/TripEndedPrompt.tsx`, `features/shareCards/entryLogic.ts` (pure rules, tested in Node).

**States.** Hub: zero trips shows "Your first card is one trip away"; draft trips are marked "Draft"; locked badges are shown greyed. Share screen: a draft trip shows a note with **Confirm trip**; offline shows "You're offline. Your card will be here when you're back." with Retry and Close. Other load failures keep their own text.

**Accessibility.** The card preview is labelled with the same alt text the share links use (`features/shareCards/altText.ts`). The template carousel is one adjustable control, announced as "Template, {name}, {n} of {total}". Colour swatches and format and background choices are radio groups. Dark ink and the stats switches announce on or off. Targets are at least 44 pt, text scales, and toasts are announced. Reduce Motion is read live: no card scale animation and no animated carousel scroll. Known gap: modal sheets still slide, not fade, with Reduce Motion on.

**Analytics.** `features/shareCards/analytics.ts` and `analyticsLogic.ts` queue share events and send them as one batch (up to 20 per request) about 1.5 s later. Calls never throw, nothing is sent when the flag is off or no one is signed in, and failed sends are dropped. No third-party analytics service. Event names and properties are in [Share cards](features/share-cards.md#analytics).

**Tests.** `npm test` runs 107 tests (14 new: `altText.test.mjs`, `entryLogic.test.mjs`, `analyticsLogic.test.mjs`).

## 2026-12-21: share card QA scripts and rendering fixes (775f7f6, Step I)

No new package and no new native build. Two dev scripts in `apps/mobile/scripts/` (`share-card-capture.mjs` and `share-card-golden.mjs`, npm scripts `capture:share-cards` and `golden:share-cards`) capture the lab cards and compare them with the design exports. They are not part of `npm test`. Rendering fixes: country names fit without cutting off (`fitName` in `geo/countryShapes.ts`), the Vyago wordmark is an SVG path (`parts/index.tsx`), and Route Poster, Stopline, Chart, Medal, Spotlight and the meta line changed. Photos go through the new `photoPrivacy.ts` (picker EXIF off, re-encoded JPEG, long edge capped at 2160 px). Details: [Share cards, Testing and QA](features/share-cards.md#testing-and-qa). `npm test` runs 114 tests.

*Last reviewed: 2026-12-22, 5b54c2f · paywall fixes, start-up sign-out, billing identity, Share hub. Previously 2026-12-22, 18b3dab · see the 2026-12-22 changes section at the end of this page. Previously 2026-12-21, 775f7f6 (Step I) · share card QA scripts and rendering fixes. Previously bf3f2ab (Step H) · share card entry points (`/share-card` hub, trip menu Share trip, after-trip prompt), states, accessibility, analytics (`features/shareCards/analytics*.ts`), routes `share-card/badge/[kind]` and `share-card/country/[code]`, `npm test` 107. Previously 33023bf (share links) · share links (share row Copy link, Shared links screen `/privacy/shared-links`, `linkLogic.ts`, `links.ts`). Previously fd77284 (share actions) · share actions (share row, `shareActions.ts`, `shareNative.ts`, `withInstagramQueries` plugin). Previously 222f32f · share cards Adaptive scrim (`scrimSampler`, `useScrimAlpha`, `CardFrame`). Previously 093eed1 · share cards Travel Wrapped (route, Profile row, `templates/wrapped/`, `wrapped.ts`). Previously 2f5810c · share cards Badge (`templates/milestone/`, `milestones.ts`, Badge option on the share screen). Previously db5a977 · share cards New Country (`templates/country/`, `geo/countryShapes.ts`, Pill and RarityLine, entry on the share screen). Previously 2889c6b · share cards Map object (`geo/`, `templates/map/`, Trip / Map switch, generic `TemplateDef`, `d3-geo`). Previously d1cc6d9 · share cards: two routes, `features/shareCards/` folder, Memories button, two native packages (new development build). Previously 2026-12-21 (d67e6c1) · paywall and Plan screens, limit moments and nudges, `lib/paywall.ts`. Previously 2026-12-21 · 0bfd87b: Discover result and listing photo credits (`lib/discover.ts` `photoCredit`), Home hero place-photo fallback (`HomeTrip.tsx`). Previously be164ad (onboarding Back, calendars open on today, date-change confirm, companion chat history and cards, code paste). Previously 2026-12-21 against commit 0e0aa79 (sign-in redesign: AuthShell, BigInput, EmailCodeStep, AccountDetails). Previously 2026-12-17 against commit f1e46bd.*

## 2026-12-22 changes

- **Sign-in.** `components/EmailCodeStep.tsx` no longer has a Paste code button or `expo-clipboard`. The hidden input takes a paste, and `lib/otpCode.ts` (`OTP_LENGTH = 6`, `otpDigits`) keeps the digits and fills all six boxes. Autofill uses `sms-otp`.
- **Profile and share hub.** The Wrapped row on `/profile` and the Wrapped section of `/share-card` show only from 1 November to 31 December (`wrappedAvailable` in `features/shareCards/wrapped.ts`). `/share-card/wrapped/[year]` redirects to Home outside that window.
- **Wallet.** `lib/walletFiles.ts` uses `FileSystem.uploadAsync` (multipart). `app/wallet.tsx` shows picker and save errors. `/wallet?space=` shows the trip's wallet.
- **Memories.** `app/memories/[id].tsx`: **Share photos** always opens the picker. It retries a trip that has not loaded, and offers **Open Settings** when access is blocked. The storage meter refreshes after a share or delete. `lib/photoShare.ts` (`tripGalleryAssets`) falls back to 300 recent photos without a trip window; `lib/galleryAccess.ts` (`classifyPermission`, `choosePlan`) treats iOS limited access as granted. `lib/photoSync.ts` gained `galleryAccess(ask)`.
- **Map.** `lib/tripMap.ts` (`mapMode`, `mapPointsPath`, `itineraryMapHref`, `pinSubtitle`, `missedLabel`). `app/map.tsx` in itinerary mode shows the trip title with "Itinerary", hides the trip chips and filters, labels rows "Day N", and lists unlocated stops under the map.
- **Trip-scoped screens.** `lib/spaceLock.ts` (`lockedSpace`, `pickSpace`, `withoutListed`) locks Packing (`app/tools.tsx`), Expenses (`app/expenses.tsx`) and New booking (`app/new-booking.tsx`) to the trip passed in `?space=`. Trip hub Map tiles open `mode=itinerary`; Documents opens `/wallet?space=`.
- **Packing.** `app/tools.tsx` shows "From your past trips" when locked, using `GET /packing/suggestions`; **Add** posts the item to `/packing`.
- **Companion.** `components/companion/Chat.tsx` and `CompanionChat.tsx` drop the static chips and use `serverChips(result.follow_ups)` (`lib/companionCards.ts`). `openCard` uses `cardTarget`: Discover listing when the card has one, else the itinerary. `ActivitySheet` was removed.
- **Tests.** New: `lib/galleryAccess.test.mjs`, `lib/companionCards.test.mjs`, `lib/otpCode.test.mjs`, `lib/spaceLock.test.mjs`, `lib/tripMap.test.mjs`.

*Last reviewed: 2026-12-22, 18b3dab against the uncommitted changes listed above.*

## 2026-12-22: fixes before launch

- `lib/dates.ts` has `localToday()`; the current booking and finished-trip checks use the phone's date.
- Trip limit sheet: shows an error if a trip cannot be archived. Keeper and Week pass prices come from the price lists.
- Share hub also lists trips with cities but no destination name (`has_cities`). Stat choices are saved per trip only after they have been restored.

*Last reviewed: 2026-12-22, 5b54c2f.*
