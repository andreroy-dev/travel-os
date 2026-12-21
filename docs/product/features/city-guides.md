# City guides
> One short guide per city, written once by the model and shared by every user, so the planner and the companion know a city's neighbourhoods, costs and sights without a fresh model call per person.

## What it does (for users)
- The planner's day themes and the companion's answers for a trip's current city are based on a city guide: neighbourhoods, typical costs, must-sees, food areas, day trips, transport tips, safety notes and where to stay.
- A guide is made once for a city and shared. Everyone who plans a trip to that city uses the same guide.
- Guides are general knowledge about a place. They never contain anyone's bookings, names, documents or trip details.
- A guide is refreshed after 180 days the next time it is needed.

## How it works
- **Creation** (`services/city_guides.py`, `get_or_create`). The planner calls it for up to 3 stops of a draft, only when the model gateway is on. If no guide exists, the model writes one (task `city_guide`, up to 3000 output tokens) from the city name and country code only. The answer is cleaned in code: only the known keys are kept (summary, typical costs, neighbourhoods, must-sees, food areas, day trips, transport tips, safety, where to stay).
- **Reuse.** Later drafts for the same city read the stored guide and make no model call until it is 180 days old.
- **Companion.** The assistant only reads an existing guide for the trip's current city (or the first city of the trip). It never creates one, so a chat question makes no extra guide call.
- **Limits.** Guide calls do not count against the user's own AI quota or monthly message count, because they are shared. They do count toward the global AI spend ceiling, and they are logged with task `city_guide` in `ai_usages`.
- **Failure.** If the model is off, errors, hits a quota stop or returns something unusable, the draft or chat carries on without a guide. A stale guide is kept as it is when its refresh fails.

## Data
- `city_guides` (`CityGuide`, `models/places.py`): `city_key` (unique: the lowercased city name and country code, for example `lisbon, pt`), `city`, `country_code`, `content` (JSON), `model`, `created_at`, `refreshed_at`. Created by migration `f8a2c6e0b4d9`.

## Settings
Uses the model gateway settings (`ANTHROPIC_*` when set, otherwise the free and paid routes, see [AI companion](ai-companion.md)) and the global ceiling (`AI_GLOBAL_DAILY_SPEND_CAP_USD`, `AI_GLOBAL_MONTHLY_SPEND_CAP_USD`). No setting of its own.

## Tests
`apps/api/tests/test_city_guides.py` (guide creation, cleaning to the known keys, reuse and refresh).

## History
- Uncommitted, after 769761a (2026-12-21): new feature. Shared guides in the planner, read-only use in the companion.

## Related
[AI planner](ai-planner.md), [AI companion](ai-companion.md), [Premium and costs](premium-and-costs.md)

*Last reviewed: 2026-12-21 · uncommitted (after 769761a): new page.*
