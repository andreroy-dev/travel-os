# Architecture

How Travel OS is put together: a React Native app, a FastAPI backend, a Postgres database and a handful of outside services, with the rules that decide who can see and change what.

This page describes what the code does today. Where the code does not settle a question, the page says so.

## System overview

Travel OS has three parts in one repository:

- `apps/mobile`: an Expo (React Native) app, built with expo-router. It runs on iOS and Android, and has a web build for development.
- `apps/api`: a FastAPI backend, version 0.1.0, served under `/api/v1`. It is one deployable application (a modular monolith), not a set of services.
- `apps/web`: the static public website for vyago.app (privacy, terms, support, delete-data and the laptop `/setup` page), served as Cloudflare Workers static assets (`wrangler.jsonc` at the root). A small Worker script (`workers/site`) also takes the [waitlist](features/waitlist.md) signup (uncommitted, not live yet).
- `workers/inbound-mail`: a Cloudflare Email Worker that passes mail sent to `<code>@in.vyago.app` to the API's `/emails/inbound` endpoint, with retries for a sleeping API.

The mobile app talks to the API over HTTPS with JSON. The API stores data in Postgres (Supabase) in production and in SQLite on a developer machine. Sign-in goes through Supabase Auth. Everything else (Gmail, push notifications, document storage, the nightly sync) hangs off the API.

## Component diagram

```mermaid
flowchart LR
    subgraph Phone["Traveller's phone"]
        App["Mobile app<br/>Expo / React Native"]
    end

    subgraph Hosting["Render (Docker web service)"]
        API["FastAPI API<br/>/api/v1"]
    end

    subgraph Supabase["Supabase"]
        Auth["Auth<br/>(sign-in, tokens)"]
        DB[("Postgres")]
        Storage["Storage bucket<br/>'documents'"]
    end

    GH["GitHub Actions<br/>nightly schedule"]
    Gmail["Gmail API<br/>(Google OAuth)"]
    ExpoPush["Expo push service"]
    OpenAI["OpenAI API<br/>(assistant, extraction)"]
    EAS["EAS<br/>builds and updates"]
    Inbound["Inbound email provider<br/>(forwarding address)"]

    App -- "HTTPS + bearer token" --> API
    App -- "sign-in (PKCE)" --> Auth
    App -. "app updates" .-> EAS
    API -- "verify token (JWT / JWKS)" --> Auth
    API --> DB
    API -- "service key" --> Storage
    API --> Gmail
    API --> ExpoPush
    API --> OpenAI
    GH -- "POST /jobs/daily-sync<br/>GitHub OIDC token" --> API
    Inbound -- "forwarded mail" --> API
    ExpoPush -.-> App
```

The inbound email provider is not named in the code I read. The API has a forwarding route and settings for the inbound domain and secret, but I did not confirm which provider posts to it (see Gaps in the operations page).

## Components

| Component | What it is | Where |
|---|---|---|
| Mobile app | Expo SDK 58 app using expo-router for navigation and `supabase-js` for sign-in (PKCE flow). Registers for Expo push. Receives over-the-air updates through expo-updates. | `apps/mobile` |
| API | FastAPI app, one router tree under `/api/v1`. Business logic lives in `app/services`, background work in `app/jobs`. | `apps/api/app` |
| Database | SQLAlchemy 2 models, Alembic migrations. Postgres via psycopg in production (Supabase), SQLite locally. | `apps/api/app/models`, `apps/api/migrations` |
| Supabase Auth | Issues the tokens the app signs in with. The API verifies them. | Supabase project |
| Cloudflare R2 | Holds wallet files, photos and videos (private bucket `vyago-media`). The API reads and writes with S3 credentials (`app/services/object_store.py`) and hands the phone presigned links for direct upload and download. Preferred backend when the `R2_*` settings are set. | Cloudflare account, `R2_*` |
| Supabase Storage | Older file store (bucket `documents`). Still read as a fallback for files not yet copied to R2; copy with `python -m app.jobs.migrate_storage_to_r2`. Locally, files go to an upload folder instead. | Supabase project, `UPLOAD_DIR` |
| Gmail | Read access to booking emails, through Google OAuth. Tokens are stored encrypted. | `app/services/gmail.py` |
| Push | Expo push notifications to registered devices. | `app/services/push.py`, `push_tokens` table |
| OpenAI | Powers the assistant and email extraction (default model `gpt-4o-mini`, capped at 30 requests per user per day). Paid plans' fallback route in the model gateway. | `app/services/assistant.py`, `extraction.py` |
| Anthropic | Claude Haiku 5.5 through the Anthropic SDK, the first model-gateway route when `ANTHROPIC_API_KEY` is set (uncommitted, after 769761a). The system block is prompt-cached; cache read and write tokens are counted in cost. | `app/services/gateway.py` |
| Apple Maps Server API | Place search (uncommitted, after 769761a). Signs an ES256 token from the team, key and private-key settings, exchanges it for an access token (cached in memory), and returns no photos. Off until all three settings are set. | `app/services/apple_maps.py` |
| Wikimedia (Wikidata, Wikipedia, Commons) | Free place photos, looked up in the background; only CC or public-domain files are kept, then stored in R2 as WebP. Misses are remembered 30 days (uncommitted, after 769761a). | `app/services/place_media.py` |
| Nightly sync | A GitHub Actions workflow that calls the API on a schedule. | `.github/workflows/daily-sync.yml` |
| Hosting | Render web service built from the Dockerfile. | `render.yaml`, `apps/api/Dockerfile` |
| Website | Static HTML, CSS and scripts (`assets/motion.js` for scroll and pointer animation, `assets/theme.js` for the light/dark toggle, `assets/waitlist.js` for the waitlist popup, and the setup page's own script) served as Cloudflare Workers static assets at vyago.app; no build step. | `apps/web`, `wrangler.jsonc` |
| App delivery | EAS Build for store builds, EAS Update for over-the-air JavaScript updates. | `apps/mobile/eas.json`, `app.json` |

## Request flow

1. The app calls `lib/api.ts`, which sends the base URL from `EXPO_PUBLIC_API_URL`, a bearer token, and an `X-Timezone` header carrying the phone's time zone. If no URL is set it falls back to a local address on port 8002.
2. A middleware in `app/main.py` marks the request as a read or a write (a `ContextVar`, `request_is_write`). Permission checks later use this to decide the default role needed.
3. The route's dependencies in `app/api/deps.py` resolve the current user from the bearer token and open a database session.
4. The route checks access: `ownership.py` for personal records, `permissions.py` for anything on a trip.
5. The route calls into a service (`app/services/*`), which reads or writes through SQLAlchemy.
6. Errors are raised as `AppError` and returned as `{"detail": "..."}` with the matching status code.

Routes are grouped by feature under `app/api/v1/routes`: account, assistant, bookings, dashboard, forwarding, inbox, inventory, itinerary, jobs, ledger, living, map, members, memories, reviews, slots, share-cards, share-links, tools, travel and wallet. They are all mounted by `app/api/v1/router.py`. The public share page (`/c/{shareId}`) is mounted at the site root in `app/main.py`, not under `/api/v1`.

**Public share pages.** On vyago.app, `/c/*` is handled by a Cloudflare Worker (`workers/site/src/index.js`, in front of the static site). The Worker forwards only the public share page and its image routes to the API, and the API renders the HTML page (no script) and the OG image. Everything else is served from the static files in `apps/web`. The Worker's API address is the `API_ORIGIN` variable in `wrangler.jsonc`.

**Waitlist signup (uncommitted, not live yet).** The popup posts to `/api/waitlist` on vyago.app. The same Worker (`workers/site/src/waitlist.js`) checks the request and adds the address to the "Vyago waitlist" list in Vyago's own self-hosted Listmonk on the Contabo server (separate from the SimpleLyft one, with its own database), using an API user limited to that list. It does not go through the FastAPI API or its database. See [Waitlist](features/waitlist.md).

## Authentication

The API accepts two kinds of bearer token (`app/core/security.py`).

**The app's own HS256 token.** Signed with `JWT_SECRET`. Used for 30-day access tokens (`JWT_TTL_DAYS`) and for short 15-minute purpose tokens that carry a `return_to` value, such as the Gmail connect handshake. The dev-login route (see below) also issues these.

**A Supabase token.** Verified either with the legacy shared secret (`SUPABASE_JWT_SECRET`, HS256) or, for projects on signing keys, against the project's JWKS (ES256 or RS256, from `SUPABASE_URL`). The expected audience is `authenticated`.

For a Supabase token the API finds the user in this order:

1. By `supabase_user_id`.
2. If none, by verified email, so a person who first used dev login is linked to their real account instead of getting a second one. The `supabase_user_id` is then stored on that user.
3. If still none, a new user is created. The email may be missing (Apple can sign someone in without sharing one): the user is then stored with no email, named "Traveller" unless the token carries a name, and found by `supabase_user_id` from then on. If the email already belongs to a user linked to another sign-in, the API answers 409. If two first sign-ins race, the unique constraint raises `IntegrityError` and the loser re-reads the winner's row.

**Dev login** (`POST` in `app/api/v1/routes/account.py`) works only when `ENVIRONMENT` is `development` and `DEV_LOGIN_ENABLED` is true. The account route also reports to the app whether dev login is available.

## Permissions

There are two ownership models, and both live in `app/api`.

### Trips: roles

A trip is a `travel_spaces` row. People who are not its creator get access through `trip_members`. Roles rank:

`owner` > `editor` > `contributor` > `viewer`

Rules in `permissions.py`:

- The trip's creator is always the owner, with or without a member row.
- Reads need `viewer`. Writes need `editor`, unless a route asks for a different level. Owner-only actions pass `owner` explicitly.
- Someone who is not on the trip gets **404**, so trip ids are not revealed. A member whose role is too low gets **403**.
- Invite links are personal and single-use by default, and everyone who joins starts as a `viewer` until the owner sets their role (commit `d6f6ada`).

The ranking has `contributor` between `viewer` and `editor`. The default read/write rule never asks for `contributor` on its own, so where that role matters is in individual routes. I did not audit which routes ask for it.

### Records without a trip: private ownership

`ownership.py` provides `owned()`. For a record that belongs to a trip, it applies the trip rules above. For a record with no trip (for example a booking not yet filed under a trip), it falls back to private ownership: only the record's `user_id` can see it.

### Audit

Trip changes are written to `audit_logs` (actor, trip, entity, action, summary, and a JSON of changes). `actor_id` is set to null if the user is deleted, so history survives.

## Error handling

- Every deliberate failure is an `AppError(status, message)` (`app/core/errors.py`), returned as `{"detail": message}`.
- Production safety is enforced at startup by `ensure_production_safe()` in `app/core/config.py`. In production the app raises `RuntimeError` and refuses to start if: the database is SQLite, `JWT_SECRET` is still the default, neither `SUPABASE_URL` nor `SUPABASE_JWT_SECRET` is set, or neither the three `R2_*` credentials nor both `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` are set. This is tested in `tests/test_production_safety.py`.

## Folder layout

### `apps/api`

```
apps/api/
  app/
    main.py              app setup, middleware, startup checks
    core/                config.py, security.py, errors.py, database.py
    api/
      deps.py            current user, database session
      ownership.py       private-record access
      permissions.py     trip roles
      v1/router.py       mounts every route module
      v1/routes/         one module per feature area
    models/              entities.py (core tables), living.py, memories.py,
                         tools.py, wallet.py, fx.py, base.py
    schemas.py           request/response models (plus living_schemas.py,
                         memory_schemas.py)
    services/            business logic (gmail, ingest, extraction, forwarding,
                         settlement, timezones, notify, push, fx, ...)
    jobs/                daily_sync.py, backfill_timezones.py
  migrations/versions/   Alembic revisions
  scripts/copy_database.py
  tests/                 pytest suite (one file per area)
  Dockerfile, alembic.ini, pyproject.toml, uv.lock
```

### `apps/mobile`

```
apps/mobile/
  app/             expo-router screens: (tabs)/, bookings/, spaces/, ledger/,
                   living/, memories/, people/, invite/, decisions/, plus
                   sign-in, onboarding, gmail, wallet, tools, map, ...
  components/      shared UI (SpaceHub, TravelProfile, ForwardingCard,
                   BookingReviews, TripMap, ...)
  lib/             api.ts (HTTP client), supabase.ts, cache.ts, dates.ts,
                   currencies.ts, countries.ts, free-place-photos.ts
                   (Wikimedia Commons and website images; prototype), ...
  features/        self-contained feature code: shareCards/ (share cards:
                   pure rules, card parts, templates, builder screen and
                   tests; 2026-12-21, d1cc6d9; Map object added, 2889c6b;
                   adaptive photo scrim added, 222f32f)
  constants/       theme constants
  modules/         local Expo native modules, autolinked into development
                   builds: apple-place-card (Swift, MapKit search,
                   Apple's place card and Look Around, iOS 18+;
                   `eta` travel times via MKDirections)
  app.json         Expo config (runtimeVersion, updates, plugins)
  app.config.ts    extends app.json; adds the Google Maps iOS key
                   from the build environment when set
  eas.json         EAS build profiles and update channels
```

The mobile `CLAUDE.md` says screens are in `src/app/`. The real folder is `app/`.

## Key design decisions

These are visible in the code or in commit messages. None has a formal decision record.

**The nightly sync runs from GitHub Actions, not a Render cron job** (commit `d1fc5f1`). The Render service on the free plan has no scheduler, GitHub Actions is free, and the call wakes the service. GitHub's OIDC token means no shared secret is stored. A Render Cron Job (about $1 a month) is the paid alternative. Details are in the operations page.

**Times are stored as UTC plus a zone for each end.** Bookings and itinerary items keep `timezone` and `end_timezone`, so a flight shows departure and arrival in their local zones. Places get their zone through a backfill job (`app/jobs/backfill_timezones.py`).

**One currency per trip ledger, rate fixed at entry.** A trip has a `ledger_currency`. Each expense stores its original amount, the converted `ledger_amount`, the `fx_rate` and `fx_date` used. Balances are then stable and do not move when exchange rates move. Payments between members can carry their own currency.

**Cancellations and changes wait for the traveller.** When an email looks like a cancellation or change, the sync creates a `booking_reviews` row instead of changing the booking. The traveller decides.

**Invites are personal and single-use.** An invite names who it is for and is consumed on first use (commit `d6f6ada`). Older links created before that change stay open (migration `e2a9c7f4b1d8`).

**Gmail tokens are encrypted at rest.** Fernet encryption, key from `TOKEN_ENCRYPTION_KEY`. If that key changes, stored Gmail tokens can no longer be read and people must reconnect.

**Forwarding is checked.** The forwarding address validates SPF, DKIM and DMARC results (via `INBOUND_AUTHSERV_ID`) and only accepts mail from senders the user verified. Mail from unverified senders is held for up to 7 days.

**Safe defaults in production.** The app refuses to start on unsafe settings (see Error handling) rather than starting and running insecurely.

**Over-the-air updates are tied to the app version.** `runtimeVersion` follows `appVersion`, with `preview` and `production` channels, so a JavaScript update only reaches builds that can run it.

**Dark mode uses live tokens, not a theme hook per value** (dark mode, 2026-12-06). `components/tokens.ts` rewrites one `theme` object in place when the scheme changes, a `ThemeProvider` re-renders the tree, and `createStyles` keeps one StyleSheet per scheme. This kept the hundreds of existing `theme.x` reads unchanged and light mode pixel-identical. The cost: tokens must not be read at module level, and Reanimated worklets must copy colours into constants. Settings offers System, Light or Dark on both platforms (2026-12-06: the earlier Android-only override was opened to iPhone at the user's request, since testing happens in Expo Go on iPhone).

**Share card templates are generic over their data** (share cards, 2026-12-21, 2889c6b). `TemplateDef<D>` and `TemplateProps<D>` carry the data type, so Trip and Map templates share one registry, carousel and export path, and the next objects (Country, Badge, Wrapped) can use it too (the Country object does, db5a977, and so does Badge). Country outlines are served by the API and cached in the app; only the world land layer is bundled.

**Rarity is computed on the server and hidden below a threshold** (share cards New Country, 2026-12-21, db5a977). The New Country card shows how rare a country is among active travellers only when at least 1,000 of them exist (`RARITY_MIN_TRAVELLERS` in `services/share_cards.py`); below that the field is null and the app hides the rarity line. An active traveller has a dated, started trip with a non-home country in the last 730 days (`ACTIVE_DAYS`). Both are code constants, not settings. The app ships no per-country outline set for this card: it fits the country's mainland from a small table of boxes in `geo/countryShapes.ts`.

**Badge tiers live on the server and are mirrored in the app** (share cards Badge, 2026-12-21, 2f5810c). The server decides the highest earned tier, where it was crossed and the next target, and returns 404 until a tier exists, so the app never draws a locked card from server data. The app keeps the same targets in `features/shareCards/milestones.ts` for progress bars, ladder steps and copy, and tests them. One drawn badge (`BadgeArt`) serves all three Badge templates.

**Wrapped is one year-wide DTO, built on the server** (share cards Travel Wrapped, 2026-12-21, 093eed1). `GET /share-cards/wrapped/{year}` counts days by date across the person's dated, started trips, leaves out the home country, picks the personality in a fixed order and returns counts, days per month and Memories photo ids, so the three templates and four cards are all drawn from the same data and no city, hotel or time reaches the card. The current year opens on 1 December (404 before) so a half-finished year is never shared. The four cards of a template are one template drawn with a `card` prop, not four templates.

**Photo shade is measured on the phone with Skia** (share cards Adaptive scrim, 2026-12-21, 222f32f). `@shopify/react-native-skia` 2.14.0 is the one native dependency added for it. `scrimSampler.ts` downscales the photo, decodes it with Skia and reads the pixels; the maths stays pure in `logic.ts` so Node can test it. A `.web.ts` stub keeps Skia out of the web bundle, and a guarded lazy load means a build without the native module falls back to 0.68. `CardFrame` owns the wiring through `useScrimAlpha`, so every photo-backed template gets it and export never waits.

## Related pages

- [Data model](data-model.md)
- [Configuration and operations](configuration-and-operations.md)
- [Edit log](EDIT_LOG.md)

*Last reviewed: 2026-12-23, b04542c with the waitlist change uncommitted · waitlist signup through the site Worker to Listmonk. Previously 2026-12-21, 33023bf (share links) · Public share pages: vyago.app `/c/*` Worker proxies to the API, which renders the page. Previously 222f32f · Skia for the adaptive photo shade. Previously 093eed1 · Wrapped as one year-wide DTO. Previously 2f5810c · Badge tiers on the server, mirrored in the app. Previously db5a977 · rarity rule and the Country object on the generic templates. Previously 2889c6b · generic share-card templates, outline endpoint. Previously d1cc6d9 · `apps/mobile/features/` folder for feature code (share cards). Previously 2026-12-21 · 0bfd87b: model gateway routes (Anthropic first, then open-model or OpenAI), shared city guides (`services/city_guides.py`, `city_guides` table), place photo pipeline (`services/place_media.py`, R2, background tasks), Apple Maps provider. Earlier: 2026-12-16 against commit e7e58d5.*
