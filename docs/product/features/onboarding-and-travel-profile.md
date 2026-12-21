# Onboarding and travel profile

> Tell the app how you like to travel once, and it uses that for suggestions, the home screen and time zones.

> **Current first run:** the personalised onboarding below, for every new account, including Apple sign-ins that share no email. If the first `GET /preferences` fails, the app retries after 2, 5 and 15 seconds, so a dropped request doesn't skip it.

> **2026-12-17:** the "Finish your account" screen runs before this flow when a name, username or email is missing (see [Sign-in and account](sign-in-and-account.md)). Onboarding starts once it is saved.

> **Removed 2026-12-08, replaced 2026-12-15.** The older first run: the welcome carousel, the dream first run, Building your trip, the guided tour, the passport prompt and the Home getting-started checklist are gone from the app (routes `onboarding` and `tour` deleted). The profile screen no longer has a 'Your travel profile' card. The API endpoints (`/onboarding/preview`, preference fields) were kept and the current onboarding uses them. Home airport is set on the 'Language, time zone and details' page (`/details`). The description below is historical.

## What it does (for users)
- **Personalised onboarding (2026-12-15, redesigned 2026-12-16, current first run):** after sign-in a single animated flow (`app/onboarding.tsx`) asks: dream destination (search or 8 tiles), home base (country, city, airport; currency follows), who is coming (solo, couple, family, friends and group size), pace, budget and trip length (sliders you can drag or tap, with a haptic at each stop), interests (up to 5) and food needs. Then "Building your trip" runs `GET /onboarding/preview` with honest ticking steps and the payoff shows the best months, flights from home and a day-by-day itinerary matched to pace, interests, food and budget. Dates come from the preview (`dates.source` is `fares` or `estimate`), nothing is hard-coded. "Create this trip" opens a dates step (pre-selected), optional invite link, creates the trip and pushes the itinerary into its planner (days shift with the chosen dates), then asks for notifications and opens the trip. Sections with no live data are tagged "Example". A dotted world map sits above every question: before a choice a plane hops between suggested places; picking a destination flies to its pin; choosing home draws the route, and the plane moves along it as questions are answered. The map also holds the progress bar and short "trip so far" pills, and shrinks to a strip while the keyboard is open. With Reduce Motion on, nothing loops and moves become jumps or short fades. The progress bar is hidden on the first question, starts part-filled on the second and keeps advancing. Answers save at once (`PUT /preferences`, `onboarding_step`) and the flow resumes; "Skip for now" ends it. Funnel events go to `POST /onboarding/events`. The root layout sends anyone with `onboarding_done` false and an incomplete profile here, and keeps a cover over the app until that check returns (at most 4 seconds) so Home never flashes first. The map's opacity and fade sit on each 1000pt tile, because one opacity on the 3000pt row is dropped by iOS on a 3x phone. 2026-12-16 (later): finishing onboarding always lands on Home (`/(tabs)`), where the new trip is listed and can be deleted; it no longer opens `/spaces/<id>`, which had nothing to go back to and raised a GO_BACK error. "About a week" is now 6 nights (weekend 2, 2 to 3 weeks 14, a month 28); the sample itinerary shows at most 7 days. The dates step offers a recommended time to go (the cheapest fare window plus the next cheapest months, same number of nights) as chips the traveller can change, or any dates via the picker; the chosen dates become the trip dates. The results screen now has separate widgets: a 'Recommended stays for you' list of up to 3 small stay cards (`stays[]`, cheapest first for shoestring, dearest first for treat-myself, middle for mid-range and comfortable), activity tiles with photo and rating, meals as plain lines, and a flight card. The first stay is still pushed into the planner as the trip's stay. 2026-12-16 (evening): every back button now goes through `goBack()` in `lib/nav.ts`, which returns to Home when there is no screen to go back to (a bare `router.back()` raised "GO_BACK was not handled"). The itinerary covers every day of the trip (a week is 6 days, minimum 3). The results screen shows the recommended stay as a title card with its photo (other options as small cards), the itinerary with a house icon for the stay and a knife-and-fork icon for meals (only activities are photo tiles), and the flights as two animated boarding passes, going out and coming home, with airline, flight number, times, duration, stops and the return price. 2026-12-16 (night): the flow is now taste, finding the best time, **Best time to go** (keep the suggested dates or edit them), then a second build for exactly those dates, then the results (stay title card, every day of the itinerary, going and coming boarding passes) where **Create this trip** makes the trip, then reminders. `GET /onboarding/preview` takes an optional `start` date and rebuilds the plan, stays and flights for it. Days with nothing found show as free days, so a week always shows 6 days. Older text below describes earlier versions.
- **Going back (2026-12-21):** every step after the first has a **Back** control at the top. It returns to the previous step with your answers still there, so you can change them. The building screens are skipped going back; a build in progress is cancelled so it cannot jump forward afterwards; the Android hardware back button does the same. Once the trip is created (the reminders step) there is no Back.
- **Welcome (before sign-in, first launch only):** 3 short animated screens: a looping preview of the product, the group-decision idea, and "Let's start with a dream". Seen once, stored on the phone (`welcomeSeen`).
- **Dream first run (5 questions, after sign-in):** dream destination ("If you had a chance to travel to anywhere in the world, where would it be?", searchable list), home country, city and airport (the currency follows the home country), who is coming (with group size), interests (up to 5) and style (Lean, Comfortable, Treat myself). Each answer saves at once and shows a short reaction line. Passport and residence are no longer asked up front; they are asked when needed (Home checklist, `/onboarding?part=passport`).
- **Building your trip:** a loading screen with real progress steps while `GET /onboarding/preview` runs.
- **Guided tour (`/tour`):** five tappable cards: best days to go, flights from home (opens the flight detail page), plan it with AI (3-day draft), Memories (sample album with six bundled CC0 stock photos from Wikimedia Commons, tagged "Example"; credits in `apps/mobile/assets/images/memories/CREDITS.md`) and bookings that file themselves (Gmail sync example). Anything that has no live data is tagged "Example". Gmail is not requested during onboarding.
- **Passport, just in time:** a card on a trip's screen asks for the passport country ("Add" opens `/onboarding?part=passport`, "Later" hides it on this phone). Component `components/PassportPrompt.tsx`.
- **Start exploring:** Home shows the dream trip as a draft ("Create this trip") and a getting-started checklist (save a flight or stay, create the trip, invite a friend, turn on reminders, add passport, share first photos, connect Gmail). "Hide" dismisses it for good (`checklist_dismissed`).
- *Older description of the 6-step flow below is superseded for first run; the "Finish your profile" mode is unchanged.*
- A 6-step animated first-run flow asks one question per screen: home, passport and residence, who you travel with (with group size), budget, currency and interests. Each step has Back, Skip and a progress bar. Each answer is saved the moment you tap, and the flow resumes where you left off. It ends with a "Setting up" screen and a "You are set" summary with "Create my first Travel Space" and "Explore Discover". Reduce Motion swaps the slides for a short fade. The summary shows home, passport, budget and interests and says the rest can be added from Profile.
- **Finish your profile:** Profile shows "Finish your profile (N)" while later questions are unanswered. It opens the same flow with only the other steps: trip length and date flexibility, nightly spend, stay types and priority, flight preferences, pace, climate, food and access needs and provider priority. This mode does not change the resume point and returns to Profile when done.
- The flow no longer asks about notifications. The phone permission is asked after the first trip is created, see [Notifications and push](notifications-and-push.md).
- Profile now shows a compact summary of these answers with "Edit travel preferences" (re-opens the flow). Language, time zone and the older detailed editors sit under "Language, time zone and details".
- Later, Profile lets you change: language, home currency, time zone (follow the phone or pick one), budget level, travel style, interests, food, stays and accessibility notes.
- Further settings: home country, residency country, passport nationality, trip type, pace, climate, available time and whether home or destination providers come first.
- A switch turns notifications on or off.

## How it works
- The profile is one row per user in `user_preferences`, read and written through `GET` and `PUT /preferences`. A user with no row gets one created on first read.
- `PUT` changes only the fields the client sent, so an older app build never wipes newer fields.
- Choice fields are limited by the API: `budget_level` is shoestring, mid, comfort or luxury; `pace` is relaxed, balanced or packed; `climate` is warm, mild, cold or any; `trip_type` is holiday, long_term, living_abroad or mixed; `provider_priority` is home or destination.
- `locale` is a language tag such as `en` or `pt-BR`. Country fields are two letters and are upper-cased. `accessibility_notes` is capped at 1000 characters.
- Time zone: the app sends the phone's zone in the `X-Timezone` header. With `timezone_auto` on, the server follows it. Picking a different zone by hand switches `timezone_auto` off. Switching it back on takes the phone's zone straight away.
- Home currency and time zone are validated before saving.
- New planning inputs (all optional): `home_city`, `nearest_airport` (3 letters, upper-cased), `travelling_party` (solo, couple, family, friends), `group_size` (1 to 20), `trip_length` (weekend, week, two_three_weeks, month_plus, open), `date_flexibility` (fixed, few_days, flexible_month), `nightly_spend` (whole number in the traveller's home currency, up to 50,000,000), `stay_priority` (price, rating, closeness), `flight_stops` (direct, one, any), `flight_times`, `preferred_airlines`, `preferred_providers` (tag lists), `flight_sort` (cheapest, fastest, best_match) and `onboarding_step` (0 to 40, resume point).
- Home pickers: home country, home city and nearest airport are dropdowns that depend on each other. The city list is the chosen country's main cities and the airport list is that city's airports (data in `apps/mobile/lib/places.ts`, about 59 countries). Changing the country clears the city and airport; picking a city fills its first airport. A typed city, or a typed 3-letter airport code, is accepted when it is not listed. Choosing a home country also suggests its currency.
- Order: the currency step comes before Typical spend per night. The spend stepper starts at roughly 80 US dollars worth and steps by a round amount in the chosen currency (for example 1,000 for yen); changing currency resets the spend to that currency's starting value.
- Wireframe mapping: Lean = shoestring, Comfortable = comfort, Treat myself = luxury; Cool = cold. Accessibility tags are joined into `accessibility_notes`.
- `onboarding_complete` is true when home country is set and either a passport nationality is set or `onboarding_done` is true (set at the end of the dream flow), so passport is no longer a gate.
- New fields: `dream_destination`, `dream_country` (2 letters), `onboarding_done`, `checklist_dismissed`.
- `GET /onboarding/preview?destination=&country=` returns best months to go (cached fares), flights from the home airport, an itinerary draft (up to 7 days), up to 3 stay options and `live` flags saying which parts are real. Missing data is shown as "Example", never invented as the user's own.
- Checklist detection: saved item from `GET /saved-listings`, a trip existing, passport and reminders from preferences; invite, photos and Gmail count once the person opens that place (local flag in AsyncStorage).
- Known gaps:
  - Notifications are one on/off flag; per-type toggles are not modelled.
  - Nothing consumes the new planning inputs yet; Discover and the planner will.
  - Which screens consume each preference field (for example interests) was not traced in full; the assistant context uses some of them, see [AI companion](ai-companion.md).

## Screens and components
- Current first run: `apps/mobile/app/onboarding.tsx` (`backTo()` picks the step Back returns to; a `BackHandler` listener covers Android), `components/onboarding/FlightMap.tsx` (map, route, plane, progress), `components/onboarding/parts.tsx` (question pieces), `lib/geo.ts` (map position of a place). `components/onboarding/Backdrop.tsx` was removed. The items below are from earlier versions.
- `apps/mobile/components/Welcome.tsx`, `components/BuildingTrip.tsx`, `app/tour.tsx`, `components/GettingStarted.tsx` (checklist and dream draft on Home).
- `apps/mobile/app/onboarding.tsx` (first-run steps `FIRST_RUN`, the `part=more` steps `MORE`, setting-up and summary screens).
- `apps/mobile/components/TravelProfile.tsx` (profile settings), shown in `apps/mobile/app/(tabs)/profile.tsx` (summary card with Edit).

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /preferences | Read own travel profile | Signed-in user |
| PUT | /preferences | Update the fields sent | Signed-in user |
| GET | /onboarding/preview | Best days, flights, suggested dates and a personalised itinerary draft for a dream destination | Signed-in user |
| POST | /onboarding/events | Funnel event `{step, action: reached/skipped/finished}` (204) | Signed-in user |

Under `/api/v1`, in `apps/api/app/api/v1/routes/account.py`. The request model is `PreferenceIn` in `apps/api/app/schemas.py`.

## Data
`user_preferences`: home_currency, locale, timezone, timezone_auto, budget_level, travel_style, interests, food_preferences, accommodation_preferences, accessibility_notes, notifications_enabled, home_country, residency_country, passport_nationality, trip_type, pace, climate, available_time, provider_priority, home_city, nearest_airport, travelling_party, group_size, trip_length, date_flexibility, nightly_spend, stay_priority, flight_stops, flight_times, preferred_airlines, flight_sort, preferred_providers, onboarding_step, dream_destination, dream_country, onboarding_done, checklist_dismissed (migration e5b9d2a7c314).

## Settings
None specific. `PUSH_ENABLED` affects the notification switch, see [Notifications and push](notifications-and-push.md).

## Tests
`test_onboarding_profile.py`, `test_profile_preferences.py`, `test_timezones.py`, `test_onboarding_dream.py` in `apps/api/tests`.

## History
- 2026-12-21 (be164ad) Back control on every step after the first.
- e757d8b 2026-12-16 Visual redesign of the first run: world map with a live route replaces the animated backdrop, draggable sliders, calmer error notes. Questions, saved answers and API calls unchanged.
- 339da1f 2026-12-15 Personalised animated onboarding with live dates and itinerary.
- (uncommitted) 2026-12-07 Dream onboarding: welcome, 5 dream questions, building screen, guided tour, Home checklist and dream draft; passport made just-in-time.
- d27a666 2026-12-06 UI/UX plan build: 6-step first run; the other questions moved to "Finish your profile"; notifications step removed.
- 8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.
- (uncommitted) 2026-12-04 Cascading country, city and airport dropdowns; currency asked before nightly spend, which is in the home currency (API limit raised).
- (uncommitted) 2026-12-04 16-step animated onboarding, planning inputs, profile summary (migration c7e1a9d3b5f2).
- 84bbeea 2026-12-02 Add travel profile settings: language, time zone override, budget, interests, food, stays and accessibility.

## Known issues
- Fixed 2026-12-16: "about a week" is 6 nights (`NIGHTS_BY_LENGTH` in `apps/api/app/services/onboarding_preview.py`).

## Related
[Sign-in and account](sign-in-and-account.md), [Time zones](time-zones.md), [Currency and FX](currency-and-fx.md), [Trip suggestions](trip-suggestions.md)

**2026-12-08:** fixed: a partial preferences save no longer resets `home_currency` to USD (the upper-casing was marking the field as sent). The just-in-time passport card now re-checks on focus and disappears once the passport is saved.

*Last reviewed: 2026-12-21 · be164ad.*
