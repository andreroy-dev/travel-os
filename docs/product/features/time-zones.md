# Time zones

> Every booking keeps its real moment in time plus the zone of each end, and "today" follows the traveller's phone.

## What it does
- Bookings show local times at each place (departure in the departure zone, arrival in the arrival zone).
- "Today" on Home and in the assistant follows the phone's zone, then the saved profile zone, then UTC.
- Profile has a time zone override (auto-follow the phone, or pick a zone).

## How it works
- A booking stores UTC instants, `timezone` (start place) and `end_timezone` (defaults to start). When no zone is known, the email's wall-clock time is stored labelled as UTC, so showing it in UTC reproduces the email.
- Zones are found offline from IATA codes, city names and coordinates (airportsdata package, plus a small alias table) in `apps/api/app/services/timezones.py`.
- The app sends the phone zone in the `X-Timezone` header. `get_current_user` (apps/api/app/api/deps.py) copies it to the saved zone while `timezone_auto` is on; `get_today` reads the header, then the saved zone, then UTC. Invalid names are ignored.
- Profile saves validate the zone name (`ensure_timezone`).

## API
Header `X-Timezone` on authenticated calls. Profile zone fields are saved through the account profile endpoint (see [API reference](../api-reference.md)).

## Data
`timezone`, `end_timezone` on bookings; `timezone`, `timezone_auto` on the travel preference. See [Data model](../data-model.md).

## Known gaps
- The assistant context uses the UTC date, so "today" can be a day off near midnight far from UTC (see [AI companion](ai-companion.md)).

## Related
[Bookings](bookings.md), [Home dashboard](home-dashboard.md), [Onboarding and travel profile](onboarding-and-travel-profile.md)

*Last reviewed: 2026-12-02 against commit 662e5b6.*
