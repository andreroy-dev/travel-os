# Settings and calendar export
> Units, look, language, currency and time zone in one place, plus a calendar file for any trip.

## What it does (for users)
- **More settings** (Profile): language, home currency, time zone, distance in kilometres or miles, the Appearance row (Android only: System default, Light or Dark; iPhone follows the phone's setting, see [Dark mode and appearance](dark-mode-and-appearance.md)), and whether prices come from your home country or the destination.
- **Haptics** (Profile, Haptics and motion): a switch that turns the app's small taps off on this phone only (stored on the device, not on the server).
- The Profile row formerly called Premium is now "Subscription" (plan, AI allowance, storage).
- **Export to calendar:** pick a trip and share an .ics file to Apple Calendar, Google Calendar or Outlook. Each booking becomes an all-day event; planned items are tentative.
- The Profile travel-profile card counts answered questions from the server (14 questions).

## How it works
- `user_preferences.distance_unit` (km|mi), `appearance` (light|dark|auto), saved with `PUT /preferences`; null is ignored. On Android the app applies the look with `Appearance.setColorScheme` (`lib/appearance.ts`) at start and on change; on iPhone the saved value is ignored.
- `PreferenceOut.profile_answered` / `profile_total` count the 14 profile questions.
- `GET /travel-spaces/{id}/calendar.ics` (any member) builds RFC 5545 text in `services/calendar_export.py` (escaping, line folding, all-day end the day after the last day, TENTATIVE or CONFIRMED).
- The phone fetches the file with its token, writes it to cache and opens the share sheet (`expo-file-system`, `expo-sharing`).

Known gaps: the language setting is stored but app text is English only; not yet tried on a phone.

## Screens and components
`app/settings.tsx`, `app/appearance.tsx` (Android), entry row in `app/(tabs)/profile.tsx`.

## Tests
`apps/api/tests/test_settings_notifications.py` (units, appearance, profile progress, ICS export).

Last reviewed: 2026-12-06, uncommitted (on top of 326b551)
