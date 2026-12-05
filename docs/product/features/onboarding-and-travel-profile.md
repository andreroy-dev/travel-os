# Onboarding and travel profile

> Tell the app how you like to travel once, and it uses that for suggestions, the home screen and time zones.

## What it does (for users)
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
- `onboarding_complete` is still true when home country and passport nationality are set; skipping those steps brings the flow back next launch.
- Known gaps:
  - Notifications are one on/off flag; per-type toggles are not modelled.
  - Nothing consumes the new planning inputs yet; Discover and the planner will.
  - Which screens consume each preference field (for example interests) was not traced in full; the assistant context uses some of them, see [AI companion](ai-companion.md).

## Screens and components
- `apps/mobile/app/onboarding.tsx` (first-run steps `FIRST_RUN`, the `part=more` steps `MORE`, setting-up and summary screens).
- `apps/mobile/components/TravelProfile.tsx` (profile settings), shown in `apps/mobile/app/(tabs)/profile.tsx` (summary card with Edit).

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /preferences | Read own travel profile | Signed-in user |
| PUT | /preferences | Update the fields sent | Signed-in user |

Under `/api/v1`, in `apps/api/app/api/v1/routes/account.py`. The request model is `PreferenceIn` in `apps/api/app/schemas.py`.

## Data
`user_preferences`: home_currency, locale, timezone, timezone_auto, budget_level, travel_style, interests, food_preferences, accommodation_preferences, accessibility_notes, notifications_enabled, home_country, residency_country, passport_nationality, trip_type, pace, climate, available_time, provider_priority, home_city, nearest_airport, travelling_party, group_size, trip_length, date_flexibility, nightly_spend, stay_priority, flight_stops, flight_times, preferred_airlines, flight_sort, preferred_providers, onboarding_step.

## Settings
None specific. `PUSH_ENABLED` affects the notification switch, see [Notifications and push](notifications-and-push.md).

## Tests
`test_onboarding_profile.py`, `test_profile_preferences.py`, `test_timezones.py` in `apps/api/tests`.

## History
- (uncommitted) 2026-12-06 UI/UX plan build: 6-step first run; the other questions moved to "Finish your profile"; notifications step removed.
- 8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.
- (uncommitted) 2026-12-04 Cascading country, city and airport dropdowns; currency asked before nightly spend, which is in the home currency (API limit raised).
- (uncommitted) 2026-12-04 16-step animated onboarding, planning inputs, profile summary (migration c7e1a9d3b5f2).
- 84bbeea 2026-12-02 Add travel profile settings: language, time zone override, budget, interests, food, stays and accessibility.

## Related
[Sign-in and account](sign-in-and-account.md), [Time zones](time-zones.md), [Currency and FX](currency-and-fx.md), [Trip suggestions](trip-suggestions.md)

*Last reviewed: 2026-12-06 against commit 975486b + uncommitted.*
