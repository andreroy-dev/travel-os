# Onboarding and travel profile

> Tell the app how you like to travel once, and it uses that for suggestions, the home screen and time zones.

## What it does (for users)
- A short first-run flow asks about your home, currency and how you travel.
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
- Known gaps:
  - Which screens consume each preference field (for example interests) was not traced in full; the assistant context uses some of them, see [AI companion](ai-companion.md).

## Screens and components
- `apps/mobile/app/onboarding.tsx` (first run).
- `apps/mobile/components/TravelProfile.tsx` (profile settings), shown in `apps/mobile/app/(tabs)/profile.tsx`.

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /preferences | Read own travel profile | Signed-in user |
| PUT | /preferences | Update the fields sent | Signed-in user |

Under `/api/v1`, in `apps/api/app/api/v1/routes/account.py`. The request model is `PreferenceIn` in `apps/api/app/schemas.py`.

## Data
`user_preferences`: home_currency, locale, timezone, timezone_auto, budget_level, travel_style, interests, food_preferences, accommodation_preferences, accessibility_notes, notifications_enabled, home_country, residency_country, passport_nationality, trip_type, pace, climate, available_time, provider_priority.

## Settings
None specific. `PUSH_ENABLED` affects the notification switch, see [Notifications and push](notifications-and-push.md).

## Tests
`test_onboarding_profile.py`, `test_profile_preferences.py`, `test_timezones.py` in `apps/api/tests`.

## History
- 8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.
- 84bbeea 2026-12-02 Add travel profile settings: language, time zone override, budget, interests, food, stays and accessibility.

## Related
[Sign-in and account](sign-in-and-account.md), [Time zones](time-zones.md), [Currency and FX](currency-and-fx.md), [Trip suggestions](trip-suggestions.md)

*Last reviewed: 2026-12-02 against commit 662e5b6.*
