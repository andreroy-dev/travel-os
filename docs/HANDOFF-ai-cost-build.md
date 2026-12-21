# Handoff: cheaper AI, city guides, Apple Maps and free photos

Started 2026-12-21. This file is the build plan for finishing the work in another Claude Code session. Read the root `CLAUDE.md` and `apps/mobile/AGENTS.md` first and follow them, especially the documentation rule.

## Goal

The target is about $6 a month in AI cost at 1,000 active users, with answers as good as now or better. The only costs we should pay for are storage (R2) and AI. Nothing goes to Google.

- The trip assistant and the itinerary drafter use Claude Haiku 5.5 with prompt caching.
- Itineraries are grounded in a city guide that is written once per city and reused by every user.
- Place search uses the Apple Maps Server API, which is free up to 25k calls a day. Until its key exists, it stays off.
- Place photos come free from Wikimedia, are stored in R2 as WebP and are shown on Discover and home with credits.

## Already done (committed)

- `apps/api/pyproject.toml` and `uv.lock`: added `anthropic>=1.0`. Version 2.23.0 is installed.
- `apps/api/app/core/config.py`:
  - New settings:
    - `anthropic_api_key`;
    - `anthropic_model = "claude-haiku-5-5"`;
    - `anthropic_price_input_per_m = 0.10`;
    - `anthropic_price_output_per_m = 0.50`;
    - `anthropic_max_tokens = 1500`;
    - `anthropic_effort = "low"`.
  - New setting `free_monthly_drafts = 3`. It is not enforced yet.
  - `ai_monthly_request_limit` went from 60 to 40.
  - `ai_global_monthly_spend_cap_usd` went from 60 to 15.
- The user says `ANTHROPIC_API_KEY` has been added in Render's Environment for service `travel-os`. Check that the name exists with the Render connector's `list_environment_variables`. Read the names only and never print values.

**Not done:** no gateway code has changed. Tests have not been run since the config defaults changed, so a test that asserts 60 or 60.0 may now fail. Fix those tests to match the new values.

## Claude API facts (from the claude-api skill; don't guess)

- Model string: `claude-haiku-5-5`.
- Prices are per million tokens: $0.10 input and $0.50 output for prompts of 100K tokens or fewer. Above that, $0.50 and $2.50.
  - Cache reads cost 0.1 × input.
  - 5-minute cache writes cost 1.25 × input.
  - 1-hour writes cost 2 × input.
  - The Batch API is 50% off.
- Haiku 5.5 rejects these with a 400:
  - `temperature` and other non-default sampling parameters. The SDK 2.23 `messages.create` signature has no `temperature`.
  - `budget_tokens`.
  - Assistant prefill: the last message must not be an assistant message.
- Thinking is adaptive and on by default. Set its depth with `output_config={"effort": "low"}`. `thinking={"type": "disabled"}` is allowed at effort high or below. Thinking tokens bill as output.
- A response can start with `thinking` blocks. Read only blocks where `type == "text"`.
- `stop_reason == "refusal"` can happen and there is no server-side fallback. Treat it as a failure and fall through to the next route.
- Caching: put `cache_control: {"type": "ephemeral"}` on the last stable block, such as the system prompt text block. The minimum cacheable prefix is 512 tokens; shorter prefixes silently won't cache. Never put timestamps or unsorted JSON before the breakpoint. Use `json.dumps(..., sort_keys=True)`.
- Usage fields: `usage.input_tokens` (uncached), `usage.cache_read_input_tokens`, `usage.cache_creation_input_tokens` and `usage.output_tokens`.
- Client: `anthropic.Anthropic(api_key=..., timeout=..., max_retries=1)`. Catch `anthropic.APIError`, which covers connection and status errors.

## Remaining steps

### Step 2: Anthropic route in the gateway (`apps/api/app/services/gateway.py`)

1. Change `enabled()` so it returns true when `anthropic_api_key` is set, as well as on the existing keys. The kill switch still wins.
2. Add `kind: str = "openai"` to `Route`.
3. Replace the single route with `routes_for(plan) -> list[Route]`:
   - When `anthropic_api_key` is set, the first route is Anthropic: models `(anthropic_model,)` at the anthropic prices.
   - After it comes the existing `route_for(plan)`:
     - Groq for free users;
     - OpenAI for everyone else.
   - Free users must never reach the paid OpenAI route.
   - Keep `route_for` because tests use it.
4. Add `_call_anthropic(route, model, messages, timeout)`:
   - Convert the OpenAI-style messages:
     - Join every `role == "system"` content into one system text block with `cache_control` ephemeral.
     - Keep the user and assistant turns, merging consecutive turns with the same role.
     - Drop a trailing assistant turn.
   - Call `client.messages.create(model=..., max_tokens=s.anthropic_max_tokens, system=[...], messages=[...], output_config={"effort": s.anthropic_effort})`.
   - Raise `ValueError` on a refusal or on empty text.
   - Return the text and a usage dict.
5. Change `cost_micro_usd` for Anthropic so it computes `input*pi + cache_read*pi*0.1 + cache_write*pi*1.25 + output*po`.
   - Log `prompt_tokens` as the total input: uncached + read + write.
6. Change `complete()` to loop over `routes_for(plan)`, then over each route's models.
   - Log every failure as an `AiUsage` row with `status="error"`, as now.
   - Return on the first success.
7. Tests in `apps/api/tests/`. Monkeypatch `_call_anthropic` or the SDK client so no network is used. Cover:
   - Anthropic is preferred when its key is set.
   - It falls back to Groq for free users and OpenAI for paid users.
   - Free users never hit OpenAI.
   - Cost math includes cache tokens.
   - Refusal leads to fallback.
   - `temperature` is never sent.

### Step 2b: enforce the new free limits

- Add `ai_monthly_drafts: int | None` to `plans.Limits`. Free and keeper plans get `s.free_monthly_drafts`; premium gets `None`, meaning unlimited.
- Before the planner's draft endpoint calls the model, count this month's `AiUsage` rows where `task == "planner_draft"`, `status == "ok"` and the user matches. Raise a 429 when the count reaches the limit, with this message: "You've used this month's 3 free itinerary drafts."
- Return `drafts_used` and `drafts_limit` from `usage_summary`. If the mobile app shows usage, show them there too.
- Add tests.

### Step 3: city guides (one per city, shared by everyone)

- New model `CityGuide` in `app/models/entities.py`. Columns:
  - `id`;
  - `city_key` (unique; lowercased "city, CC");
  - `country_code`;
  - `content` (JSON: neighbourhoods, must-sees, food areas, day-trip ideas, typical costs, transport tips, safety, best areas to stay);
  - `model`;
  - `created_at`;
  - `refreshed_at`.
- Add an Alembic migration in `apps/api/migrations/versions/`. Take `down_revision` from `alembic heads`.
- New service `app/services/city_guides.py`:
  - `get_or_create(session, city, country_code)` generates the guide once with Haiku 5.5. Use `output_config.format` JSON or strict instructions plus `json.loads` with validation. Count it against a system user or log it with `task="city_guide"`.
  - Cache the guide forever and refresh it after 180 days.
  - Optionally pre-generate the top cities with the Message Batches API for 50% off, as a script in `apps/api/scripts/`.
- `planner.py`:
  - `_themes` and the `make_brief` prompt get the guide as a cached system block, so day themes name real neighbourhoods and sights.
  - `_options` still uses real listings only and invents nothing.
  - The guide supplies titles and notes for each day's theme.
- `assistant.py` `_model_reply`: put the guide for the trip's current city in the cached system block, ahead of the per-turn context JSON.
- Tests: generate once, then reuse; the planner uses the guide; a gateway failure falls back to the rules-based answer.

### Step 4: Apple Maps place search (off until a key exists)

- The user has applied to the Apple Developer Program and has no Maps key yet.
- Add settings `apple_maps_team_id`, `apple_maps_key_id` and `apple_maps_private_key` (the .p8 contents, set only in the Render env).
- Mint a Maps token by signing a JWT with ES256. PyJWT and cryptography are already dependencies.
  - Exchange it at `https://maps-api.apple.com/v1/token` for an access token. Cache that token until it expires.
- Provider `app/services/apple_maps.py`, a `NormalizedListing` provider like `google_places.py`, using `/v1/search` with the query, a location bias and the language.
  - It returns no photos: `images=()`.
  - Register it in the provider registry. Use it in place of Google when configured.
- Turn off Google spending:
  - Check whether `google_places.py` has a monthly cap. It may not.
  - Make Google search and `place_photos.py` (Google photos) run only when explicitly enabled, through a new `google_places_enabled: bool = False` setting.
  - The goal is no Google charges.
- Tests with mocked HTTP.

### Step 5: free photo pipeline into R2

- New model `PlacePhoto`. Columns:
  - `id`;
  - `place_key` (normalised name + city, or a Wikidata QID);
  - `source` (`wikidata`, `wikipedia` or `commons`);
  - `source_url`;
  - `author`;
  - `license`;
  - `license_url`;
  - `r2_key_small`;
  - `r2_key_large`;
  - `width`;
  - `height`;
  - `created_at`.
- Add a migration.
- Service `app/services/place_media.py`. Look up in this order:
  1. Wikidata entity search, then claim P18 for the image file name.
  2. The Wikipedia REST `page/summary` `originalimage`.
  3. Commons geosearch near the place's coordinates.
  - Get the licence and author from Commons `imageinfo` with `extmetadata`.
  - Skip any file that isn't CC or public domain.
  - Send a descriptive User-Agent: "Vyago/1.0 (https://vyago.app)". Never send the user's email.
- Download the image, then resize to two WebP sizes: 400 px and 1200 px wide.
  - Pillow is not a dependency yet. Add it with `uv add pillow`.
- Upload with `app/services/object_store.py` (boto3, already configured for R2 bucket `vyago-media`).
  - Serve through presigned GET or a public bucket URL, whichever `object_store` already supports.
- Run lookups in the background (FastAPI BackgroundTasks) or lazily on the first request. Never block a search response for more than about 1 second.
- Remember R2 storage rises from $0.015 to $0.0185 per GB-month in 2027 (see memory). Images about 80 KB each are fine.

### Step 6: show photos on Discover and home (mobile)

- The API adds `photo` (`url_small`, `url_large`, `author`, `license`, `source_url`) to Discover results and home destination cards.
- `apps/mobile/components/discover/parts.tsx`: `ResultCard` and `PhotoCarousel` use the stored photo and show a small credit line, such as "Photo: Author, CC BY-SA 4.0".
  - `app/discover/listing.tsx` line 59 currently fetches `/places/photos` (Google). Switch it to the stored photos.
- Expo is SDK 58. Before using any Expo API, read the versioned docs at https://docs.expo.dev/versions/v58.0.0/. Use `expo-image` if it's already installed.
- Run `npx expo lint` and `npx tsc --noEmit` in `apps/mobile`.

### Step 7: tests, docs, commit

- Run `cd apps/api && uv run pytest -q` and `uv run ruff check .`. Testing was meant to run on a Sonnet subagent.
- Docs, written by a Haiku or Sonnet subagent and never Opus. Update all of these:
  - `docs/product/features/` pages for the assistant, planner, Discover and plans/limits;
  - `api-reference.md`;
  - `data-model.md` (`CityGuide`, `PlacePhoto`);
  - `mobile-app.md`;
  - `configuration-and-operations.md` (every new setting by name only, never values; Google now off by default; the Apple Maps key setup);
  - `architecture.md`;
  - a new row at the top of `docs/product/EDIT_LOG.md`, with its "Logged through commit" line moved forward;
  - each touched page's "Last reviewed" line.
- Mirror the changed pages to Confluence: personal site, space MFS, parent 655361, through the "Atlassian (Personal)" connector. Never use the Simplelyft space.
- Commit only when the user asks.
  - Never stage `.claude/launch.json` or `.wrangler/`.
  - End commit messages with the Co-Authored-By line the session gives you.
- After deploying, check Render logs for Anthropic errors, then send one chat message on a test trip and check that `ai_usages` gets a row with model `claude-haiku-5-5` and a non-zero cost.

## Cost check to keep in mind

At 1,000 active users with 40 messages and 3 drafts each, the worst case is held by the per-user $0.015 monthly cap, which gives at most $15 a month. The global $15 ceiling backs that up. Typical use should land around $4–6 a month.
