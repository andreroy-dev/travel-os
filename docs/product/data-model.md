# Data model

Every database table in Travel OS, what each one is for, how they connect, and the order the migrations were applied.

The table and column details below were read from the SQLAlchemy models in `apps/api/app/models` (46 tables). Column lists show the columns that matter for understanding the table, not every one. For the full list, read the model file named in each section.

## Conventions

- **Ids** are UUIDs (stored as 32-character strings in SQLite, native UUIDs in Postgres). The exceptions are `fx_snapshots`, which uses an integer id.
- **Timestamps** are timezone-aware. Most tables have `created_at`; mutable ones also have `updated_at`.
- **Trip ownership.** Most records carry a `user_id` (who created or owns it) and an optional or required `travel_space_id` (the trip they belong to). Deleting a user cascades to their records. Deleting a trip either cascades (records that make no sense without it, such as journal notes) or sets `travel_space_id` to null (records that can stand alone, such as bookings).
- **Money** uses `NUMERIC(12, 2)` for amounts and a 3-letter ISO code for currency. Exchange rates use `NUMERIC(18, 8)`.
- **Times** for bookings and itinerary items are stored in UTC with the IANA zone for each end (`timezone`, `end_timezone`).
- **Enums** are stored as database enums or short strings. They are listed next to the table that uses them.

## ER diagram

The main entities and their relationships. Supporting tables (wallet, tools, memories, living-abroad) are left out to keep it readable and are described below.

```mermaid
erDiagram
    users ||--o| user_preferences : has
    users ||--o{ travel_spaces : owns
    users ||--o{ trip_members : "joins as"
    travel_spaces ||--o{ trip_members : has
    travel_spaces ||--o{ trip_invites : issues
    travel_spaces ||--o{ bookings : contains
    travel_spaces ||--o{ stays : contains
    travel_spaces ||--o{ journeys : contains
    travel_spaces ||--o{ itinerary_items : schedules
    travel_spaces ||--o{ expenses : tracks
    travel_spaces ||--o{ slots : "decides with"
    travel_spaces ||--o{ audit_logs : records
    destinations ||--o{ travel_spaces : "is the place of"
    destinations ||--o{ locations : groups
    locations ||--o{ saved_places : "saved as"
    users ||--o{ integrations : connects
    integrations ||--o{ emails : "read from"
    emails }o--o| bookings : "created or changed"
    bookings ||--o{ booking_reviews : "may need review"
    bookings ||--o| itinerary_items : "shown as"
    stays ||--o| itinerary_items : "shown as"
    journeys ||--o| itinerary_items : "shown as"
    bookings ||--o{ expenses : "paid by"
    expenses ||--o{ expense_splits : "split into"
    travel_spaces ||--o{ ledger_payments : settles
    slots ||--o{ slot_options : offers
    slot_options ||--o{ slot_votes : receives
    users ||--o{ slot_votes : casts
    users ||--o{ forward_senders : allows
    users ||--o{ notifications : receives
    users ||--o{ push_tokens : registers
    conversations ||--o{ conversation_messages : holds
    users ||--o{ conversations : starts
```

## Core: people and preferences (`models/entities.py`)

| Table | Purpose | Key columns and notes |
|---|---|---|
| `users` | One row per person. | `email` (unique, nullable since `f7c3a9e5d218`; empty when Apple shares no address), `display_name`, `username` (unique, nullable, added in `f3b8d2a6c9e1`), `contact_email` (nullable, optional address given on the "Finish your account" screen or in the profile; not verified, not used for sign-in), `home_base`, `supabase_user_id` (unique, links to Supabase Auth), `forward_token` (unique, makes up the person's private forwarding address). |
| `user_preferences` | Travel profile, one row per user (primary key is `user_id`). | `home_currency` (default USD), `locale` (default en), `timezone` (default UTC), `timezone_auto` (follow the phone until the traveller picks one), `budget_level`, `travel_style`, JSON lists `interests`, `food_preferences`, `accommodation_preferences`, `accessibility_notes`, `notifications_enabled`, `ai_enabled`, `quiet_start`, `quiet_end`, `distance_unit`, `appearance`, and the onboarding fields `home_country`, `residency_country`, `passport_nationality`, `trip_type`, `pace`, `climate`, `available_time`, `provider_priority`, and the planning inputs `home_city`, `nearest_airport`, `travelling_party`, `group_size`, `trip_length`, `date_flexibility`, `nightly_spend`, `stay_priority`, `flight_stops`, `flight_times`, `preferred_airlines`, `flight_sort`, `preferred_providers`, `onboarding_step`, and the dream fields `dream_destination`, `dream_country`, `onboarding_done`, `checklist_dismissed` (all nullable). |
| `integrations` | A connected outside account, today only Gmail. | `provider` (enum: gmail), `status` (pending, connected, error, disconnected), `scopes` (JSON), `token_ciphertext` (Fernet-encrypted; never the raw token), `external_account` (the Gmail address), `last_synced_at`. Unique on user, provider and account, so one person can connect several Gmail accounts. |
| `forward_senders` | Addresses allowed to forward mail to a user's private address. | `email`, `status` (default pending), `held` (JSON of mail waiting for the sender to be verified), `held_at`, `verified_at`. Unique per user and email. |
| `notifications` | In-app notices, and pushes still owed. | `kind`, `title`, `body`, `read_at`, `push_at` (when a push should go out; null once sent or not wanted), `travel_space_id` (nullable, the trip it concerns). |
| `space_notification_prefs` | One person's notification topics for one trip. | `user_id`, `travel_space_id` (unique together), booleans `suggestions`, `votes`, `decisions`, `not_booked`, `deadlines` (default true). `users.username_visibility` (everyone, invited, nobody) also arrives with this migration. |
| `push_tokens` | Device tokens for Expo push. | `token`, `platform` (default ios). Unique per user and token. |
| `ai_usages` | One row per model call through the gateway: feeds the daily and monthly caps and the spend cap. | `model`, `task`, `status` (ok or error; only ok counts), `prompt_tokens`, `completion_tokens`, `cost_micro_usd`. |
| `audit_logs` | Trail of changes on trips. | `actor_id` (set null on user delete), `travel_space_id` (no foreign key, so history outlives a trip), `entity_type`, `entity_id`, `action`, `summary`, `changes` (JSON). Indexed on actor, trip and time. |

| `onboarding_events` | One row per onboarding funnel event. | `user_id`, `step`, `action` (`reached`, `skipped`, `finished`), `created_at`. Migration `e2a7c5d91b34`. |

## Core: trips and sharing

| Table | Purpose | Key columns and notes |
|---|---|---|
| `travel_spaces` | A trip, stay or long-term base. The app calls it a "space" internally. | `title`, `kind` (holiday, long_stay, relocation, open_ended, business, other), `status` (planning, upcoming (no longer produced), active, paused, completed, archived), `start_date`, `end_date`, `approx_month` (YYYY-MM when dates are undecided), `destination_id`, `summary`, `start_mode` (booked, planning or both), `currency` (trip currency, default for new shared expenses), `ledger_currency` (the one currency the trip's balances use), `is_group`. `user_id` is the creator and always the owner. |
| `trip_members` | Who else is on a trip, and their role. | `role` (owner, editor, contributor, viewer; default viewer), `invited_by_id`, `joined_at`, `arrives_on` and `leaves_on` (the member's own travel window; null means the whole trip). Unique per trip and user. The migration created one owner row per existing trip. |
| `trip_cities` | The cities a trip visits, in order. | `name`, `country_code`, `arrive_on`, `leave_on`, `nights` (planned cities: how many nights; null = an even share of the free nights), `source` (booking: rebuilt from bookings on every booking change; manual: the traveller's plan, kept even when a booking covers the same city), `position`, `booking_ids` (JSON). Cascades with the trip. |
| `trip_invites` | Invite links. | `token` (unique), `role` (default viewer), `invitee_name`, `single_use` (default true), `used_at`, `used_by_id`, `created_by_id`, `expires_at`, `revoked_at`. |
| `destinations` | A place hierarchy: country, region, city, neighbourhood. | `kind`, `name`, `country_code`, `parent_id` (self-reference), `latitude`, `longitude`. Unique on name, country and kind. |
| `locations` | A specific place (a restaurant, a viewpoint). | `destination_id`, `created_by_user_id`, `name`, `category` (default place), `address`, `country_code`, coordinates. |
| `saved_places` | A user's saved or visited location. | `location_id`, optional `travel_space_id`, `status` (saved, considering, visited). Unique per user, location and trip. |

## Core: bookings, stays and the itinerary

| Table | Purpose | Key columns and notes |
|---|---|---|
| `bookings` | A reservation or ticket. | `category` (flight, accommodation, activity, restaurant, car_rental, train, bus, ferry, transfer, cruise, insurance, other; stored as text, so ferry needed no migration; the travel ones form the Travel group in the app), `provider`, `confirmation_reference`, `status` (confirmed, modified, cancelled, completed, planned), `source` (manual, gmail, upload, screenshot, forward), `starts_at`, `ends_at`, `timezone`, `end_timezone`, `location_label`, coordinates, `price_amount`, `price_currency`, `cancellation_policy`, `notes`, `details` (JSON; type-specific data such as flight numbers, or for buses the operator, boarding and dropping points, ticket number and bus type; ferries carry operator and vessel; flights, trains, buses, ferries and cruises carry `seat`), plus how it was found: `source_channel`, `sender_domain`, `booking_url`, and `dedup_key` (used to spot the same booking arriving twice), `traveller_ids` (JSON list of user ids the booking is for; empty means the person who added it) and `seats` (JSON list of `{seat, user_id, name}`; seats read from an email have no `user_id`). Indexed on user and start time. |
| `stays` | A longer accommodation period. | `title`, `accommodation_type`, `destination_id`, `start_date`, `end_date`, `notes`. |
| `journeys` | A leg of travel between two places, without a ticket. | `origin_label`, `destination_label`, `mode` (default other), `depart_on`, `arrive_on`, `notes`. |
| `itinerary_items` | The timeline the app shows. Each row mirrors one booking, stay or journey (or stands alone as a reminder or activity). | `kind` (flight, accommodation, activity, transport, destination, restaurant, reminder, stay, journey), `status` (planned, confirmed, completed), `title`, date and datetime fields with `timezone` and `end_timezone`, coordinates, and `city` (the town its booking points at). `booking_id`, `stay_id` and `journey_id` are each unique and cascade on delete, so removing the source removes its itinerary row. `slot_id` (indexed, SET NULL) points at the accepted Discover tile the row came from. |
| `emails` | Every email the sync has processed, so none is handled twice. | `integration_id`, `external_id` (unique per user), `subject`, `classification` (confirmation, modification, cancellation, needs_review, ignored), `booking_id`, `received_at`, `processed_at`. |
| `booking_reviews` | A cancellation or change found in an email, waiting for the traveller. | `booking_id`, `email_external_id` (unique per user), `email_subject`, `provider`, `kind`, `match` (how sure the match to a booking is), `proposed` (JSON of the change), `status` (default open), `decided_by`, `decided_at`. |
| `saved_listings` | A bookmarked listing URL (a stay to consider). | `name`, `category` (default accommodation), `url`, `notes`, `city` (nullable; the city it was saved for, so Discover shows it only there). |
| `listing_clicks` | A tap on a saved listing, for tracking use of provider links. | `saved_listing_id`. |

## Money

| Table | Purpose | Key columns and notes |
|---|---|---|
| `expenses` | A cost on a trip. | `name`, `category` (stored as text, so no migration was needed for new values. Trip spending: eating_out, groceries, accommodation, activities, flights, local_transport, shopping, fees, other. Living costs: rent, deposit, utilities, groceries, transport, fitness, entertainment, eating_out, shopping, other. Labels and icons live in the app's `lib/categories.ts`), `amount` and `currency` as entered, `spent_on`, `paid_by` (who paid), `ledger_amount` (converted to the trip currency), `fx_rate` and `fx_date` (the rate used, fixed at entry), `booking_id` (link to the booking it pays for), `refund_pending`. |
| `expense_splits` | Each person's share of an expense. | `name`, `amount`, `member_user_id` (a real member, or null for a named non-member), `ledger_amount`. |
| `ledger_payments` | A payment between two members that settles balances. | `from_user_id`, `to_user_id`, `amount`, `currency` (null means the trip currency), `paid_on`. |
| `fx_snapshots` | Cached exchange rates. | `base`, `rate_date`, `rates_json`, `fetched_at`. |
| `trip_budgets` | A user's budget for one trip. | `amount`, `currency`. Unique per user and trip. |
| `monthly_budgets` | A budget for one month of a long stay. | `year`, `month`, `amount`, `currency`. Unique per user, trip, year and month. |
| `recurring_costs` | Rent and other repeating costs of a long stay. | `name`, `category` (same list as expenses), `amount`, `currency`, `starts_on`, `ends_on`. |

## Group decisions

| Table | Purpose | Key columns and notes |
|---|---|---|
| `slots` | A decision the group still has to make (where to stay, what to do on a day). | `title`, `kind` (stay, transport, activity, restaurant, other), `day`, `deadline`, `status` (open, decided, booked, declined), `decided_option_id`, `decided_at`, `booking_id` (set when the choice is booked), `note` (the suggester's message), `listing` (JSON, the Discover tile), `source` (discover or assistant), `end_day`, `time` ("HH:MM"), `city` (the city, or a flight's origin), `to_city` (a flight's destination). |
| `slot_options` | A choice a member suggests for a slot. | `title`, `notes`, `estimated_cost`, `currency`, `provider`, `url`, `price_observed_at`, `opened_by_id`, `opened_at`, `prompt_dismissed_at`, `suggested_by_id`, `free_cancellation`, `breakfast_included`, `rating`, and for live listings `provider_id`, `external_id`, `listing_query` (JSON), `details` (JSON), `price_previous`, `price_checked_at`, `availability` (`available`/`unavailable`). |
| `slot_votes` | One vote per member per slot. | `slot_id`, `option_id`, `user_id`. Unique per slot and user. |

## Living abroad (`models/living.py`)

| Table | Purpose | Key columns |
|---|---|---|
| `local_services` | Useful local places (gym, coworking, pharmacy, laundry). | `name`, `category` (gym, coworking, grocery, cafe, healthcare, pharmacy, laundry, library, transport, community, other), `address`, `notes`. |
| `local_events` | Events worth remembering. | `title`, `starts_on`, `place_label`, `source_url`. |
| `neighbourhood_notes` | Notes on an area. | `name` and separate notes for accommodation, transport, distance, amenities and safety, with a `safety_source`. |
| `packing_items` | Packing and to-do list. | `kind` (default packing), `label`, `packed`. |
| `residence_permits` | A residence permit for a long stay; hides the Schengen counter while valid. | `user_id`, `travel_space_id`, `label`, `country_code`, `issued_on`, `valid_until`, `renewal_opens_on`. Unique per user and trip. |
| `prompt_dismissals` | Suggestions the user has dismissed. | `kind`, `prompt_key`. Unique per user, trip, kind and key. |

## Memories (`models/memories.py`)

| Table | Purpose | Key columns |
|---|---|---|
| `trip_passes` | A Trip Pass bought for one trip. | `travel_space_id` (unique), `bought_by_id`, `tier`, `storage_bytes`, `expires_at`, `source`. |
| `memory_photos` | Photos tied to a trip. | `asset_key` (unique per user), `filename`, `taken_on`, coordinates, `place_label`, `captured_at`, `caption`, `album`, and for shared files `file_key`, `thumb_key`, `content_type`, `file_size`, `sha256` (indexed).  `file_size` is a BigInteger since migration `e5a1c7b3d9f2` (2026-12-22). |
| `journal_notes` | A dated journal entry. | `on_date`, `body`. |

## Email sign-in codes (`models/auth_codes.py`)

`email_codes`: `id` (UUID), `email` (indexed, lower case, up to 320), `code_hash` (HMAC-SHA256 hex, 64 characters; the code itself is never stored), `attempts` (default 0), `created_at`, `expires_at`, `used_at` (null until used or replaced by a newer code). Not tied to `users`: a code can be asked for before the account exists. Rows older than a day can be deleted by `email_login.purge`. Migration `c4d8e2f6a1b7`.

## Wallet and tools (`models/wallet.py`, `models/tools.py`)

| Table | Purpose | Key columns |
|---|---|---|
| `travel_documents` | Passports, visas, insurance and similar, with an optional uploaded file. | `kind`, `title`, `reference` (legacy), `reference_enc` (encrypted number), `expires_on`, `notes`, and the file fields `file_key`, `file_name`, `content_type`, `file_size`. |
| `document_grants` | Which document the owner shared with which person. | `document_id`, `user_id` (unique together), `expires_at` (null = until revoked). |
| `emergency_contacts` | People to call in an emergency. | `name`, `phone`, `relationship`. |
| `visa_logs` | A visa-days tracker. | `label`, `country_code`, `rule` (countdown or schengen_90_180), `allowed_days`. |
| `visa_spans` | A stay inside a visa log. | `visa_log_id`, `entered_on`, `exited_on`. |

## Assistant

| Table | Purpose | Key columns |
|---|---|---|
| `conversations` | A chat with the assistant, optionally about one trip. | `user_id`, `travel_space_id` (indexed), `title`, `updated_at`, `closed_at`, `closed_reason` (`dates_changed` when new trip dates cleared the plan). |
| `conversation_messages` | One message in a conversation. | `role`, `content`, `payload` (JSON: activity cards, proposal and, since 2026-12-22, `follow_ups` of an assistant reply). |

## Provider usage (`models/usage.py`)

| Table | What it is for | Key fields |
|---|---|---|
| `provider_usage` | Billable calls to an outside API per calendar month, so free allowances are never exceeded. | `meter` (such as `google_place_photos`, `google_text_search_pro`) and `month` (`YYYY-MM`, UTC) together as the primary key, `units`. |
| `city_guides` | One shared JSON guide per city (`models/places.py`), generated once by the model and used by every user. Refreshed after 180 days. | `city_key` (unique), `city`, `country_code`, `content` (JSON), `model`, `created_at`, `refreshed_at`. |
| `place_photos` | Free photo lookups for places (`models/places.py`). Stores the source, licence and author of a Wikimedia image and its R2 object keys (WebP 400 px and 1200 px). Misses are kept too, so they are not retried for 30 days. | `place_key` (unique), `source` (`wikidata`, `wikipedia`, `commons` or null for a miss), `source_url`, `author`, `license`, `license_url`, `r2_key_small`, `r2_key_large`, `width`, `height`, `created_at`. |

## Share links (`models/share_links.py`)

Public links for share cards (see [Share cards](features/share-cards.md#public-share-links)). Only the link, its settings and its image keys are stored. The card is not kept.

| Table | Purpose | Key columns and notes |
|---|---|---|
| `share_links` | One public link per person and card design. The public page and images read from here. | `share_id` (10 characters, unique), `user_id` (cascades with the user), `space_id` (nullable; the trip, cascades with the trip), `object` (`trip`, `map`, `new_country`, `milestone` or `wrapped`), `ref_id`, `template`, `format`, `background`, `config_hash` (one link per user and config; index with `user_id`), `image_key`, `image_type` (`image/jpeg` or `image/png`), `og_key` (the 1200 × 630 OG image, null when none), `title`, `summary`, `is_draft`, `view_count`, `created_at`, `updated_at`, `revoked_at` (null while live; set when revoked). Revoking clears `og_key` and the files are deleted. |

Indexes: `share_id` (unique), `user_id`, `space_id`, and `(user_id, config_hash)`. Deleting a user or a trip removes its links. Trip archive, trip merge and account deletion revoke links in code before the rows go (see the feature page).

## Relationship rules worth knowing

- **User deleted:** nearly everything owned by the user is removed (cascade). Fields that only record who did something (`actor_id`, `invited_by_id`, `paid_by`, `suggested_by_id`) are set to null so shared trips keep their history.
- **Trip deleted:** trip-only records (expenses, journal notes, local services, budgets, memories, ledger payments, slots, members, invites) are removed. Records that can exist on their own (bookings, stays, journeys, saved listings, travel documents, conversations) lose the trip link and stay.
- **Booking deleted:** its itinerary row is removed. Expenses, emails, reviews and slots keep their rows but lose the booking link.
- **One itinerary row per source:** unique constraints on `booking_id`, `stay_id` and `journey_id` guarantee this.

## Table access

Every public table has row level security switched on with no policies. Supabase's Data API roles (`anon` and `authenticated`) hold no table or sequence privileges, and new tables get none by default. The app reads and writes data only through the API, which connects as the table owner (row level security does not restrict the owner). Supabase is used directly for sign-in only. Migration `f7b2d9c4e6a1` sets this up on Postgres and does nothing on SQLite.

**Rule for new tables:** a migration that creates a table must also run `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on it. `apps/api/tests/test_server_only_tables.py` fails if a later migration creates a table without enabling row level security.

## Migrations

Alembic revisions in `apps/api/migrations/versions`, in the order they apply (each one's `down_revision` is the one above it). Dates are the `Create Date` in the file where it has one. The later hand-written revisions carry no date.

| # | Revision | Dated | What it changed |
|---|---|---|---|
| 1 | `c767c642008b` initial schema | 2026-11-20 | Creates the first tables: destinations, users, ai_usages, integrations, locations, notifications, travel_spaces, user_preferences, bookings, conversations, journeys, saved_places, stays, conversation_messages, emails, itinerary_items. |
| 2 | `f2fb84cb8af7` long stay, money, memories, wallet, tools | 2026-11-24 | Adds fx_snapshots, emergency_contacts, push_tokens, visa_logs, visa_spans, expenses, expense_splits, journal_notes, local_events, local_services, memory_photos, monthly_budgets, trip_budgets, neighbourhood_notes, packing_items, prompt_dismissals, recurring_costs, saved_listings, listing_clicks and travel_documents. |
| 3 | `cc2260ea161b` document uploads | 2026-11-24 | Adds `file_key`, `file_name`, `content_type`, `file_size` to the wallet's `travel_documents` table so a document can have an attached file. |
| 4 | `a3e91c0d5b27` several gmail accounts | 2026-11-25 | Lets a user connect more than one Gmail account. Clears existing Gmail `external_account` values so they are re-detected. |
| 5 | `b7d1e4a9c302` booking identity fields | 2026-11-28 | Adds `source_channel`, `sender_domain`, `booking_url` and an indexed `dedup_key` to bookings. |
| 6 | `c4f8a2b6d913` onboarding profile fields | none | Adds the onboarding fields to user_preferences (home country, residency country, passport nationality, trip type, pace, climate, available time, provider priority). |
| 7 | `d2a6c8e1f547` trip members | none | Creates `trip_members` and inserts one owner row for every existing trip. |
| 8 | `e5b9d3f7a1c4` audit log | none | Creates `audit_logs`. |
| 9 | `f6c0e4a8b2d5` invites and slot votes | none | Creates `trip_invites`, `slots`, `slot_options`, `slot_votes`. |
| 10 | `a7d1f5b9c3e6` travel space approx month | none | Adds `approx_month` to travel_spaces for trips with no fixed dates. |
| 11 | `b8e2a6c4d0f7` expense ledger | none | Adds `ledger_currency` to travel_spaces, `paid_by` and `ledger_amount`/FX fields to expenses, `member_user_id` and `ledger_amount` to expense_splits, and creates `ledger_payments`. |
| 12 | `e9c3b7a5d1f2` group trips and multi-currency ledger | none | Adds `is_group` to travel_spaces and `currency` to ledger_payments, and backfills existing rows. |
| 13 | `f1a4c8e2b6d0` booking end timezone | none | Adds `end_timezone` to bookings and itinerary_items. |
| 14 | `a7d2e9c4f1b3` notification push_at | none | Adds an indexed `push_at` to notifications for pushes still owed. |
| 15 | `b3e8d1f6a2c9` preference timezone auto | none | Adds `timezone_auto` to user_preferences. |
| 16 | `c5f2a9e7d4b1` booking reviews | none | Creates `booking_reviews`, and lets expenses name a booking. |
| 17 | `d8b4f1c6e3a7` forwarding senders | none | Creates `forward_senders` (private forwarding addresses and their allowed senders). |
| 18 | `e2a9c7f4b1d8` personal invites | none | Adds `invitee_name`, `single_use`, `used_at`, `used_by_id` to trip_invites. Links created before this stay open; new ones default to single use. |
| 19 | `f3b8d2a6c9e1` usernames | none | Adds a unique `username` to users. |
| 20 | `a4c7e1f9b2d6` document protection | 2026-12-03 | Adds `reference_enc` to travel_documents and the `document_grants` table. |
| 21 | `b5d8f2a1c3e7` document retention | 2026-12-03 | Adds `document_retention_days` to user_preferences. |
| 24 | `d1f5a7c3e9b2` privacy controls | 2026-12-04 | Adds `user_preferences.ai_enabled` and `document_grants.expires_at`. |
| 25 | `a1b5c9d3e7f2` notification prefs and settings | 2026-12-04 | Adds `space_notification_prefs`, `notifications.travel_space_id`, quiet hours, distance unit and appearance to user_preferences, and `users.username_visibility`. |
| 22 | `c7e1a9d3b5f2` onboarding planning inputs | 2026-12-04 | Adds 14 nullable planning columns to user_preferences (home city, nearest airport, party, group size, trip length, date flexibility, nightly spend, stay priority, flight preferences, preferred providers, onboarding step). |
| 23 | `d2a6f4c8e1b3` slot option provider | 2026-12-04 | Adds nullable provider, url and price_observed_at to slot_options. |

| 24 | `e4b8c2d6a9f1` return loop | 2026-12-04 | Adds nullable opened_by_id, opened_at and prompt_dismissed_at to slot_options. |

| 25 | `a9c3e5b7d1f2` model gateway | 2026-12-04 | Adds task, status and cost_micro_usd to ai_usages. |

Later revisions, up to `e2a7c5d91b34` (onboarding events), are described with their tables above.

| Latest | `f7b2d9c4e6a1` server-only tables | COMMIT_HASH | Turns on row level security for every public table with no policies, and removes table and sequence privileges from the `anon` and `authenticated` roles, including the defaults for new tables. Postgres only (no-op on SQLite). Downgrading leaves the restriction in place. |
| Previous | `e5a1c7b3d9f2` photo file size bigint | 18b3dab | Changes `memory_photos.file_size` from Integer to BigInteger (64-bit), so files above about 2 GB fit. Downgrading narrows it back to Integer.
| Previous | `a9d4e7b1c3f6` share links | 33023bf | Creates `share_links` with its indexes (unique `share_id`; `user_id`, `space_id`, and `(user_id, config_hash)`). Downgrading drops the table (live public links stop working). |
| Previous | `f8a2c6e0b4d9` city guides and place photos | 0bfd87b | Creates `city_guides` and `place_photos` (both with unique keys). Downgrading drops both tables (cached guides and photo records are lost; the R2 files stay). |
| Previous | `d5e9f3a7b2c8` chat history | 2026-12-21 | Adds `conversations.title`, `updated_at`, `closed_at`, `closed_reason`, an index on `conversations.travel_space_id`, and `conversation_messages.payload`. Downgrading drops them (titles, closed state and stored cards are lost). |
| Previous | `c4d8e2f6a1b7` emailed sign-in codes | 2026-12-21 | Creates `email_codes` with an index on `email`. Downgrading drops the table (pending codes are lost, harmless). |
| Earlier | `b3e7d1f5a9c4` users contact email | 2026-12-17 | Adds nullable `users.contact_email`. Downgrading drops the saved addresses. |
| Earlier | `f7c3a9e5d218` users email optional | 2026-12-16 | Makes `users.email` nullable. Downgrading fails while accounts without an email exist. |

The current head is `f7b2d9c4e6a1` (must run on deploy). Migrations 5 onward add to existing tables with Alembic batch operations, which is how SQLite supports altering tables.

Two points about how the schema is created:

- **Postgres** (staging and production): the Dockerfile runs `alembic upgrade head` before starting the server, so migrations are the source of truth.
- **SQLite** (local): tables are created automatically from the models on startup unless `TRAVEL_OS_AUTO_CREATE=0`. A local SQLite file can therefore differ from what the migrations produce. Run the tests and a migration against Postgres before relying on a schema change.

## Related pages

- [Architecture](architecture.md)
- [Configuration and operations](configuration-and-operations.md)

*Last reviewed: 2026-12-22, COMMIT_HASH · table access section and migration `f7b2d9c4e6a1` (row level security and Data API privileges). Previously 2026-12-22, 18b3dab · migration `e5a1c7b3d9f2` (`memory_photos.file_size` BigInteger, down from `a9d4e7b1c3f6`); `conversation_messages.payload` holds `follow_ups`. Previously 2026-12-21, 33023bf (share links) · `share_links` table, migration `a9d4e7b1c3f6` (down from `f8a2c6e0b4d9`). Previously 0bfd87b: `city_guides` and `place_photos` tables, migration `f8a2c6e0b4d9`. Previously be164ad: chat history columns, migration `d5e9f3a7b2c8`. Previously 2026-12-21 against commit 912adf5: `email_codes` table, migration `c4d8e2f6a1b7`. Previously 2026-12-17 against commit f1e46bd: `users.contact_email`, migration `b3e7d1f5a9c4`. Previously 2026-12-16 against the itinerary-direct change. `itinerary_items` gained `listing` (JSON, the Discover tile) and `added_by_id` (user FK, SET NULL); migration `a8d2c6e4f1b3`.*
| 25 | `b3d7f1a9c5e2` shared photo files | 2026-12-04 | Adds `file_key`, `thumb_key`, `content_type`, `file_size` and an indexed `sha256` to memory_photos. |
| 40 | `c9e1a7d35f60` member travel window | 2026-12-08 | Adds nullable `arrives_on` and `leaves_on` (dates) to trip_members: the days a member is on the trip when that is only part of it. Empty means the whole trip. |
| 41 | `d1f4b8c27a93` trip pass and capture time | 2026-12-15 | Adds `captured_at` to memory_photos and the `trip_passes` table. |
| 40 | `c9e1a7d35f60` member travel window | 2026-12-08 | Adds `arrives_on` and `leaves_on` to trip_members. |
| 39 | `b8d4f0a26c53` decision city | 2026-12-08 | Adds `city` and `to_city` (120) to slots. |
| 38 | `a7c3e9d15b42` decision time and end day | 2026-12-08 | Adds `end_day` (date) and `time` (5) to slots. |
| 37 | `d4a8c1e6f902` tile decisions | 2026-12-07 | Adds `note` (text), `listing` (JSON) and `source` (20) to slots, and `slot_id` (FK to slots, SET NULL, indexed) to itinerary_items. |
| 36 | `c9e2f4a7d813` saved listing city | 2026-12-07 | Adds nullable `city` (120) to saved_listings. |
| 35 | `e5b9d3f7a2c4` provider usage | 2026-12-07 | Creates `provider_usage`. |
| 34 | `d4a8c2e6f1b3` booking travellers and seats | 2026-12-07 | Adds `traveller_ids` and `seats` (JSON, default empty list) to bookings. |
| 33 | `c3e7a9d1f4b2` trip city nights | 2026-12-07 | Adds nullable `nights` to trip_cities. |
| 32 | `b8d4f2a6c3e7` trip cities | 2026-12-07 | Creates `trip_cities` and adds nullable `city` to itinerary_items. |
| 31 | `a7c3e9f1b5d2` option live price | 2026-12-05 | Adds nullable `provider_id`, `external_id`, `listing_query`, `details`, `price_previous`, `price_checked_at`, `availability` to `slot_options`, for the price watch. |
| 30 | `e5f9a3b7c1d6` option details | 2026-12-04 | Adds `free_cancellation`, `breakfast_included`, `rating` to `slot_options`. |
| 29 | `d4e8f2a6b0c5` idempotency keys | 2026-12-04 | Adds `idempotency_keys` (user_id, key, route, response JSON; unique per user and key). |
| 28 | `c3d7e1f5a9b4` trip start mode and currency | 2026-12-04 | Adds nullable `start_mode` and `currency` to travel_spaces. |
| 27 | `b2c6d0e4f8a3` residence permits | 2026-12-04 | Adds `residence_permits`. |
| 26 | `c8e2a4f6b1d3` user plans | 2026-12-04 | Adds `plan` (free default), `plan_until` and `plan_source` to users. Set only by the plan webhook. |
