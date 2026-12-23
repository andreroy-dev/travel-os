# Configuration and operations

Every setting Travel OS reads, and the step-by-step procedures for running, testing, deploying and operating it.

This page describes what the code and config files do today. It never contains secret values: it names a setting and says where it lives. Where something is inferred rather than confirmed, it says so.

## Configuration reference

### API settings (`apps/api/app/core/config.py`)

The API reads these from environment variables (and from `apps/api/.env` on a developer machine). "Required" means required in production; locally most have a safe default.

| Name | What it does | Required? | Where it is set |
|---|---|---|---|
| `ENVIRONMENT` | `development` or `production`. Production turns on the startup safety checks and forces dev login off. | Required in production | `render.yaml` (`production`); `.env` locally |
| `DATABASE_URL` | Database connection. SQLite locally (`sqlite:///./travelos.db`). In production it must be the Supabase Session pooler string with the scheme `postgresql+psycopg://`. SQLite is refused in production. | Required in production | Render dashboard (not in `render.yaml`); `.env` locally |
| `JWT_SECRET` | Signs the app's own tokens. Production refuses to start if it is still the default. | Required in production | Render generates it (`generateValue` in `render.yaml`); `.env` locally (32 or more characters for `dev-remote.sh`) |
| `JWT_TTL_DAYS` | Lifetime of the app's access tokens. Default 30. | Optional | Environment only |
| `TOKEN_ENCRYPTION_KEY` | Fernet key that encrypts stored Gmail tokens. It also derives the per-user keys that encrypt wallet documents and numbers (falls back to `JWT_SECRET` when unset), so losing it makes those unreadable. Keep it fixed: if it changes, every connected Gmail inbox is disconnected and people must reconnect. | Required in production | Render dashboard; `.env` locally (generation commands are in `.env.example`) |
| `CORS_ORIGINS` | Allowed browser origins. | Optional | `render.yaml` (`*`) |
| `SUPABASE_URL` | Supabase project URL. Used to verify Supabase tokens (JWKS) and for Storage. Production needs `SUPABASE_URL` or `SUPABASE_JWT_SECRET`, and Storage needs `SUPABASE_URL`. | Required in production | Render dashboard; `.env` locally |
| `SUPABASE_JWT_SECRET` | Legacy shared secret for verifying Supabase HS256 tokens. Not needed for projects on signing keys. | Optional | Environment only (not in `render.yaml`) |
| `SUPABASE_SERVICE_KEY` | Service key the API uses to write to Supabase Storage and to delete a person's Supabase login when they delete their account. Set it in production even when R2 stores the files; without it the account is deleted but its login stays, and the server logs an error. | Required in production for account deletion; for storage, needed unless the `R2_*` settings are set | Render dashboard; `.env` locally |
| `STORAGE_BUCKET` | Storage bucket name for uploaded documents. Default `documents`. The bucket must exist and be private. | Optional | `render.yaml` (`documents`) |
| `PHOTO_QUOTA_BYTES` | Shared-photo storage allowed per person. Default 1073741824 (1 GB, part of the $0.0335 free-person cost target). | Optional | Environment only |
| `PLAN_WEBHOOK_SECRET` | Shared secret a payment provider sends to `POST /plan/webhook`; also guards `GET /admin/costs`. Both return 404 when unset. | Optional | Environment only |
| `FREE_MAX_SPACES` | Active trips on the free plan, checked on creation only. Default 5. | Optional | Environment only |
| `PREMIUM_AI_DAILY_REQUEST_LIMIT`, `PREMIUM_AI_MONTHLY_REQUEST_LIMIT`, `PREMIUM_AI_MONTHLY_SPEND_CAP_USD` | Premium AI caps. Defaults 150, 3000 and 1.5. Free caps are the `AI_*` settings. | Optional | Environment only |
| `PREMIUM_PHOTO_QUOTA_BYTES` | Premium shared-photo storage per person. Default 107374182400 (100 GB). | Optional | Environment only |
| `KEEPER_PHOTO_QUOTA_BYTES` | Memory Keeper storage per person. Default 80530636800 (75 GB). | Optional | Environment only |
| `TRIP_PASS_WEEKEND_BYTES`, `TRIP_PASS_WEEK_BYTES`, `TRIP_PASS_MONTH_BYTES` | Pooled trip storage by Trip Pass tier. Defaults 8, 18 and 30 GB. Matching `_DAYS` settings give how long each lasts (10, 21, 45). | Optional | Environment only |
| `FILM_TEASER_CLIPS` | Clips in the free trip film teaser. Default 8. | Optional | Environment only |
| `VIDEO_MAX_FREE_BYTES`, `VIDEO_MAX_PASS_BYTES`, `VIDEO_MAX_KEEPER_BYTES`, `VIDEO_MAX_PREMIUM_BYTES` | Largest single video by plan. Defaults 100 MB, 1 GB, 2 GB, 5 GB. A trip with an active Trip Pass lifts everyone on it to the pass size. | Optional | Environment only |
| `VIDEO_SERVER_CEILING_BYTES` | What the server takes in one multipart request. Default 250 MB; it caps every plan on that route. Direct R2 uploads are not capped by it. | Optional | Environment only |
| `TRIP_MEDIA_GRACE_DAYS` | Days members can download a trip's media after its Trip Pass ends, before the removal job runs. Default 30. | Optional | Environment only |
| `PHOTO_MAX_BYTES` | Largest single shared photo. Default 41943040 (40 MB). | Optional | Environment only |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Cloudflare R2 credentials (API token with Object Read & Write on the one bucket). With all three set, files go to R2 and direct upload is on. Production accepts these instead of the Supabase storage pair. | Optional (preferred) | Render dashboard; `.env` locally |
| `R2_BUCKET` | R2 bucket name. Default `vyago-media` (private, no public access). | Optional | Render dashboard |
| `R2_ENDPOINT` | Override for the S3 endpoint (tests or a custom domain). Default `https://<account>.r2.cloudflarestorage.com`. | Optional | Environment only |
| `R2_UPLOAD_URL_SECONDS`, `R2_DOWNLOAD_URL_SECONDS` | Life of presigned upload (default 3600) and download (default 900) links. | Optional | Environment only |
| `UPLOAD_DIR` | Where uploads go on disk when Supabase Storage is not configured (local development). | Optional | Environment only |
| `DEV_LOGIN_ENABLED` | Allows email-only dev login. Default true, but it only works when `ENVIRONMENT=development`. | Optional | `.env` locally |
| `GOOGLE_CLIENT_ID` | Google OAuth client for the Gmail connection. | Required for Gmail | Render dashboard; `.env` locally |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret. | Required for Gmail | Render dashboard; `.env` locally |
| `GOOGLE_REDIRECT_URI` | Where Google sends people back after connecting Gmail (`/api/v1/integrations/gmail/callback` on the API's public URL, `https://api.vyago.app` in production). Must also be listed under Authorized redirect URIs in Google Cloud Console. | Required for Gmail | Render dashboard; `.env` locally; set automatically by `scripts/dev-remote.sh` |
| `GMAIL_SYNC_LIMIT` | Maximum messages read per inbox per sync. Default 100. | Optional | Environment only |
| `OPENAI_API_KEY` | Key for the assistant and email extraction. | Required for the assistant | Render dashboard; `.env` locally |
| `VIATOR_API_KEY` | Viator Partner API (affiliate) key. Turns on live activity listings; empty keeps Viator as a link card only. `VIATOR_BASE_URL` overrides the API address. | Optional | Render dashboard |
| `LITEAPI_API_KEY` | LiteAPI key. Turns on live hotel rates for stays. `LITEAPI_BASE_URL` overrides the API address; `LITEAPI_BOOKING_DOMAIN` sets a white-label booking domain. | Optional | Render dashboard |
| `TRAVELPAYOUTS_TOKEN` | Travelpayouts Data API token. Turns on Aviasales flight fares (cached, labelled "Recent price"). | Optional | Render dashboard |
| `TRAVELPAYOUTS_MARKER`, `TRAVELPAYOUTS_TRS` | Travelpayouts partner marker and project id, used to tag affiliate links. | Optional | Render dashboard |
| `TP_PROGRAM_BOOKING`, `TP_PROGRAM_AGODA`, `TP_PROGRAM_TRIP_COM`, `TP_PROGRAM_HOSTELWORLD`, `TP_PROGRAM_OMIO`, `TP_PROGRAM_12GO`, `TP_PROGRAM_GETYOURGUIDE`, `TP_PROGRAM_KLOOK` | Travelpayouts programme id per partner. A link card is affiliate-tagged only when its id and the marker are set. | Optional | Environment only |
| `GOOGLE_PLACES_API_KEY` | Google Places API (New) key. Turns on place search only together with `GOOGLE_PLACES_ENABLED=true`. | Optional | Render dashboard |
| `GOOGLE_PLACES_ENABLED` | Master switch for Google place search and Google place photos. Default `false`, so Google is off until this is set to `true`. | Optional | Environment only |
| `APPLE_MAPS_TEAM_ID`, `APPLE_MAPS_KEY_ID`, `APPLE_MAPS_PRIVATE_KEY` | Apple Maps Server API credentials (team id, key id, and the ES256 private key). Turns on the `apple_maps` place provider only when all three are set. It returns no photos. From 2026-12-22 the same credentials also geocode address-only itinerary items for the trip map (`GET /map/points?mode=itinerary`, at most 8 lookups per request, coordinates saved). Without them no server lookup is made. | Optional | Render dashboard |
| `GOOGLE_PHOTOS_MONTHLY_CAP` | Google place photos fetched per month before the server stops. Default 900 (Google's free allowance is 1,000). Uses `GOOGLE_PLACES_API_KEY`. | Optional | Environment only |
| `GOOGLE_PHOTO_LOOKUPS_MONTHLY_CAP` | Google Text Search (Pro) lookups per month for place photos. Default 4500 (free allowance 5,000). | Optional | Environment only |
| `GOOGLE_PHOTOS_PER_PLACE` | Photos returned per place. Default 4. | Optional | Environment only |
| `GOOGLE_MAPS_EMBED_KEY` | Maps Embed API key for an in-app Street View link. It reaches the phone inside the embed URL, so restrict it to the Maps Embed API. Off while empty. | Optional | Render dashboard |
| `PROVIDER_TIMEOUT_SECONDS` | Time each live provider gets per search. Default 10. | Optional | Environment only |
| `PRICE_WATCH_MINUTES` | Minimum minutes between price checks of one decision option. Default 60. | Optional | Environment only |
| `PRICE_WATCH_MIN_CHANGE_PCT` | Smallest price move, in percent, that updates an option and alerts the trip. Default 1.0. | Optional | Environment only |
| `OPENAI_MODEL` | Model name. Default `gpt-4o-mini`. | Optional | Environment only |
| `AI_DAILY_REQUEST_LIMIT` | Free-plan model calls allowed per user per day. Default 8. | Optional | Environment only |
| `AI_MONTHLY_REQUEST_LIMIT` | Free-plan model calls per user per calendar month (UTC). Default 40. | Optional | Environment only |
| `FREE_MONTHLY_DRAFTS` | Model-written itinerary drafts a free (or keeper) user may make per calendar month. Default 3. Over the limit the planner returns 429 `draft_limit`. Premium is unlimited. | Optional | Environment only |
| `ANTHROPIC_API_KEY` | Key for the Anthropic route (Claude Haiku 5.5). When set, it is the first model route for every plan. Unset, the OpenAI and open-model routes are used as before. | Optional (turns the route on) | Render dashboard; `.env` locally |
| `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT`, `ANTHROPIC_MAX_TOKENS` | Model name (default `claude-haiku-5-5`), effort level sent with each call (default `low`), and the output token cap (default 1500). | Defaults set | Environment only |
| `ANTHROPIC_PRICE_INPUT_PER_M`, `ANTHROPIC_PRICE_OUTPUT_PER_M` | Dollar price per million tokens for the Anthropic model. Defaults 0.10 and 0.50. Change them with `ANTHROPIC_MODEL`, or the spend cap counts the wrong cost. | Defaults set | Environment only |
| `AI_MONTHLY_SPEND_CAP_USD` | Free-plan hard monthly spend cap per user, in US dollars, from logged token cost. Default 0.015. | Optional | Environment only |
| `OPENAI_BASE_URL` | Base URL of the main model vendor. Default `https://api.openai.com/v1`. | Optional | Environment only |
| `FREE_AI_API_KEY`, `FREE_AI_BASE_URL`, `FREE_AI_MODEL`, `FREE_AI_FALLBACK_MODEL` | Open-weights model route for free people (any OpenAI-compatible host such as Groq, Together, Fireworks, DeepInfra or OpenRouter). Needs the key and the model; free people never fall back to the paid vendor. Base URL defaults to Groq's endpoint and the model defaults to `openai/gpt-oss-20b` (no fallback by default). | Optional | Render dashboard (key) |
| `FREE_AI_FALLBACK_PRICE_INPUT_PER_M`, `FREE_AI_FALLBACK_PRICE_OUTPUT_PER_M` | Price per million tokens of `FREE_AI_FALLBACK_MODEL` when it differs from the main model (for example a larger model). Both must be set; unset means the main model's price is used for the fallback too, which would under-count its cost. | Optional | Environment only |
| `EXPO_PUBLIC_REVENUECAT_KEY` (or `_IOS_KEY` / `_ANDROID_KEY`) | RevenueCat public SDK key, read by the mobile app at build time. A `test_` key uses RevenueCat's Test Store. Not set: purchases stay off and the paywall shows list prices. Set in `apps/mobile/.env` locally and as an EAS environment variable for builds. | Optional | `apps/mobile/.env`, EAS |
| `FREE_AI_PRICE_INPUT_PER_M`, `FREE_AI_PRICE_OUTPUT_PER_M` | Dollar price per million tokens for the free route's model. Default to 0.17 and 0.36 (Groq's price for `openai/gpt-oss-20b`); change them whenever `FREE_AI_MODEL` changes, or the spend cap counts the wrong cost. | Defaults set | Environment only |
| `SENTRY_DSN` | Turns on error tracking in Sentry (no personal data sent, request bodies and headers dropped). Empty means errors are only logged. | Optional | Render dashboard |
| `AI_KILL_SWITCH` | `true` stops every model call; the companion answers from saved records. Change in Render and redeploy. | Optional | Render dashboard |
| `AI_GLOBAL_DAILY_SPEND_CAP_USD`, `AI_GLOBAL_MONTHLY_SPEND_CAP_USD` | Ceilings on model spend across all people together, in US dollars, counted from logged cost since the start of today or the month (UTC). At the ceiling every AI call stops with a 429 (`code: ai_ceiling`) until the window rolls over: an automatic kill switch. Defaults 5.0 and 15.0; `0` turns one off. Shared city-guide calls count here too. Raise as usage grows. | Defaults set | Environment only |
| `RATE_LIMIT_IP_PER_MINUTE`, `RATE_LIMIT_USER_PER_MINUTE`, `RATE_LIMIT_COSTLY_PER_MINUTE` | HTTP requests allowed per minute per client address (default 240), per signed-in token (120), and per token or address on routes that call paid services (default 20: AI, planner, search, previews, place photos). Over a limit: 429 with `Retry-After: 60` and `code: rate_limited`. `0` turns one off. Counts are kept in memory per server process. | Defaults set | Environment only |
| `RATE_LIMIT_MEDIA_PER_MINUTE` | Requests per minute per signed-in token for photo and file routes: `/api/v1/memories/photos`, `/api/v1/wallet/documents/{id}/file` and `/api/v1/places/photos` (default 600). Each thumbnail in a photo grid and each photo upload is its own request, so these routes skip the address, token and costly windows above and get only this one. Signed-out requests to these routes still count against the address window. `0` turns this window off, and then these routes are not limited at all. | Defaults set | Environment only |
| `RATE_LIMIT_SHARE_LINKS_PER_HOUR` | New public share links one signed-in person can make per hour (default 30). Over the limit: 429 with `code: rate_limited`. Reusing a link for the same card does not count. `0` turns it off. | Optional | Environment or `config.py` default |
| `RATE_LIMIT_PUBLIC_SHARE_PER_MINUTE` | Requests per minute per client address to the public share page (`/c/`) and public share API (default 120). Behind the website Worker the address is Cloudflare's. `0` turns it off. Counts are in memory, per process, and reset on restart. | Optional | Environment or `config.py` default |
| `RATE_LIMIT_SHARE_EVENTS_PER_MINUTE` | Share card analytics batches (`POST /api/v1/share-cards/events`) one signed-in person can send per minute (default 30). Over the limit: 429 with `code: rate_limited`; the app drops the events quietly. `0` turns it off. In memory, per process. | Optional | Environment or `config.py` default |
| `PUBLIC_WEB_URL` | The public website's address (default `https://vyago.app`). Share links are built as `{PUBLIC_WEB_URL}/c/{shareId}`. | Optional | Environment or `config.py` default |
| `SHARE_MAKE_YOURS_URL` | Where the "Make yours" button on a shared card page goes. Empty means `{PUBLIC_WEB_URL}/#beta`. | Optional | Environment only |
| `AI_FALLBACK_MODEL` | Model tried when the main one errors. | Optional | Environment only |
| `AI_PRICE_INPUT_PER_M`, `AI_PRICE_OUTPUT_PER_M` | Dollar price per million tokens for a model not in the built-in table (unknown models are costed high). | Optional | Environment only |
| `INBOUND_EMAIL_DOMAIN` | Domain of the forwarding addresses (for example `<code>@domain`). Forwarding is off without it. | Required for forwarding | Render dashboard; `.env` locally |
| `INBOUND_EMAIL_SECRET` | Shared secret the inbound provider sends in an `X-Inbound-Secret` header to `/api/v1/emails/inbound`. | Required for forwarding | Render dashboard; `.env` locally |
| `INBOUND_AUTHSERV_ID` | The mail server identity whose SPF, DKIM and DMARC results the API trusts on forwarded mail. | Optional | Environment only |
| `BOOKING_AFFILIATE_ID` | Affiliate id added to booking links. | Optional | Environment only |
| `DAILY_SYNC_REPOSITORY` | The GitHub repository (`owner/name`) allowed to call the nightly sync. The API rejects any other repository. | Required for the nightly sync | Environment only (not in `render.yaml`) |
| `PUSH_ENABLED` | Turns Expo push notifications on or off. Default true. | Optional | Environment only |
| `TRAVEL_OS_AUTO_CREATE` | On SQLite, tables are created at startup. Set to `0` to turn that off and rely on migrations. | Optional | Environment only |

Production safety: `ensure_production_safe()` makes the API refuse to start in production if the database is SQLite, `JWT_SECRET` is the default, neither `SUPABASE_URL` nor `SUPABASE_JWT_SECRET` is set, or neither the three `R2_*` credentials nor both `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` are set.

**Runbook: move storage to R2.** (1) In Cloudflare, enable R2, create the private bucket `vyago-media`, and create an API token with Object Read & Write scoped to it. (2) Set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET` on Render, then deploy. New files go to R2 and old ones still read from Supabase. (3) From `apps/api` with both Supabase and R2 settings present, run `python -m app.jobs.migrate_storage_to_r2` for a dry run, then `--apply` to copy; it skips keys already in R2 and never deletes from Supabase. (4) Check some old files open, then retire the Supabase bucket yourself. R2 pricing: $0.015 per GB-month, rising to $0.0185 for new accounts from 2027-01-01.

**Email sign-in codes (2026-12-21).** Vyago sends its own sign-in code emails through Resend instead of Supabase.

| Setting | Default | What it does |
|---|---|---|
| `RESEND_API_KEY` | none | Resend API key. Without it, development hands the code back as `dev_code`; production returns 503 from `/auth/email/start`. |
| `EMAIL_FROM` | `Vyago <login@vyago.app>` | The From address. Must be on a domain verified in Resend. |
| `EMAIL_CODE_TTL_MINUTES` | 10 | How long a code works. |
| `EMAIL_CODE_MAX_ATTEMPTS` | 5 | Wrong tries before a code is locked. |
| `EMAIL_CODE_RESEND_SECONDS` | 45 | Wait between codes for one email. |
| `EMAIL_CODE_PER_HOUR` | 6 | Codes per email per hour. |

It also needs `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` (the API asks Supabase's admin `generate_link` for a one-time token; no Supabase email is sent). `/auth/email/` is in the costly rate-limit group.

**Runbook: turn on Vyago email codes.** (1) Create a Resend account and add the sending domain (for example `vyago.app`). (2) At the DNS host, add the records Resend shows: SPF, DKIM, and a DMARC record (`_dmarc`, start with `p=none` and tighten later); wait until Resend marks the domain Verified. (3) Choose `EMAIL_FROM` on that domain (for example `Vyago <login@vyago.app>`). (4) On Render set `RESEND_API_KEY`, `EMAIL_FROM`, `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`, then deploy. (5) The deploy must run the migration `c4d8e2f6a1b7` (the Dockerfile runs `alembic upgrade head`); without it `/auth/email/start` fails on the missing `email_codes` table. (6) Test: sign in with a real address, check the email arrives (not in spam), the code works once, and a second use is refused. Rotating `JWT_SECRET` makes unused codes stop working (they are hashed with it); that is harmless, as people just ask again.

### `apps/api/.env.example`

A template for a developer's own `.env`. It lists: `ENVIRONMENT`, `DATABASE_URL`, `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `SUPABASE_URL`, `SUPABASE_JWT_SECRET`, `SUPABASE_SERVICE_KEY`, `STORAGE_BUCKET`, `DEV_LOGIN_ENABLED`, the three `GOOGLE_*` settings, `OPENAI_API_KEY`, `INBOUND_EMAIL_DOMAIN` and `INBOUND_EMAIL_SECRET`. Its Gmail redirect points at port 8002, which is the port the dev servers use. The code default is port 8000, so the two differ.

It does not list `JWT_TTL_DAYS`, `CORS_ORIGINS`, `OPENAI_MODEL`, `AI_DAILY_REQUEST_LIMIT`, `GMAIL_SYNC_LIMIT`, `PUSH_ENABLED`, `INBOUND_AUTHSERV_ID`, `BOOKING_AFFILIATE_ID`, `UPLOAD_DIR` or `DAILY_SYNC_REPOSITORY`.

### `render.yaml` (repo root)

One web service, `travel-os-api`.

| Field | Value |
|---|---|
| Runtime | Docker, `rootDir: apps/api`, `dockerfilePath: ./Dockerfile` |
| Plan | `starter`. A comment says the free plan works for a first test, but it sleeps after 15 minutes idle. |
| Health check | `/api/v1/health` |
| Auto deploy | on (Render builds `main` on every push) |
| Set in the file | `ENVIRONMENT=production`, `STORAGE_BUCKET=documents`, `CORS_ORIGINS=*`, `JWT_SECRET` (generated) |
| Entered in the Render dashboard (`sync: false`) | `DATABASE_URL`, `TOKEN_ENCRYPTION_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `OPENAI_API_KEY`, `INBOUND_EMAIL_DOMAIN`, `INBOUND_EMAIL_SECRET` |

Not in the file: `DAILY_SYNC_REPOSITORY`, `SUPABASE_JWT_SECRET`, `OPENAI_MODEL`, `INBOUND_AUTHSERV_ID` and the other optional settings. Add them in the dashboard when needed.

### `apps/api/Dockerfile`

- Base image `python:3.12-slim`. Dependencies installed with `uv` (pinned version, `uv sync --frozen --no-dev`).
- Copies `app`, `migrations`, `alembic.ini` and `scripts`.
- Runs as the non-root user `travelos` and exposes port 8000.
- Start command: `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'`. Migrations therefore run on every deploy, before the server starts. If a migration fails, the service does not start.

### `.github/workflows/daily-sync.yml`

| Item | Value |
|---|---|
| Triggers | Cron every 15 minutes, and manual `workflow_dispatch` |
| Permissions | `id-token: write` (to get a GitHub OIDC token) |
| Concurrency | group `daily-sync`, runs are not cancelled |
| Job timeout | 6 minutes |
| Repository variable | `API_URL`: the API's base URL. The job exits without calling anything if it is unset. |
| OIDC audience | `travel-os-daily-sync` |
| Call | `POST ${API_URL}/api/v1/jobs/daily-sync` with a bearer OIDC token; `curl --retry 6 --retry-delay 20 --retry-all-errors --max-time 90` (a sleeping free service takes up to a minute to wake) |

No secret is stored in GitHub. The API trusts the call only if the token's repository equals `DAILY_SYNC_REPOSITORY`, the ref is `refs/heads/main` and the event is `schedule` or `workflow_dispatch`.

### Mobile: `app.json`

| Field | Value |
|---|---|
| Name, slug, scheme | "Vyago", `travel-os` (kept: the EAS project id is tied to it), schemes `vyago` (first) and `travelos` (kept for old links and Google sign-in) |
| Version | 1.0.0 (iOS build number 1, Android version code 1) |
| iOS bundle id, Android package | `app.vyago` (was `com.travelos.app` until 2026-12-06; builds made before then install as a separate app, and the new IDs need new EAS credentials and a new App Store Connect app) |
| Sign in with Apple | enabled |
| Plugins | expo-router, splash, apple-authentication, secure-store, web-browser, media-library, location, sharing, image-picker, image, expo-system-ui |
| `userInterfaceStyle` | `automatic`: the app follows the phone's light or dark setting. `expo-system-ui` sets the root view background to match. Changing either needs a new build (or an Expo Go restart); system bar colours may not apply in Expo Go. |
| Other | typed routes on; `runtimeVersion` policy `appVersion`; updates URL on `u.expo.dev` for the project's EAS id; owner `andreroy-dev` |

### Mobile: `app.config.ts`

Extends `app.json`. When the build environment has `GOOGLE_MAPS_IOS_API_KEY` (a Maps SDK for iOS key, restricted to the app's bundle id), it adds the `react-native-maps` plugin with that key and sets `extra.googleMaps` to true, so the Discover map is Google's in the app's colours. Without it, `extra.googleMaps` is false and the map is Apple Maps. Set the key as an EAS environment variable, never in a file; it needs a new build, not an EAS update. Check with `npx expo config` (shows `googleMaps`).

### Mobile: `eas.json`

| Profile | Behaviour |
|---|---|
| `development` | Development client, internal distribution, `APP_VARIANT=development`. It also has a stray `NOTE` key in `env` (see Gaps). |
| `preview` | Internal distribution, update channel `preview`, `EXPO_PUBLIC_API_URL` set to `https://api.vyago.app` (the Render API). |
| `production` | Auto-incrementing build number, channel `production`, `EXPO_PUBLIC_API_URL` set to the same API, `https://api.vyago.app` (see Gaps). |
| `submit.production` | Android track `internal`; iOS empty. |

Other fields: CLI version `>=16`, `appVersionSource: remote`.

### Mobile: `EXPO_PUBLIC_` variables

These are bundled into the app and are public. Never put a secret in one.

| Name | What it does | Required? | Where it is set |
|---|---|---|---|
| `EXPO_PUBLIC_API_URL` | The API base URL (`lib/api.ts`). Falls back to a local address on port 8002 if unset. | Required for builds | `eas.json` for builds; set on the command line by `scripts/dev-remote.sh`; `.claude/launch.json` for the local web config |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL for sign-in (`lib/supabase.ts`). | Required for sign-in | Not set in any repo config. Where it comes from is unconfirmed (see Gaps). |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Supabase public (anon) key for sign-in. | Required for sign-in | Same as above. |
| `EXPO_PUBLIC_VYAGO_REDESIGN_V1` | Feature flag `vyago_redesign_v1` (`lib/flags.ts`): the redesigned trip space, itinerary route and companion chat. On when unset; `0`, `false` or `off` brings back the previous screens. | Optional | `apps/mobile/.env`, EAS |
| `EXPO_PUBLIC_SHARE_CARDS` | Feature flag `SHARE_CARDS` (`lib/flags.ts`, 2026-12-21, d1cc6d9): shows the share-card entry points (the Memories **Make a share card** button and the `share-card/[id]` route). Unset: on in development, off in builds. In a build, `1`, `true` or `on` turns it on; any other value is off. Off hides every entry point and the route redirects to Home. | Optional | `apps/mobile/.env`, EAS |
| `EXPO_PUBLIC_META_APP_ID` | Meta app id for Instagram Stories in the share cards (2026-12-21, fd77284, share actions). Read at bundle time (`features/shareCards/shareNative.ts`). Empty or unset hides the Instagram Stories button. Public value, not a secret, but the name is all that is recorded here. | Optional | EAS environment for the build profile |

### Local dev servers: `.claude/launch.json`

| Name | What it runs |
|---|---|
| `api` | `uv run --directory apps/api uvicorn app.main:app --host 0.0.0.0 --port 8002` |
| `api-forwarding` | The API on port 8002 with a throwaway SQLite file (`preview.db`), a test inbound domain and a test inbound secret, after `alembic upgrade head`. For trying the forwarding address locally. |
| `mobile-web` | `expo start --web --port 8081` |
| `mobile-web-local` | The web app pointed at `http://localhost:8002` (`EXPO_PUBLIC_API_URL`, `EXPO_NO_DOTENV=1`) on port 8081, with a cleared cache |

### Website Worker settings (waitlist)

Live on vyago.app. See [Waitlist](features/waitlist.md).

| Name | Purpose | Set where |
|---|---|---|
| `LISTMONK_URL` | Address of Vyago's own Listmonk (`https://mail.vyago.app`). The DNS record exists and the address is public. | `wrangler.jsonc` `vars` |
| `LISTMONK_USER` | API user limited to the waitlist list (`vyago-waitlist`). | `wrangler.jsonc` `vars` |
| `LISTMONK_LIST_ID` | Id of the "Vyago waitlist" list: `3`. | `wrangler.jsonc` `vars` |
| `LISTMONK_TOKEN` | The API user's token. Set. | Worker secret (`npx wrangler secret put LISTMONK_TOKEN`) |
| `WAITLIST_LIMIT` | Rate limit binding: 5 tries a minute per client address. | `wrangler.jsonc` `ratelimits` |

While any of the four `LISTMONK_` settings is missing, signups answer 503.

## Runbooks

Commands assume the repository root unless a `cd` is shown.

### Run the API locally

1. Copy `apps/api/.env.example` to `apps/api/.env` and fill in what you need. For plain local work the defaults (SQLite, dev login) are enough. Never commit `.env`.
2. From `apps/api`, install and start:
   ```
   cd apps/api
   uv sync
   uv run alembic upgrade head
   uv run uvicorn app.main:app --reload --port 8002
   ```
   Port 8002 matches what the mobile app expects by default. On SQLite the tables are also created at startup unless `TRAVEL_OS_AUTO_CREATE=0`.
3. Check `http://localhost:8002/api/v1/health`.
4. Dev login works because `ENVIRONMENT=development` and `DEV_LOGIN_ENABLED` is on.

Or use the `api` entry in `.claude/launch.json`.

### Run the mobile app

**On a phone with Expo Go, against your local API (`scripts/dev-remote.sh`):**

1. Put a `JWT_SECRET` of 32 or more characters (not the default) in `apps/api/.env`. The script refuses to start otherwise.
2. Make sure ports 8002 and 8081 are free, and that `cloudflared` is installed.
3. Run `scripts/dev-remote.sh`. It keeps the Mac awake, opens a Cloudflare quick tunnel to the API, starts the API with `--reload` and with `GOOGLE_REDIRECT_URI` pointed at the tunnel, waits for `/api/v1/health`, then starts Expo with `--tunnel --go --clear` and `EXPO_PUBLIC_API_URL` set to the tunnel URL.
4. Scan the Expo QR code with Expo Go.
5. If you use Gmail, add the callback URL the script prints to Authorized redirect URIs in Google Cloud Console. The tunnel URL changes every run, so this is needed every time.
6. Ctrl-C stops everything. Logs are in `apps/api/var/logs` (`cloudflared.log`, `api.log`); the current URLs are saved there too (`public-api-url.txt`, `gmail-redirect-uri.txt`).

Anyone who has the tunnel URL can use email-only dev login, so do not share it.

**On the web, locally:** use the `mobile-web-local` entry in `.claude/launch.json`, or from `apps/mobile` run `EXPO_PUBLIC_API_URL=http://localhost:8002 npx expo start --web --port 8081`.

**Against staging:** run `npx expo start` in `apps/mobile` with Expo Go. With no `EXPO_PUBLIC_API_URL` the app talks to a local API, so set it to the staging URL first.

Checks before you commit mobile changes (from `apps/mobile`): `npx expo lint`, `npx tsc --noEmit`, and `npx expo-doctor`. `npm test` runs the Node tests in `lib/*.test.mjs` and `features/*/*.test.mjs` (`node --test`).

**Share cards need a new development build (2026-12-21, d1cc6d9).** The app now uses two packages with native code, `react-native-svg` and `react-native-view-shot`. Expo Go does not include them, so build a development build before testing share cards on a phone. Then open Memories and tap **Make a share card**. Dev builds have the flag on by default. For a store build, set `EXPO_PUBLIC_SHARE_CARDS=1` in EAS only when the feature should show.

**Share cards, Map object (2026-12-21, 2889c6b).** No new settings and no new development build: `d3-geo` is plain JavaScript and `react-native-svg` is already in the build. The country outline file `apps/api/app/data/geo/countries-50m.geojson` is read from disk by the API (cached in memory); its README records the source (Natural Earth, public domain) and how it was built.

**Share cards, New Country (2026-12-21, db5a977).** No new settings and no new development build. Two code constants in `apps/api/app/services/share_cards.py` control rarity: `RARITY_MIN_TRAVELLERS` (1,000 active travellers; below it `rarityPct` is null and the rarity line is hidden) and `ACTIVE_DAYS` (730). Change them in code. The home country comes from the person's saved home country preference; unset excludes nothing.

**Share cards, Badge (2026-12-21, 2f5810c).** No new settings and no new development build. The tier targets (countries 10 / 25 / 50, days abroad 100 / 250 / 500, continents 2 / 4 / 6) are the `TIERS` constants in `apps/api/app/services/share_cards.py`, mirrored in `apps/mobile/features/shareCards/milestones.ts`; change both together. The continent table in the same file maps each code in `apps/api/app/data/countries.json` to one of seven continents, so a new code there needs an entry.

**Share cards, Travel Wrapped (2026-12-21, 093eed1).** No new settings and no new development build. Wrapped is behind the same `EXPO_PUBLIC_SHARE_CARDS` flag (the Profile row and the `share-card/wrapped/[year]` route). The 1 December opening (`WRAPPED_OPENS`), the first year (`WRAPPED_FIRST_YEAR`, 2000), the early-start hour (`EARLY_HOUR`, 10) and the personality thresholds are code constants in `apps/api/app/services/share_cards.py`, not settings.

**Share cards, Adaptive scrim (2026-12-21, 222f32f): a NEW DEVELOPMENT BUILD is needed.** `@shopify/react-native-skia` 2.14.0 is a native module. Build a new dev client with `npx eas-cli@latest build --profile development --platform ios` (and Android when needed). Until then, and on the web, cards keep the 0.68 fallback shade and nothing crashes; the web build gets a stub (`scrimSampler.web.ts`). The Expo Go build for SDK 58 bundles Skia, so it should measure there. No config plugin, no `app.config.ts` change and no new setting: the package is autolinked. The shade rule (95th-percentile luminance, label #D5E3DE at 4.5:1, white at 3:1, floor 0.35, fallback 0.68) is code in `features/shareCards/logic.ts`, not a setting.

**Share actions (2026-12-21, fd77284): a NEW DEVELOPMENT BUILD is needed.** Copy sticker and Instagram Stories use `react-native-share` ^12.3.1, a native module, and the build needs iOS `LSApplicationQueriesSchemes` entries (`instagram-stories`, `instagram`, set in `app.config.ts`) and an Android `<queries>` entry for `com.instagram.android` (added by `apps/mobile/plugins/withInstagramQueries.js` on `expo prebuild`). Build with `npx eas-cli@latest build --profile development --platform ios` (and Android when needed). Until then Instagram Stories stays hidden and Copy sticker falls back to the share sheet. Set `EXPO_PUBLIC_META_APP_ID` in the EAS environment for the build (name only; the value lives in EAS, not in the repo).

**Share card fonts.** Five static font files sit in `apps/mobile/assets/fonts/share/` (Archivo Condensed ExtraBold, Archivo Semi Condensed ExtraBold, and Inter Medium, SemiBold and Bold). They are loaded only on the share screen, so app start-up does not change. They are static cuts made from the variable fonts (weights and widths fixed), so exported images look the same on iOS and Android. Keep any replacement static too.

### Run the tests

From `apps/api`:

```
env -u DATABASE_URL uv run pytest
```

`env -u DATABASE_URL` stops a stray `DATABASE_URL` in your shell from pointing the tests at a real database. Run one file with `uv run pytest tests/test_daily_sync.py`. Lint with `uv run ruff check` (line length 100, Python 3.12).

The suite has one file per area (for example `test_daily_sync`, `test_forwarding`, `test_timezones`, `test_trip_members`, `test_production_safety`, `test_booking_reviews`).

### Create and apply a migration

1. Change the models in `apps/api/app/models`.
2. From `apps/api`, generate a revision:
   ```
   uv run alembic revision --autogenerate -m "short description"
   ```
3. Open the new file in `migrations/versions` and check it. Autogenerate misses some changes, and a change that adds a required column to a table with data needs a default. If the migration creates a table, also run `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on it (see [Data model](data-model.md#table-access)); a test checks this.
4. Apply it locally: `uv run alembic upgrade head`.
5. Run the tests.
6. Commit the model change and the migration together. The Docker start command applies it on deploy. See [Data model](data-model.md) for the current chain; the head is `f7b2d9c4e6a1` (server-only tables: row level security and Data API privileges, 2026-12-22; before it `e5a1c7b3d9f2`, photo `file_size` as BigInteger). Deploy applies it with the rest.

Never edit a migration that has already been deployed. Add a new one.

### Deploy to Render

Render builds `main` and deploys automatically (`autoDeploy: true`).

1. Merge or push to `main`.
2. Watch the deploy in the Render dashboard. The container runs `alembic upgrade head` and then starts the server.
3. Check `/api/v1/health` on the service URL. On a free plan allow about a minute if the service was asleep.
4. If the deploy fails at startup, read the logs: the usual causes are a failed migration or a failed production safety check (see "Production-safety checks").

First-time setup: create a Blueprint from `render.yaml` and fill in the dashboard-only settings listed above. If the service was created as a plain Web Service instead, set Language to Docker, Root Directory to `apps/api` and Health Check Path to `/api/v1/health`. See the hosting summary below.

### Push an EAS update (over-the-air)

An update changes only JavaScript and assets. It reaches builds with the same `runtimeVersion` (which follows the app version) and the same channel.

The repo does not script this. The command below is inferred from the config (`preview` and `production` channels):

```
cd apps/mobile
npx eas-cli@latest update --channel preview --message "what changed"
```

Push to `preview` first, check it, then to `production`. Any change that needs native code (a new plugin, a permission, an app version bump) needs a new build instead: `npx eas-cli@latest build --profile preview` (or `production`).

### The nightly sync

**What it does.** Once a day per person, at their local midnight, the app reads each connected Gmail inbox for new booking emails, creates or updates bookings, and sends the person a morning summary.

**How it runs.**

1. GitHub Actions runs `daily-sync.yml` every 15 minutes (cron, or a manual run).
2. It gets a GitHub OIDC token and POSTs it to `/api/v1/jobs/daily-sync`.
3. The API checks the token (the repository, `refs/heads/main`, event `schedule` or `workflow_dispatch`). It answers 202 and does the work in a background task.
4. An inbox is due when its owner's local date is later than the local date of its last sync. Running every 15 minutes means each person is picked up shortly after their midnight.
5. A Postgres advisory lock is held for each inbox while it syncs, so two runs cannot sync the same inbox at once.
6. Per-booking push notifications are held. The summary and any "Reconnect Gmail" notice go out through `notifications.push_at`: 08:00 local, or the next morning if the run finished after 22:00.
7. Forwarded mail held from unverified senders is purged after 7 days.
8. The manual "Sync now" button does not take the advisory lock (see Gaps).

**Why GitHub Actions.** The free Render plan has no scheduler, GitHub Actions is free, the call wakes a sleeping service, and the OIDC token means no stored secret. A Render Cron Job (about $1 a month) is the paid alternative.

**Trigger it by hand.** In GitHub, open the repository's Actions tab, choose the daily sync workflow and run it (it supports `workflow_dispatch`). A manual run from `main` is accepted by the API.

**Debug it.**

- The workflow exits straight away: the repository variable `API_URL` is not set.
- The API returns 401 or 403: check that `DAILY_SYNC_REPOSITORY` on the API equals the repository's `owner/name`, and that the run is on `main`.
- Timeouts at the start: the free service was asleep. The curl retries (6 retries, 20 seconds apart) cover about two minutes.
- It returns 202 but nothing changes: the work is in a background task, so read the API logs. Remember an inbox is only due after its owner's local midnight.
- A person had no summary: check the time (`push_at`), whether push is on (`PUSH_ENABLED`) and whether they have a registered push token.

A separate one-off job, `app/jobs/backfill_timezones.py`, fills in time zones for existing places.

### Copy a database

`apps/api/scripts/copy_database.py` copies every row from one Travel OS database to another, for example from local SQLite to Supabase Postgres.

1. Create the schema on the target first: `DATABASE_URL=<target> uv run alembic upgrade head` (from `apps/api`).
2. Run `uv run python scripts/copy_database.py <source-url> <target-url>`.
3. It prints the row count for each table.

The target must be empty: if any table already has rows, the script aborts before writing anything. Tables are copied parents-first so foreign keys hold, and the self-referencing `destinations` table is handled in two passes. The script writes to the target, so double-check the order of the two URLs, and keep database URLs out of shell history and notes.

### Production-safety checks

Before and after a production deploy:

1. `ENVIRONMENT=production` is set.
2. `DATABASE_URL` is a Postgres URL (the Session pooler, with `postgresql+psycopg://`), not SQLite.
3. `JWT_SECRET` is set and is not the default.
4. `SUPABASE_URL` is set and `SUPABASE_SERVICE_KEY` is set. Authentication needs `SUPABASE_URL` or `SUPABASE_JWT_SECRET`.
5. `TOKEN_ENCRYPTION_KEY` is set and has not changed since people connected Gmail.
6. Dev login is off (it is forced off in production).
7. `/api/v1/health` answers.
8. The `documents` bucket exists and is private.
9. Use separate keys for staging and production. Never copy staging keys into production.

If any of items 2 to 4 is wrong the app will not start, and the deploy log shows a `RuntimeError`. This is covered by `tests/test_production_safety.py`.

### Table access (Supabase Data API)

Tables are reachable only through the API. Migration `f7b2d9c4e6a1` turns on row level security for every public table (with no policies) and removes table and sequence privileges from the `anon` and `authenticated` roles. The API connects as the table owner and is not affected. No setting is needed. Details are in [Data model](data-model.md#table-access).

To check an environment, run these in the Supabase SQL editor:

```sql
select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;  -- expect no rows
select table_name, grantee from information_schema.role_table_grants
 where table_schema = 'public' and grantee in ('anon', 'authenticated');  -- expect no rows
```

The Supabase security advisor should show only INFO "RLS enabled, no policy" for these tables. That is expected: the app has no policies on purpose.

### Runbook: website (vyago.app) on Cloudflare

The public site is plain HTML, CSS and a few scripts in `apps/web/`: Home, `/privacy/`, `/terms/`, `/support/`, `/delete-data/`, `/setup/` (the laptop setup page) and `404.html`. There is no build step. It is served as Cloudflare Workers static assets, configured by `wrangler.jsonc` at the repository root (Worker name `vyago`, assets directory `./apps/web`, 404 page on).

The Worker also runs a small script, `workers/site/src/index.js` (set as `main` in `wrangler.jsonc`). Requests to `/c/*` run the script first (`run_worker_first`), as do `/api/waitlist` (see the waitlist runbook below). It forwards GET and HEAD requests for public share pages (`/c/{shareId}`, `/c/{shareId}/image`, `/c/{shareId}/og.png`, and `/c/{shareId}/make`, the "Make yours" redirect that counts the click) to the API and leaves other pages to the static assets. The API origin is the Worker variable `API_ORIGIN` in `wrangler.jsonc` (`https://api.vyago.app`). Names only: no key or token is involved.

1. Cloudflare dashboard › Workers & Pages › Create › Import a repository, pick this repository. Name the project `vyago` (it must match `name` in `wrangler.jsonc`).
2. Root directory: the repository root. Build command: empty. Deploy command: `npx wrangler deploy`. Non-production branch deploy command: `npx wrangler versions upload` (the default). Every push to `main` deploys the website through Cloudflare Workers Builds (the commit check is named "Workers Builds: vyago"), so no manual `wrangler deploy` is needed, including for share-link and `/make` route changes. The same push also deploys the API on Render, whose container runs the database migrations at start. The Worker needs a wrangler version that supports `run_worker_first`; check the version on the first deploy. The `/c/*` route is not yet tested on Cloudflare.
3. After the first deploy, the Worker's Settings › Domains & Routes › Add › Custom domain: `vyago.app` (and `www.vyago.app`). The domain is already on Cloudflare, so DNS is set automatically.
4. Email Routing on the `vyago.app` zone: create `support@vyago.app` and `privacy@vyago.app` and forward them to the owner's inbox. The site and the privacy policy name both addresses.
5. Check `https://vyago.app` and `https://vyago.app/privacy/` load.

Notes:
- `/c/*` (public share pages) is handled by the Worker, not by the static files. Check after the deploy: `https://vyago.app/c/{a real shareId}` should show the card page, and an unknown id should show the 404 page. Only the paths named above are forwarded to the API.
- `apps/web/_headers` sets the security headers (a CSP that allows scripts only from the site and API calls only to `https://api.vyago.app`, no framing, no referrer) and `no-store` on `/setup/`. `_redirects` maps a few common paths (`/delete-account`, `/help`, ...). `robots.txt` keeps `/setup/` out of search.
- `/setup/?t=<token>` calls `GET /api/v1/forwarding/setup/public?t=` and links `filters.xml?t=` on the API (`api.vyago.app`) (roadmap 1.7, not built yet). Until then, and for an expired link, the page shows the generic steps with a note. If the API's `CORS_ORIGINS` is narrowed from `*`, it must include `https://vyago.app`. If the API host changes, update `API` in `setup/setup.js` and `connect-src` in `_headers`.
- Design and motion: `assets/style.css` holds the shared tokens, the floating pill header, footer and inner-page styles; `assets/home.css` holds the home page sections (hero with floating cards, kinetic marquee, numbers, a pinned scroll story with five app scenes, the assistant demo, feature bento, trust and the waitlist call to action). `assets/motion.js` (loaded on every page) does the scroll reveals, split-word headings, counters, the scroll progress bar, parallax, the story's scroll scrubbing, card tilt, magnetic buttons, the typing chat and the AI switch demo. Because the CSP allows scripts and styles only from the site, there are no inline scripts or `style=""` attributes: the script sets CSS custom properties through `element.style.setProperty`, and the CSS reads them. Everything respects `prefers-reduced-motion` (the story un-pins and every chapter shows). Light and dark mode: `assets/theme.js` is loaded in `<head>` without `defer` on every page, so the theme is set on `<html data-theme>` before the first paint (no flash). A sun/moon button in the header (`.theme-btn`, left of the menu button and the waitlist button) switches it; the choice is saved in `localStorage` under `vyago-theme`, and with no saved choice the site follows the system setting, live. The switch grows a circle of the new theme from the button using the View Transitions API (skipped under reduced motion or where the API is missing). The light palette is the app's light palette; dark tokens apply under `[data-theme="dark"]` or, before the script runs, under `prefers-color-scheme: dark` unless `data-theme="light"` is set. The browser `theme-color` meta follows the theme. The design takes its layout cues from a Framer template but all code and artwork are our own.
- Branding: `apps/web/assets/brand/` holds the logo set. The header shows `lockup-light.webp` or `lockup-dark.webp` (CSS swaps them by `data-theme` and the system setting), the favicon is `icon-64.png` (the mint ring and salmon spark on a transparent background, so it sits on the browser's own tab colour) with `apple-touch-icon.png` (the full teal app icon) for iOS home screens, and the large footer wordmark is a CSS mask (`wordmark-mask.png`) filled with the moss-to-mint gradient. All are same-origin, so the CSP needs no change.
- Preview locally with `python3 -m http.server 8090 --directory apps/web` (headers and redirects only apply on Cloudflare). `npx wrangler deploy --dry-run` from the repository root lists the files that would upload.
- The privacy policy does not yet name the controller's legal name and postal address; add them before store submission.

### Known issues before launch

- The live privacy page names OpenAI as the AI provider, but production uses Anthropic. An uncommitted edit to `apps/web/privacy` names Anthropic, with OpenAI as backup; publish it before launch.

### Runbook: turn on the waitlist

Status: live on vyago.app since commit `f14a106`. The Vyago Listmonk is running and public at `https://mail.vyago.app`, and its admin pages need a login. Nightly backups are scheduled (2026-12-23; the first 03:00 run has not happened yet). Still not done: no email can be sent to the list yet.

**Server setup (done).**

- Vyago has its own Listmonk on the Contabo server, in `/opt/vyago`: `docker-compose.yml`, `.env` (holds `DB_PASSWORD`), `backup.sh` and `Caddyfile.snippet`.
- Compose project `vyago`, services `vyago-listmonk` (listmonk v6.2.0) and `vyago-db` (postgres:16-alpine), with their own volumes.
- The containers are running and healthy. Listmonk's two built-in `example.com` sample subscribers are on its built-in "Default list" and "Opt-in list". The live test entry on "Vyago waitlist" was deleted.
- It listens on the server's `127.0.0.1:9100` only, and on the shared Docker network `simplelyft_default` so the server's Caddy can reach it. The internet reaches it only through Caddy, at `https://mail.vyago.app`.
- The SimpleLyft containers and Listmonk are unchanged. The only change to their config is the added Vyago entry in `/opt/simplelyft/Caddyfile`. `mail.simplelyftai.com` still answers.

**Done (2026-12-23).**

- The owner created the first admin login. This had to happen before the address was public, or anyone who opened the page could claim the admin account.
- Added the DNS record `mail.vyago.app` (A, DNS only) pointing to the Contabo server.
- Added the entry from `/opt/vyago/Caddyfile.snippet` to `/opt/simplelyft/Caddyfile`, then validated and reloaded Caddy. A Let's Encrypt certificate was issued.

**To undo the Caddy change.** The previous Caddyfile is in `/opt/vyago/backups` as `Caddyfile.before-vyago-<timestamp>`. Copy its contents back in place with `cat <backup> > /opt/simplelyft/Caddyfile`, then reload Caddy. Do not use `mv`: the file is mounted singly into the container. If the Caddyfile has changed since, remove only the `mail.vyago.app` block instead.

**Checking DNS.** On the owner's network, ordinary DNS lookups (UDP, even `dig @nameserver`) can return an old cached "does not exist" answer. Check with `dig +tcp` or https://dns.google instead.

**Setup steps, in this order.** Each is marked done or left.

1. **Done (2026-12-23, approved by the owner).** Root's crontab runs `/opt/vyago/backup.sh` daily at 03:00 server time (CET).
2. **Done.** In the Vyago Listmonk settings, set the root URL to `https://mail.vyago.app`.
3. **Done.** Create the list "Vyago waitlist" (private, single opt-in; id 3).
4. **Done.** Create the user role "Waitlist signup" with only `subscribers:get` and `subscribers:manage`, and the list role "Vyago waitlist only" with view and manage on that list only.
5. **Done.** The API user `vyago-waitlist` exists with both roles. Listmonk shows its token once.
6. **Done.** The `LISTMONK_TOKEN` Worker secret is set. To replace it, run `npx wrangler secret put LISTMONK_TOKEN` from the repository root and paste the token. Do not write it into any file.
7. **Done.** Put the list id in `LISTMONK_LIST_ID` in `wrangler.jsonc`. The site tests (9) and a `wrangler` dry run pass.
8. **Done.** Commit and push to `main`, which publishes the site (`f14a106`).
9. **Done (2026-12-23).** A made-up address signed up through the live popup reached only list 3 "Vyago waitlist". Signing up again returned OK with no duplicate. The test entry was then deleted. `/api/waitlist` returns 405 for GET and 400 for a bad email, and the live privacy page mentions the waitlist.

**Before the first email goes out** (not needed to collect signups; `vyago.app` is not verified in SES and no from address is set, so no email can be sent yet): verify `vyago.app` for sending in Amazon SES and enter the SMTP settings in the Vyago Listmonk. Also replace Listmonk's placeholder default from address.

To email the waitlist: make a campaign in the Vyago Listmonk and pick "Vyago waitlist".

**Backup and restore.** Root's crontab on the Contabo server runs `/opt/vyago/backup.sh` daily at 03:00 server time (CET). It writes to `/opt/vyago/backups` and keeps 14 days. The cron output goes to `/opt/vyago/backups/cron.log` and successful backups are recorded in `backup.log`. The previous crontab is saved as `/opt/vyago/backups/crontab.before-vyago`.

Checked on 2026-12-23: a run under cron's environment succeeded, and that dump restored into a temporary database with all 16 tables. The temporary database was then dropped. The first scheduled 03:00 run has not happened yet. The backups are on the same server as the database, and the Mac off-server backup does not cover `/opt/vyago`.

To restore, work from `/opt/vyago`: stop `vyago-listmonk`, run `gunzip -c backups/db-<date>.sql.gz | docker compose exec -T vyago-db psql -U listmonk -d listmonk`, then start `vyago-listmonk` again. A restore into the live database itself has not been tried.

Limitation: a blocklisted address cannot be added back by the restricted user. The popup tells the person to write to `support@vyago.app`. To remove someone who asks (`privacy@vyago.app`), do it in the Vyago Listmonk.

### Runbook: inbound mail (`in.vyago.app`)

The forwarding addresses (`<code>@in.vyago.app`) reach the API through Cloudflare Email Routing and the Email Worker in `workers/inbound-mail` (a separate Worker from the website).

1. Render: set `INBOUND_EMAIL_DOMAIN` to `in.vyago.app` and `INBOUND_EMAIL_SECRET` to a long random value (for example `openssl rand -hex 32`). Save and redeploy.
2. Deploy the Worker from `workers/inbound-mail`: `npx wrangler login`, then `npx wrangler secret put INBOUND_EMAIL_SECRET` (the same value as on Render), then `npx wrangler deploy`. `API_URL` and the optional `FALLBACK_ADDRESS` (a verified Email Routing destination that receives mail the API could not take) are plain variables in its `wrangler.jsonc`.
3. Cloudflare, `vyago.app` zone, Email Routing > Settings: add the subdomain `in.vyago.app`. Cloudflare adds its MX and SPF records for the subdomain.
4. Email Routing > Routing rules: edit the **catch-all** rule for `in.vyago.app` to **Send to a Worker** > `vyago-inbound-mail`, and enable it. The `vyago.app` catch-all stays off.
5. Test: in the app, open the forwarding address, then from your own Gmail send a booking confirmation to it. Watch the Worker's logs (Workers & Pages > `vyago-inbound-mail` > Logs) and the API logs on Render.
6. Read the first real message's `Authentication-Results` header: its first word is Cloudflare's authserv-id. Set `INBOUND_AUTHSERV_ID` to it on Render so only Cloudflare's verdicts are trusted.

Rotating the secret: change it on Render and with `wrangler secret put` at the same time; mail that arrives in between gets 401 and is not retried (it goes to `FALLBACK_ADDRESS` if set).

## Hosting and launch documents, summarised

### Hosting setup ([HOSTING_SETUP.md](../HOSTING_SETUP.md))

The step-by-step guide to putting the app online. The shape is: the phone app (built with EAS) talks to the API in a Docker container on Render, which uses Supabase for Postgres, Auth and Storage.

- **Costs by stage.** Build and test: $0 to $7 a month. Beta: about $7 for the API plus the free Supabase tier. Launch: $7 to $25 for the API plus $25 for Supabase Pro. One-off costs are Apple ($99 a year), Google Play ($25 once) and a domain (about $12 a year).
- **Things to know.** Free Supabase projects pause after a week and have no backups, so move to Pro before real users. Keep the API and database in the same region (Render Virginia with Supabase us-east-1).
- **Accounts you set up yourself.** Supabase (staging and production projects, each with a private `documents` bucket), Render (Blueprint from `render.yaml`), Expo and EAS, Apple Developer, Google Play (a new personal account needs a closed test with 12 testers for 14 days), a domain, and later the Google OAuth client, an OpenAI key and an inbound email provider.
- **Where secrets live.** The Render environment, the Supabase dashboard and EAS credentials. `EXPO_PUBLIC_API_URL` lives in `eas.json` and is public.
- **Current staging.** Render builds `main` and autodeploys from Virginia. The Supabase project is `vyago-staging-us` in us-east-1 (an older Seoul project is unused). The Gmail callback must be set both in `GOOGLE_REDIRECT_URI` and in Google Cloud. Supabase Auth Redirect URLs include `vyago://**` (and `travelos://**` for older builds); Google sign-in returns to `vyago://auth-callback`. Sign in with Apple needs the client ids `host.exp.Exponent` and `app.vyago` (`com.travelos.app` for older builds). The API accepts Gmail return links with the schemes `exp`, `exps`, `vyago` and `travelos`.
- **The database URL.** Use the Supabase Session pooler string, because Render has no IPv6, and change the scheme to `postgresql+psycopg://`.
- **Order of operations.** Supabase project and `alembic upgrade head`, create the bucket, deploy to Render, check health, set `EXPO_PUBLIC_API_URL` in `eas.json`, run `eas build --profile preview`, invite testers, then repeat for production.
- **Done in code.** Storage uploads, refusing SQLite in production, dev login forced off in production, migrations on every deploy, row level security on every table with the Data API roles locked out (migration `f7b2d9c4e6a1`).
- **Not done.** Supabase Auth provider keys, a custom domain.

### Launch plan ([LAUNCH_PLAN.md](../LAUNCH_PLAN.md))

Written 1 December 2026. It sets out what stands between staging and a store launch.

- **Where we are.** Gmail import across inboxes, manual entry, wallet uploads, trips with members, roles, invites, votes and an audit log, the expense ledger, onboarding, map, memories, visa counting, assistant, push, inbox, and Apple and Google sign-in are built on staging. At the time of writing the blockers were: no production environment, no schedule, no per-place time zones, silent cancellations, and missing ingestion paths. The commit history shows the schedule, time zones, reviews and forwarding have since been built, so that section is partly out of date.
- **iOS.** Xcode is optional (EAS builds in the cloud) but gives the simulator, local dev builds and crash logs. Four ways to run on a phone: Expo Go (free, no push or share extension), a free Apple ID with Xcode (the build stops working after 7 days), EAS internal distribution ($99 a year, up to 100 devices), and TestFlight ($99 a year, up to 10,000 testers). The advice is to enrol in the Apple program now, keep testing in Expo Go, and decide the final bundle id before the first TestFlight build because it cannot change after.
- **Product work.** Cancellations and changes wait for the traveller; the daily Gmail sync at local midnight; time zones on every booking; a forwarding address with sender checks.
- **Waves.** A foundations (time zones, daily sync, cancellations, forwarding, profile fields), B Release 1 ingestion (share extension, PDF and screenshot reading, boarding-pass barcode, Wallet pass import), C security and compliance, D production and store, then launch, then later releases. Decided 2 December: launch is held until every feature in the product requirements is built. The plan's rough timing put an iOS launch in early to mid January; treat that as superseded by the 2 December decision (the plan's wave table moves the launch line to after the last wave, but I did not re-check the dates).
- **Testing before production.** A nine-step script for three phones in Expo Go (create a trip, invite an editor and a viewer, split an expense, check the viewer is refused, vote, settle, remove a member), then TestFlight with push, the share extension, invite links and the overnight sync. Gmail testers must be added as test users in Google Cloud and reconnect every 7 days while the app is unverified.
- **Production changes.** A separate Render service on Starter or higher, a new Supabase Pro project, new secrets (only `TOKEN_ENCRYPTION_KEY` must stay fixed), the daily sync pointed at the production URL, a manual promote step, and `render.yaml` split into staging and production services with `DAILY_SYNC_REPOSITORY` set on each.
- **Open decisions.** Apple enrolment, the final bundle id and domain, launch markets, and how linked expenses behave when a booking is cancelled.

### Test sheet ([TEST_SHEET.md](../TEST_SHEET.md))

A tick-box checklist for the work done around 1 to 2 December, run in Expo Go against staging unless a row says "local". Each row has a Notes column.

- **0. Before you start.** Check the staging health URL (allow about a minute if it was asleep).
- **1. Times in the place's local time.**
- **2. Nightly Gmail sync and morning summary.**
- **3. Cancellation and change reviews.**
- **4. Forwarding address with sender checks** (local only for now).
- **5. Travel profile** (language, time zone, budget, interests, food, stays and accessibility).
- **6. Regression spot-checks.**
- **7. Fixes from 2 December.**

Every box in the file is unticked, so there are no recorded results yet.

## Gaps and open questions

1. `render.yaml` does not list `DAILY_SYNC_REPOSITORY`, `SUPABASE_JWT_SECRET`, `OPENAI_MODEL`, `INBOUND_AUTHSERV_ID` and other optional settings. It also sets `ENVIRONMENT=production` while the launch plan says the one service is really staging.
2. `.env.example` is incomplete (see the list above), and its Gmail redirect port (8002) differs from the code default (8000).
3. `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are not set in any repo config. Where they come from for builds is unconfirmed.
4. The mobile app has no test script.
5. The mobile `CLAUDE.md` says screens are in `src/app/`; the real folder is `app/`.
6. The `development` profile in `eas.json` has a stray `NOTE` key under `env`.
7. The EAS update command is not scripted in the repo; the runbook above is inferred.
8. The inbound email provider is not confirmed. `.env.example` suggests Postmark or Mailgun, but nothing in the code names one, and the launch plan says none is set up yet.
9. The manual "Sync now" does not take the advisory lock that the nightly job uses.
10. The test sheet has no recorded results.
11. `EDIT_LOG.md` refers to `docs/product/README.md`, which does not exist.
12. Which routes require the `contributor` role was not audited.
13. The launch plan's "Where we are" section is out of date.
14. The `preview` and `production` EAS profiles both point at the staging API.
15. I summarised the launch plan from its headings, its first section and the later sections as read; the timing section in particular may predate the 2 December decision.

## Related pages

- [Architecture](architecture.md)
- [Data model](data-model.md)
- [Hosting setup](../HOSTING_SETUP.md), [Launch plan](../LAUNCH_PLAN.md), [Test sheet](../TEST_SHEET.md)

**Runbook: removing expired trip media.** Run `python -m app.jobs.expire_trip_media` (dry run, lists what would go) then `--apply`. It only touches trips whose Trip Pass ended more than `TRIP_MEDIA_GRACE_DAYS` ago, and only people over their own plan's storage (newest files first). Schedule it daily once the app is live.

*Last reviewed: 2026-12-23, bf40e29 · nightly Vyago Listmonk backups scheduled on the server: runbook step 1, status and restore steps. Previously 2026-12-23, f14a106 · waitlist live (backups and email sending still to do): Worker settings and runbook, with Vyago's own Listmonk (`/opt/vyago`); privacy page known issue. Previously 2026-12-22, bbb0bd7 · table access section and migration `f7b2d9c4e6a1` (row level security and Data API privileges, no new settings); staging Supabase project named `vyago-staging-us`. Previously 2026-12-22, 5b54c2f · website deploys on push, known issue on the privacy page. Previously 2026-12-22, 18b3dab · migration `e5a1c7b3d9f2` runs on deploy as the head; Apple Maps credentials also used for itinerary geocoding; no new settings. Previously 2026-12-21, bf3f2ab (Step H) · share cards: `RATE_LIMIT_SHARE_EVENTS_PER_MINUTE` (analytics batches, default 30, 0 off); the website Worker forwards `/c/{shareId}/make`, so it needs a redeploy. No new package, no new native build. Previously 33023bf (share links) · share links: four API settings (`RATE_LIMIT_SHARE_LINKS_PER_HOUR`, `RATE_LIMIT_PUBLIC_SHARE_PER_MINUTE`, `PUBLIC_WEB_URL`, `SHARE_MAKE_YOURS_URL`), the website Worker for `/c/*` and its deploy step. Previously fd77284 (share actions) · share actions: `EXPO_PUBLIC_META_APP_ID` setting, new development build for react-native-share and the Instagram URL schemes and Android query. Previously 222f32f · share cards Adaptive scrim: new development build for Skia. Previously 093eed1 · share cards Travel Wrapped constants, no new settings or build. Previously 2f5810c · share cards Badge tier constants, no new settings or build. Previously db5a977 · share cards New Country rarity constants. Previously 2889c6b · share cards Map object needs no new settings or build. Previously d1cc6d9 · `EXPO_PUBLIC_SHARE_CARDS` flag, two native share-card packages (new development build), share card fonts, `npm test` covers the share-card tests. Previously 2026-12-21 (8352888) · photo and file routes get their own per-token rate window (`RATE_LIMIT_MEDIA_PER_MINUTE`). Previously 2026-12-21 · 0bfd87b: Anthropic route and cost settings, free draft limit, Google places off by default behind `GOOGLE_PLACES_ENABLED`, Apple Maps settings, city guides and place photos (migration `f8a2c6e0b4d9`, R2 required for place photos). Earlier: 912adf5 email sign-in codes (migration `c4d8e2f6a1b7`).*
