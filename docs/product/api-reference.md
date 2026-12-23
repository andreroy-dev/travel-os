# Travel OS API reference

Every HTTP endpoint of the FastAPI backend in `apps/api`. Paths were taken from the route decorators in `apps/api/app/api/v1/routes/*.py`, the tag list in `apps/api/app/api/v1/router.py`, and the mount prefix in `apps/api/app/main.py`.

## Basics

**Base URL.** All routes are mounted under `/api/v1` (`app.include_router(router, prefix="/api/v1")`). Every path below is shown in full, for example `GET /api/v1/travel-spaces`. The host depends on the deployment.

**Authentication.** Send a bearer token on every request that needs a signed-in user:

```
Authorization: Bearer <access token>
```

The token is either a Travel OS dev token (from `POST /api/v1/auth/dev-login`, development only) or a Supabase access token. A first sign-in with a Supabase identity creates the user. A missing token gives `401 {"detail": "Sign in again."}`.

**Optional header.** `X-Timezone: <IANA zone, e.g. Europe/Lisbon>` on any signed-in request. While the traveller has not picked a zone in Profile (`timezone_auto`), the server saves the phone's zone. Endpoints that depend on "today" (`Today` dependency) use this header first, then the saved zone, then UTC.

**Error format.** Application errors are raised as `AppError(status_code, detail)` and returned as:

```json
{ "detail": "Not found." }
```

Limit errors (402, 413, 429) also carry a machine `code` next to `detail` (2026-12-21, d67e6c1): the app switches on `code`, and shows `detail` as the fallback text. The codes are listed under [Plan limit codes](#plan-limit-codes).

Request validation failures (bad body or query) use FastAPI's standard 422 shape, where `detail` is a list of field errors. Common statuses: 401 not signed in, 403 role too low, 404 not found or not visible to you, 409 conflict, 410 expired invite, 422 invalid input.

**Access rules used in the tables.**

- **Signed-in user**: any valid bearer token.
- **Trip role**: roles rank owner > editor > contributor > viewer. The trip creator is always owner. Someone who is not on the trip gets 404 (trip ids are not revealed). A member with too low a role gets 403.
- **Default rule (`owned` helper)**: a trip is checked by membership. A read (GET/HEAD/OPTIONS) needs viewer. Any other method needs editor. Records filed to a trip follow that trip's rules. Records with no trip are private to the person who made them (404 for anyone else). Where a route asks for a specific role, the table says so.
- **Public**: no token.
- **Webhook secret**: `X-Inbound-Secret` header.
- **GitHub OIDC**: `Authorization: Bearer <GitHub Actions OIDC token>`.

**Health.** `GET /api/v1/health` is public. It runs `SELECT 1` and returns `{"status": "ok", "service": "travel-os"}`. If the database is unreachable the request fails with a server error.

## Endpoint count by tag

| Tag | Endpoints |
|---|---|
| account | 11 |
| travel | 25 |
| bookings | 12 |
| itinerary | 3 |
| inbox | 12 |
| dashboard | 1 |
| assistant | 2 |
| inventory | 5 |
| places | 1 |
| living | 22 |
| memories | 8 |
| map | 1 |
| wallet | 16 |
| tools | 9 |
| members | 5 |
| slots | 17 |
| ledger | 6 |
| reviews | 4 |
| forwarding | 5 |
| jobs | 1 |
| share-cards | 10 |
| share-links | 6 |
| **Total** | **164** |

The 164 is the count of route decorators (2026-12-22: one added, `GET /packing/suggestions`). `DELETE /travel-spaces/{space_id}` and `POST /travel-spaces/{space_id}/archive` share one handler and are listed as two rows. The three public `/c/{shareId}` page routes are not counted: they are not in the OpenAPI schema.

---

## account

Sign-in, profile, preferences, push tokens, health. Source: `routes/account.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| POST | `/api/v1/auth/dev-login` | Get a dev token for an email; creates the user if new. Only works when the environment is `development` and dev login is on, otherwise 404. | Public | `{email, display_name}` | `{access_token, token_type: "bearer"}` |
| POST | `/api/v1/auth/email/start` | Email a 6-digit sign-in code from Vyago (through Resend). Same answer whether or not the address has an account. In development with no provider key, the code comes back as `dev_code`. Errors: 422 bad email; 429 `code_cooldown` (45 s between codes); 429 `code_limit` (6 per hour per email); 503 in production without `RESEND_API_KEY`; 502 if the provider refuses. | Public | `{email}` | `{sent: true, length: 6, expires_in: seconds, dev_code?}` |
| POST | `/api/v1/auth/email/verify` | Check the code (single use, 10 minutes, 5 attempts) and get a one-time token for Supabase. Errors: 400 `code_invalid` (wrong, expired, used or locked); 503 without Supabase config in production; 502 if Supabase refuses. In development without Supabase it returns `access_token` instead (dev login must be on). | Public | `{email, code}` | `{token_hash}` or `{token_hash: null, access_token}` |
| GET | `/api/v1/auth/config` | Tell the app which sign-in methods the server accepts. | Public | none | `{dev_login: bool, supabase: bool, email_code: bool}` |
| GET | `/api/v1/health` | Liveness and database check. | Public | none | `{status: "ok", service: "travel-os"}` |
| GET | `/api/v1/users/me` | Read the signed-in user. | Signed-in user | none | `UserOut`: `id, email` (null when the sign-in shared none), `contact_email` (null when not given), display_name, username, home_base` |
| PATCH | `/api/v1/users/me` | Update name, username, contact email or home base. A bad contact email gives 422 "That email doesn't look right."; a taken username gives 409; an empty username is refused once one is set (422). | Signed-in user | `UserUpdate`: `display_name?, username? (max 30), contact_email? (max 320), home_base?` | `UserOut` |
| GET | `/api/v1/users/username-check` | Check whether a username is usable. | Signed-in user | query `name` | `UsernameCheck` (availability result) |
| GET | `/api/v1/users/me/access-log` | Your audit trail; `kind` = documents, roles or accounts (else 422), `limit`. | Signed-in user | query | `AccessLogEntry[]` |
| GET | `/api/v1/users/me/export` | Export all of the user's account data. | Signed-in user | none | JSON object of account data |
| DELETE | `/api/v1/users/me` | Delete the account, its data and its Supabase login. If Supabase refuses or is unreachable, nothing is deleted. | Signed-in user | none | 204; 502 |
| POST | `/api/v1/onboarding/events` | Record an onboarding funnel event; body `step` (`^[a-z0-9_-]+$`, max 32) and `action` (`reached`, `skipped`, `finished`). Source `routes/onboarding.py`. | Signed-in user | body | 204 |
| GET | `/api/v1/onboarding/preview` | Dream trip preview: `destination, origin, currency, best_days[], flights[] (each keeps `details`: airline, flight number, times, return leg), dates{start, end, nights, source: fares|estimate}, stays[] (up to 3, budget-ordered), itinerary{start, days (one per night, 3 to 7), tiles[]}, live{flights, itinerary, stays}`; nights follow the saved trip length (weekend 2, week 6, two_three_weeks 14, month_plus 28); the itinerary follows the saved pace, interests, food and budget. Query `destination`, `country`. Source `routes/onboarding.py`, `services/onboarding_preview.py`. | Signed-in user | `destination`, `country` | JSON |
| GET | `/api/v1/preferences` | Read travel preferences. | Signed-in user | none | `PreferenceOut` |
| PUT | `/api/v1/preferences` | Replace travel preferences. | Signed-in user | `PreferenceIn`: `home_currency (kept when a partial save leaves it out), locale (BCP 47), timezone, timezone_auto?, budget_level? (shoestring/mid/comfort/luxury), travel_style?, interests[], food_preferences[], accommodation_preferences[] (max 20 tags of 40 chars), accessibility_notes?, notifications_enabled, home_country?, residency_country?, passport_nationality? (2-letter), trip_type?, pace?, climate?, available_time?, provider_priority?, home_city?, nearest_airport? (3 letters), travelling_party?, group_size? (1-20), trip_length?, date_flexibility?, nightly_spend? (0-50,000,000, in the home currency), stay_priority?, flight_stops?, flight_times[], preferred_airlines[], flight_sort?, preferred_providers[], onboarding_step? (0-40), dream_destination?, dream_country? (2-letter), onboarding_done?, checklist_dismissed?, quiet_start? / quiet_end? (HH:MM, both or neither, else 422), distance_unit? (km/mi), appearance? (light/dark/auto)`. All optional and partial. Optional `X-Timezone`. | `PreferenceOut` = the same fields plus `profile_answered`, `profile_total` and `onboarding_complete` (true when home country is set and passport nationality is set or `onboarding_done`) |
| POST | `/api/v1/push-tokens` | Register a push token for this device. | Signed-in user | `{token (8-255 chars), platform = "ios"}` | 204 |

## travel

Trips ("travel spaces"), stays, journeys, destinations, saved places. Source: `routes/travel.py`. A trip is a `TravelSpaceOut`: `id, title, kind, status, start_date, end_date, destination_name, country_code, summary, approx_month, is_group`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/travel-spaces` | List trips you own or joined. Rolls statuses forward by date. Each `TravelSpaceOut` has `has_cities` (2026-12-22; also on single-trip responses). | Signed-in user | query `archived=false` (true lists only archived) | `TravelSpaceOut[]`. Every `TravelSpaceOut` includes `trip_phase`: `name` (before, during, after), `starts_on`, `ends_on`, `start_timezone`, `end_timezone`, `today`, `today_timezone`, `day` (during only), `days` |
| POST | `/api/v1/travel-spaces` | Create a trip; you become owner. | Signed-in user | `TravelSpaceIn`: `title, kind = holiday, status = planning, start_date?, end_date?, destination_name?, country_code?, summary?, approx_month? (YYYY-MM), is_group = false, start_mode? (booked, planning, both), currency?, cities? ([{name, country_code?, nights?}])` | `TravelSpaceOut` (201). A trip with the default status starts Planning before its start date, then Active or Completed by its dates; `cities` become the trip's planned cities (nights null = an even share); currency defaults to the destination country's. |
| GET | `/api/v1/travel-spaces/preview` | What a new trip would start as, for the wizard. | Signed-in user | query `start_date?, end_date?, country_code?` | `{status, nights, days, schengen, currency}`; 422 if the end is before the start |
| GET | `/api/v1/travel-spaces/{space_id}` | Read one trip. | Trip viewer | none | `TravelSpaceOut` |
| PATCH | `/api/v1/travel-spaces/{space_id}` | Edit a trip. | Trip editor | `TravelSpacePatch` (same fields as create, all optional, plus `clear_itinerary` bool, default false) | `TravelSpaceOut` (adds `start_mode`, `currency`, `date_mode` = fixed, flexible or open_ended). 409 code `itinerary_exists` ("Hey, you already have an itinerary in place for this. Are you sure you want to change your dates?") when the dates change on a trip with planned items and `clear_itinerary` is not true; with it, planned items not linked to a booking, stay or journey are deleted and the trip's open AI chats are closed (`dates_changed`). |
| POST | `/api/v1/travel-spaces/{space_id}/merge` | Merge another trip into this one. | Trip owner on both trips | `{from_space_id}` | `TravelSpaceOut` |
| DELETE | `/api/v1/travel-spaces/{space_id}` | Archive the trip (same handler as the archive route; nothing is deleted). | Trip owner | none | 204 |
| POST | `/api/v1/travel-spaces/{space_id}/archive` | Archive the trip. | Trip owner | none | 204 |
| POST | `/api/v1/travel-spaces/{space_id}/restore` | Restore an archived trip; status is recomputed from dates and today. | Trip owner | none | `TravelSpaceOut` |
| GET | `/api/v1/travel-spaces/{space_id}/date-suggestion` | The trip's dates widened to cover its live bookings, only when a booking falls outside them (never shrinks). | Trip owner | none | `{suggestion: {start_date, end_date, bookings} or null, current}` |
| GET | `/api/v1/travel-spaces/{space_id}/coverage` | Night-by-night stay coverage. | Trip viewer | none | `StayCoverageOut`: `nights[]` (each with `city`), `gaps[]`, `moves[]` (each with `from_city`, `to_city`; only between two different known cities, booked or planned), `total_nights, covered_nights` |
| GET | `/api/v1/travel-spaces/{space_id}/cities` | The cities the trip visits, in order (booked ones rebuilt from bookings). | Trip viewer | none | `TripCityOut[]`: `id, name, country_code, arrive_on, leave_on, nights, source (booking or manual), position, booking_ids` |
| PUT | `/api/v1/travel-spaces/{space_id}/cities` | Replace the planned cities, in order (booked ones untouched). Query `force` (default false). 409 `booking_conflict` if a confirmed booking would be in the wrong city; 409 `needs_confirmation` if only unbooked decisions are affected (repeat with `force=true`). | Trip editor | `TripCityPlanIn`: `{cities: [{name, country_code?, nights?, arrive_on?, leave_on?}]}` | `TripCityOut[]` |
| GET | `/api/v1/travel-spaces/{space_id}/days` | Each day of the trip with its city. | Trip viewer | none | `TripDaysOut`: `days[]` (`date, city, country_code, source, from_city, departure, next_city, next_on`), `stops[]` (`name, country_code, source, city_id, arrive_on, leave_on, nights`; on a trip with no dates `days` is empty and stops come back in order with null dates and `nights` only if planned), `conflicts[]` (`planned_city, booked_city, start, end, nights, booking_ids`: booked stays in another city than the plan, only when every planned city has nights; hidden on nights where bookings clash), `clashes[]` (`cities, travellers, start, end, nights, booking_ids, bookings[{id, provider, city}]`: one person has stays in two towns on the same night), `my_window` (`{arrives_on, leaves_on}` of the caller, null for the whole trip; each day also has `in_window`), `people_gaps[]` (`you_missing` and `you_covered` for the caller; a member is only expected on the days of their own window; `kind` stay or travel, `category, city, start, end, nights, missing[{user_id, name}], covered[{user_id, name}], bookings, key`: group trips only, a stay or a flight/train/bus/ferry arrival covers some members and not others; ones dismissed as `people` are left out) |
| POST | `/api/v1/travel-spaces/{space_id}/cities/follow-booking` | The booking is right: change the plan so those nights are in the booked city. | Trip editor | `TripConflictIn`: `{start, end}` (end = the morning after the last night) | `TripDaysOut`; 409 if no conflict on those nights, 422 if end is before start |
| POST | `/api/v1/travel-spaces/{space_id}/cities` | Add a planned city. | Trip editor | `{name, country_code?, nights?, arrive_on?, leave_on?}` | `TripCityOut[]` (201); 409 if already on the trip |
| PATCH | `/api/v1/travel-spaces/{space_id}/cities/{city_id}` | Edit a planned city (same `force` rules as PUT). | Trip editor | `TripCityPatch` (same fields, optional) | `TripCityOut`; 404 if missing, 409 for a booked city |
| DELETE | `/api/v1/travel-spaces/{space_id}/cities/{city_id}` | Remove a planned city. | Trip editor | none | 204; 404 if missing, 409 for a booked city |
| GET | `/api/v1/travel-spaces/{space_id}/summary` | Trip summary. | Trip viewer | none | JSON object |
| GET | `/api/v1/travel-spaces/{space_id}/stay-search` | Provider search links for a gap's dates (no listings or prices). | Trip viewer | query `start, end (after start), city? (max 160)` | `{city, links, disclosure}`; 422 if no city can be found |
| POST | `/api/v1/travel-spaces/{space_id}/prompts/dismiss` | Dismiss a gap or move prompt. | Trip viewer | `{kind: "gap", "move" or "people", key (10-32 chars)}` | 204 |
| GET | `/api/v1/travel-spaces/{space_id}/stays` | List stays on a trip. | Trip viewer | none | `StayOut[]` |
| POST | `/api/v1/stays` | Add a stay. | Trip editor if `travel_space_id` is set, otherwise private | `StayIn`: `travel_space_id?, title, accommodation_type?, destination_name?, country_code?, start_date?, end_date?, notes?` | `StayOut` (201): `id, travel_space_id, title, accommodation_type, start_date, end_date, notes` |
| DELETE | `/api/v1/stays/{stay_id}` | Delete a stay. | Trip editor (or creator if no trip) | none | 204 |
| POST | `/api/v1/journeys` | Add a journey (travel leg). | Trip editor if `travel_space_id` is set, otherwise private | `JourneyIn`: `travel_space_id?, origin_label, destination_label, mode = "other", depart_on?, arrive_on?, notes?` | `JourneyOut` (201) |
| GET | `/api/v1/travel-spaces/{space_id}/journeys` | List journeys on a trip. | Trip viewer | none | `JourneyOut[]` |
| DELETE | `/api/v1/journeys/{journey_id}` | Delete a journey. | Trip editor (or creator if no trip) | none | 204 |
| GET | `/api/v1/destinations` | Search destinations. | Signed-in user | query `q` (max 160) | `DestinationOut[]`: `id, name, kind, country_code, latitude, longitude` |
| POST | `/api/v1/destinations` | Add a destination. | Signed-in user | `DestinationIn`: `name, kind = "city", country_code?, latitude?, longitude?` | `DestinationOut` (201) |
| GET | `/api/v1/saved-places` | List saved places, optionally for one trip. | Signed-in user; trip viewer if filtered | query `travel_space_id?` | `SavedPlaceOut[]`: `id, name, category, address, latitude, longitude, travel_space_id, status, notes` |
| POST | `/api/v1/saved-places` | Save a place. | Trip editor if `travel_space_id` is set, otherwise private | `SavedPlaceIn`: `name, category = "place", address?, country_code?, latitude?, longitude?, travel_space_id?, status = saved, notes?, destination_name?` | `SavedPlaceOut` (201) |
| PATCH | `/api/v1/saved-places/{place_id}` | Change a saved place's status. | Trip editor (or creator if no trip) | `{status}` | `SavedPlaceOut` |
| PATCH | `/api/v1/itinerary-items/{item_id}/location` | Set coordinates on a non-booking itinerary item. | Trip editor | `{latitude, longitude}` | 204 |
| PATCH | `/api/v1/saved-places/{place_id}/location` | Set a saved place's coordinates. | Trip editor (or creator if no trip) | `{latitude (-90..90), longitude (-180..180)}` | `SavedPlaceOut` |
| DELETE | `/api/v1/saved-places/{place_id}` | Delete a saved place. | Trip editor (or creator if no trip) | none | 204 |

## bookings

Bookings, the pending-bookings queue and trip suggestions. Source: `routes/bookings.py`. `BookingOut`: `id, travel_space_id, category, provider, confirmation_reference, status, source, starts_at, ends_at, timezone, end_timezone, location_label, latitude, longitude, price_amount, price_currency, cancellation_policy, notes, details`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/bookings/fields` | Catalogue of per-category detail fields for booking forms. | Public (no auth dependency) | none | list of `{category, label, group, fields[]}`; `group` is `travel` for flight, train, bus, ferry, cruise, transfer and car_rental, otherwise the category |
| GET | `/api/v1/bookings/pending` | Bookings read from email that are not yet filed to a trip. | Signed-in user | none | `PendingBookingOut[]` (`BookingOut` plus `suggested_space_id, suggested_space_title, questions[]`) |
| POST | `/api/v1/bookings/pending/add-all` | File every pending booking to a trip. | Signed-in user | none | `FiledBookingOut[]`: `booking_id, travel_space_id, travel_space_title, created_space` |
| POST | `/api/v1/bookings/{booking_id}/add-to-itinerary` | File one pending booking to a trip (a suggested one if none is given). | Booking owner, or editor on its trip; trip editor if a trip is named | `{travel_space_id?, traveller_ids?, for_everyone?}` (`for_everyone` attaches every trip member; `traveller_ids` must be trip members) | `FiledBookingOut` (adds `party_size`, `trip_size`, `needs_more_bookings`) |
| POST | `/api/v1/bookings/{booking_id}/dismiss-pending` | Dismiss a pending booking. | Booking owner or trip editor | none | 204 |
| GET | `/api/v1/trips/suggestions` | Suggested new trips grouped from unfiled bookings. | Signed-in user | none | `TripSuggestionOut[]`: `booking_ids, destination, start_date, end_date, booking_count, headline, suggested_title` |
| POST | `/api/v1/trips/suggestions/accept` | Create a trip from a suggestion and file its bookings. The app now uses the full new-trip form plus `add-to-itinerary` instead. | Signed-in user | `{booking_ids (min 1), title}` | `FiledBookingOut[]` (201) |
| GET | `/api/v1/bookings` | List bookings: for one trip, or all of yours. | Signed-in user; trip viewer if filtered | query `travel_space_id?` | `BookingOut[]` |
| POST | `/api/v1/bookings` | Create a booking. | Trip editor if `travel_space_id` is set, otherwise private | `BookingIn`: `travel_space_id?, category, provider, confirmation_reference? (max 64), status = confirmed, starts_at?, ends_at?, timezone?, end_timezone?, location_label?, latitude?, longitude?, price_amount?, price_currency?, cancellation_policy?, notes?, details?, traveller_ids?, seats?` (details over 20,000 characters gives 422). `traveller_ids`: who the booking is for, trip members only (422 otherwise); empty means the person who added it. `seats`: `[{seat, user_id?, name?}]`, upper-cased; a seat's `user_id` must be one of the travellers (422). `BookingOut` returns both | `BookingOut` (201) |
| GET | `/api/v1/bookings/{booking_id}` | Read a booking with where it came from. | Booking owner or trip viewer | none | `BookingDetailOut` = `BookingOut` plus `sources[]` (`kind, subject, received_at, url`) |
| PATCH | `/api/v1/bookings/{booking_id}` | Partial update; only sent fields change. Changing `category` reshapes `details` for the new type (flight-only keys and segments dropped, airline and operator carried across), also when `details` is sent. Removing a traveller drops their seat; moving the booking to another trip keeps only that trip's members. | Booking owner or trip editor | `BookingPatch` (same fields as create, all optional) | `BookingOut` |
| DELETE | `/api/v1/bookings/{booking_id}` | Delete a booking. | Booking owner or trip editor | none | 204 |

## itinerary

Source: `routes/itinerary.py`. `ItineraryOut`: `id, booking_id, stay_id, journey_id, travel_space_id, kind, status, title, starts_on, ends_on, starts_at, ends_at, timezone, end_timezone, location_label, latitude, longitude`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/itinerary` | Itinerary for one trip or all of yours. | Signed-in user; trip viewer if filtered | query `travel_space_id?`, `view = chronological` (chronological, calendar or map) | `ItineraryViewOut`: `view, items[]`, plus `days` (calendar) or `located` and `unlocated` (map) |
| POST | `/api/v1/itinerary/plans` | Add a manual plan item. | Trip editor | `{travel_space_id, title, starts_on, location_label?}` | `ItineraryOut` (201) |
| POST | `/api/v1/travel-spaces/{id}/itinerary/items` | Put a pick on the itinerary directly, with no decision. Body: `{title, tab?, listing?, day?, end_day?, time?, city?, location_label?, latitude?, longitude?}`; `listing` is the Discover tile (its `booking_url` is the provider link). | Contributor | see left | `ItineraryOut` (201) |
| PATCH | `/api/v1/itinerary/plans/{item_id}` | Toggle confirmed (status planned and confirmed) and/or change `time` (HH:MM) and `day`. Contributor or higher. | Contributor | `{confirmed?, time?, day?}` | `ItineraryOut` |
| POST | `/api/v1/itinerary/plans/{item_id}/booking` | Attach a booking you made to this pick: it keeps its tile, gains `booking_id` and turns confirmed. 409 if it already has a booking. | Contributor | `{booking_id}` | `ItineraryOut` |
| DELETE | `/api/v1/itinerary/plans/{item_id}` | Delete a plan item. Any trip member with contributor or higher may remove it (booked, stay and journey items still return 409). | Contributor | none | 204 |

## inbox

Email and document import, Gmail integration, reminders, notifications. Source: `routes/inbox.py`. `IngestOut`: `status, classification, booking_id, detail`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| POST | `/api/v1/emails/import` | Parse a forwarded email text into a booking or review. | Signed-in user | `{external_id, subject = "", body = "", received_at?}` | `IngestOut` |
| POST | `/api/v1/emails/inbound` | Mail provider webhook for private forwarding addresses. Returns 404 if forwarding is not set up, 401 on a wrong secret, 404 for an unknown address. | Webhook secret (`X-Inbound-Secret`, compared in constant time) | `InboundMailIn`: parsed `to, from, subject, text, html, message_id, headers, spf, dkim, dmarc, attachments[]` or a base64 `raw` message | `InboundResultOut`: `status, classification, booking_id, detail, parts[]` |
| POST | `/api/v1/documents` | Upload a PDF, TXT, EML or Apple Wallet `.pkpass` to read bookings from (a pass is read by code, including its boarding-pass barcode). Other file types are recorded for review with a message. | Signed-in user; trip editor if `travel_space_id` is set | multipart: `file`, `travel_space_id?` | `IngestOut` |
| POST | `/api/v1/documents/barcode` | Read a pasted boarding-pass barcode (IATA text) and file it as a booking for review, same dedupe as mail. 422 if it is not a readable barcode. | Signed-in user; trip editor if `travel_space_id` is set | `{text, travel_space_id?}` | `IngestOut` |
| GET | `/api/v1/integrations/gmail` | Status of linked Gmail inboxes. | Signed-in user | none | `IntegrationOut`: `provider, status, scopes[], last_synced_at, accounts[]` (`id, email, status, last_synced_at`) |
| POST | `/api/v1/integrations/gmail/connect` | Start Gmail OAuth. | Signed-in user | `{return_to?}` | `{authorization_url}` |
| GET | `/api/v1/integrations/gmail/callback` | OAuth redirect target; returns a small HTML page. | Public, but needs the signed `state` token from the connect call | query `state, code?, error?` | HTML |
| DELETE | `/api/v1/integrations/gmail` | Disconnect every linked Gmail account. | Signed-in user | none | 204 |
| DELETE | `/api/v1/integrations/gmail/{account_id}` | Disconnect one Gmail account; bookings already read stay. | Signed-in user | none | 204 |
| POST | `/api/v1/integrations/gmail/sync` | Sync bookings from Gmail now. | Signed-in user; trip editor if `travel_space_id` is set | query `travel_space_id?, account_id?` | `IngestOut[]` |
| GET | `/api/v1/reminders` | Upcoming reminders (bookings, documents, visa, slots). | Signed-in user | none | `ReminderOut[]`: `kind, title, body, when` |
| GET | `/api/v1/notifications` | List notifications; query `group` (votes, bookings, money, other), `space_id`, `unread`. | Signed-in user | none | `NotificationOut[]`: `id, kind, title, body, read_at, created_at, travel_space_id, group` |
| GET | `/api/v1/notifications/unread-count` | Unread total. | Signed-in user | none | `{unread}` |
| POST | `/api/v1/notifications/read-all` | Mark all read. | Signed-in user | none | `{unread: 0, marked}` |
| GET | `/api/v1/travel-spaces/{id}/notification-settings` | Own per-trip topic switches. | Trip member | none | `suggestions, votes, decisions, not_booked, deadlines, booking_changes (always true)` |
| PUT | `/api/v1/travel-spaces/{id}/notification-settings` | Save them. | Trip member | the five booleans | same |
| GET | `/api/v1/travel-spaces/{id}/calendar.ics` | Trip as an iCalendar file. | Trip member | none | `text/calendar` |
| GET | `/api/v1/users/find?username=` | Find a person, honouring their visibility. | Signed-in user | none | public profile; 404 if hidden or unknown |
| POST | `/api/v1/notifications/{notification_id}/read` | Mark a notification read. | Signed-in user (own notification) | none | `NotificationOut` |

## dashboard

Source: `routes/dashboard.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/dashboard` | Adaptive home screen, for the current trip or `travel_space_id` (a trip of yours; others are ignored). | Signed-in user | `travel_space_id` (optional; uses `X-Timezone`) | `DashboardOut`: `mode, headline, travel_space` (with `trip_phase`)`, focus[], today[], situation, photo` (a stored free photo of the trip's current place with its credit, or null) |

## assistant

Source: `routes/assistant.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/ai/usage` | The caller's own AI use against the caps (no prompts). | Signed-in user | none | `plan, enabled, today_requests, daily_limit, month_requests, monthly_limit, month_spend_usd, monthly_spend_cap_usd, drafts_used, drafts_limit` (`drafts_limit` null for Premium) |
| GET | `/api/v1/plan` | The caller's plan, limits, current use and Premium limits. | Signed-in user | none | `plan, plan_until, limits, use (ai, photo_bytes, active_spaces), premium_limits, keeper_limits, video_limits, trip_passes, billing_enabled` |
| POST | `/api/v1/plan/webhook` | A payment provider sets or ends someone's plan. 404 until `PLAN_WEBHOOK_SECRET` is set; 401 on a wrong secret. | `Authorization: Bearer <secret>` | `user_id` or `email`, `plan` (free or premium), `until`, `source` | `user_id, plan` |
| GET | `/api/v1/admin/costs` | This month's model spend, cost per active AI user, stored photo bytes and plan counts. Same secret. | `Authorization: Bearer <secret>` | none | `ai, photo_storage, users, premium_users` |
| POST | `/api/v1/ai/chat` | Trip companion chat. A change is only proposed, never written, until the traveller confirms. Re-drafts only on clear wording, and questions about saved plans are not searches (2026-12-22). | Signed-in user | `{message (1-4000), travel_space_id?, conversation_id?}` | `ChatOut`: `conversation_id, title?, reply (plain text), used_model, proposal?, cards[], follow_ups[]` (2026-12-22: `follow_ups` holds up to 3 short contextual suggestions, model-written or state-based) (`ActivityCard`: `id?, source, kind, title, day?, end_day?, time?, place?, status?, detail?, tab?, listing?` (2026-12-22: `source` can be `discover`, with `tab` and `listing` for cards that open a Discover listing), max 8) (`ActionProposal`: `kind, title, travel_space_id, start_date?, end_date?, starts_on?, slot_id?, tiles?`). For the trip owner, "draft a whole itinerary" returns kind `draft_itinerary` with `tiles[{tab, day, title, listing, city}]`. |
| GET | `/api/v1/ai/conversations` | The caller's chats for one trip, newest first (untitled chats left out). Without a trip, the general chats. | Signed-in user (trip viewer) | query `travel_space_id?` | `[{id, title, travel_space_id, created_at, updated_at, closed, closed_reason}]` |
| GET | `/api/v1/ai/conversations/{conversation_id}` | One chat with its messages. 404 if not the caller's. | Chat owner | none | conversation fields plus `messages[{id, role, content, cards, proposal, created_at}]` |
| DELETE | `/api/v1/ai/conversations/{conversation_id}` | Delete a chat. 404 if not the caller's. | Chat owner | none | 204 |
| POST | `/api/v1/ai/changes/{change_id}/undo` | Undo a draft the caller added (`draft_pushed`). Removes items that are still planned and unbooked; keeps the rest. 404 if not the caller's push, 409 if already undone. | Signed-in user | none | `{removed, kept}` |
| GET | `/api/v1/ai/greeting` | Companion greeting for a trip. | Signed-in user | query `travel_space_id?` | `{name, days_until, city, line, open_days, cards[{kind, id, title, sub, prompt, day}] (max 3), chips (max 3)}` |
| POST | `/api/v1/ai/feedback` | Records "not for me" or "more like this" on a companion card (audit row). | Signed-in user | `{card_id, signal (not_for_me or more_like_this; else 422), travel_space_id?}` | `{ok}` |
| POST | `/api/v1/planner/brief` | Turn a request into a validated trip brief. Writes nothing. | Signed-in user (contributor if a trip is given) | `{request (3-1000), travel_space_id?}` | `{brief{destination, start_date, end_date, travellers, budget_level, pace, interests, stops[{city, nights}]}, used_model}` |
| POST | `/api/v1/travel-spaces/{id}/planner/draft` | Save a brief as open decisions with sourced options (max 14 days). Nothing booked. Uses the model to write day themes (city guides shared by all users). Free plan: 3 model-written drafts a month; over that, 429 `code: draft_limit`. | Contributor+ | `{brief}` | `{created, skipped, brief, stops}` (201); `brief.stops` replace the trip's planned cities |
| POST | `/api/v1/travel-spaces/{space_id}/planner/push` | The owner said yes to the companion's draft: each chosen tile becomes a plain itinerary item (with the tile and a default time: stay 15:00, activity 10:30, food 19:30, or the tile's `time`). Nothing booked. 422 when empty. | Trip owner | `{tiles (1-60)}` | `{placed, skipped, change_id, item_ids}`. `change_id` is the audit row to pass to the undo endpoint. |
| POST | `/api/v1/client-errors` | The phone app reports a crash or caught error. Logged and forwarded to Sentry when on; nothing stored. | Signed-in user | `{message (1-500), stack? (8000), app_version?}` | `{ok}` (202) |

## inventory

Provider search and saved listings. Travel OS does not book; opening a listing logs a click and returns the provider URL. Source: `routes/inventory.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/inventory/search` | Search provider listings. Flights: one failed search step does not end the search, past fares are dropped, other-date fares are sorted by closeness. | Signed-in user | query `q`, `category` (stay, activity, flight, ground, place, event; `accommodation` still accepted), `country`, `start`, `end`, `guests`, `rooms` (1 to 9, default 1), `origin`, `sort` (best, price, rating), `currency` (defaults to the caller's home currency, else USD), `latitude`, `longitude`, `radius` (a map area for stays: both coordinates or neither, out of range gives 422, radius in metres kept between 500 and 50,000, default 10,000). Flight origin and destination are turned into airport codes (origin in the home country, destination in `country`) | `InventoryOut`: `providers[]`, `listings[]` (ranked, normalised), `cards[]` (link-provider cards with a pre-filled URL and disclosure), `errors{}` (live provider id to reason), `searched[]` (live providers asked), `query` (the search as run; send back as `listing_query` when suggesting). Place, activity, restaurant and event listings with no provider image get a `photo` object (`url_small`, `url_large`, `author`, `license`, `license_url`, `source_url`, `width`, `height`) or null; missing photos are looked up in the background. Listing prices are converted to `currency`; the provider's amount is in `details.original_price`. Aviasales flights also carry `details`: `airline`, `airline_name`, `airline_lowcost`, `airline_logo`, `flight_number`, `origin`/`destination` with `_name`, `_city`, `_tz`, `depart_at`, `arrive_at` (departure plus flight time), `duration_out`, `return_stops`, `return_depart_at`, `return_arrive_at`, `duration_back`, `duration_total` (no baggage or connection airports: the fare data has none). When no cached fare is found for the dates, the search widens in four steps (trip months, any return date, city codes, any departure date); step 4 results carry `price_label` "Nearest date found, check live" and `details.other_dates: true` |
| GET | `/api/v1/saved-listings` | List your saved listings. | Signed-in user | none | `SavedListingOut[]`: `id, name, url, category, travel_space_id, notes, city` |
| POST | `/api/v1/saved-listings` | Save a listing. | Signed-in user | `SavedListingIn`: `name, url (8-500), category = "accommodation", travel_space_id?, notes? (max 500), city? (max 120, trimmed)` | `SavedListingOut` (201) |
| POST | `/api/v1/saved-listings/{listing_id}/open` | Log a click and get the provider URL. | Listing owner (or trip member if filed to a trip) | none | `{url, disclosure}` |
| DELETE | `/api/v1/saved-listings/{listing_id}` | Delete a saved listing. | Listing owner (or trip editor) | none | 204 |

## places

Google photos of a place, kept inside Google's free monthly allowance. Source: `routes/places.py`, `services/place_photos.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/stays/{hotel_id}` | Everything about one live-rates hotel for the stay detail screen: photos, description, check-in and check-out, facilities, guest highlights, room types with photos and their rates for the dates, recent reviews and booking links. Only free provider calls; prices in the traveller's currency. | Signed-in user | path `hotel_id` (the listing's `external_id`); query `start`, `end` (optional; without them there are no prices), `guests` (1-20), `rooms` (1-9), `currency` (defaults to the caller's home currency, else USD) | `{hotel_id, name, description, address, city, stars, rating, review_count, latitude, longitude, photos[], facilities[], check_in, check_out, important_info, highlights{pros, cons, categories[{name, rating}]}, rooms[{name, description, size, max_occupancy, beds, amenities[], photos[], offers[{name, board, refundable, cancel_by, amount, currency, max_occupancy, pay_at_hotel, perks[], converted_from{amount, currency} or null, book_url (that offer's checkout on the white-label site, or null)}]}], nights, cheapest, reviews{total, items[{score, name, country, type, date, headline, pros, cons}]}, book[{provider_id, provider, url}], unavailable[], checked_at}`; 503 when hotel rates are not set up, 404 for an unknown hotel, 502 when the provider fails |
| GET | `/api/v1/places/cities` | City suggestions for the stay form: cities whose name starts with the query (airport cities, the app's curated list and a few extras such as Macau), curated first, at most 8. Empty under two letters. | Signed-in user | query `q` (max 60) | `[{name, country}]` |
| GET | `/api/v1/places/photos` | Up to `GOOGLE_PHOTOS_PER_PLACE` Google photos of a place and its Google Maps links. Off by default: returns no photos (`limited`) unless `GOOGLE_PLACES_ENABLED` is true and the key is set. Stops calling Google once a monthly cap is reached. Free place photos come from `/inventory/search` and `/dashboard` instead. | Signed-in user | query `name` (1-200), `lat`, `lng` | `{name, place_id, google_maps_url, street_view_url, street_view_embed_url, photos[{url, authors}], photos_total, limited, attribution}`; 422 for a blank name |

## living

Long-stay module: monthly costs, shared costs, services, neighbourhoods, events, visa days. Source: `routes/living.py`; schemas in `living_schemas.py`. Trip-scoped routes check trip membership with the default rule (viewer to read, editor to write). `RecordOut` is a loose record with the common optional fields `id, name, title, category, amount, currency, spent_on, starts_on, ends_on, address, notes, place_label, source_url, label, country_code, rule, allowed_days, year, month, entered_on, exited_on, splits[]` plus the neighbourhood note fields.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/living/summary` | Month totals by currency. | Trip viewer | query `travel_space_id, year (2000-2100), month (1-12)` | `{year, month, currencies, note}` |
| GET | `/api/v1/living/expenses` | List the caller's own spending on a trip (personal expenses, plus their part of shared ones as `amount`). | Trip viewer | query `travel_space_id` | `RecordOut[]` |
| POST | `/api/v1/living/expenses` | Add an expense. | Trip editor | `MoneyIn`: `travel_space_id, name, category = other, amount (> 0), currency (3 letters), spent_on?, starts_on?, ends_on?, split_with[]` | `RecordOut` (201) |
| GET | `/api/v1/living/exchange` | Your own spending totals converted to your home currency. | Trip viewer | query `travel_space_id, scope = "trip" (trip or month), include_bookings = true` | JSON totals |
| DELETE | `/api/v1/living/expenses/{record_id}` | Delete an expense. | Trip editor | none | 204 |
| GET | `/api/v1/living/recurring` | List recurring costs. | Trip viewer | query `travel_space_id` | `RecordOut[]` |
| POST | `/api/v1/living/recurring` | Add a recurring cost. | Trip editor | `MoneyIn` | `RecordOut` (201) |
| DELETE | `/api/v1/living/recurring/{record_id}` | Delete a recurring cost. | Trip editor | none | 204 |
| PUT | `/api/v1/living/budget` | Set a month's budget. | Trip editor | `BudgetIn`: `travel_space_id, year, month, amount (> 0), currency` | `RecordOut` |
| GET | `/api/v1/living/services` | List local services. | Trip viewer | query `travel_space_id` | `RecordOut[]` |
| POST | `/api/v1/living/services` | Add a local service. | Trip editor | `ServiceIn`: `travel_space_id, name, category = other, address?, notes?` | `RecordOut` (201) |
| DELETE | `/api/v1/living/services/{record_id}` | Delete a local service. | Trip editor | none | 204 |
| GET | `/api/v1/living/neighbourhoods` | List neighbourhood notes. | Trip viewer | query `travel_space_id` | `RecordOut[]` |
| POST | `/api/v1/living/neighbourhoods` | Add a neighbourhood note. A `safety_note` needs a `safety_source`. | Trip editor | `NeighbourhoodIn`: `travel_space_id, name, accommodation_note?, transport_note?, distance_note?, amenities_note?, safety_note?, safety_source?` | `RecordOut` (201) |
| DELETE | `/api/v1/living/neighbourhoods/{record_id}` | Delete a neighbourhood note. | Trip editor | none | 204 |
| GET | `/api/v1/living/events` | List local events. | Trip viewer | query `travel_space_id` | `RecordOut[]` |
| POST | `/api/v1/living/events` | Add a local event. | Trip editor | `EventIn`: `travel_space_id, title, starts_on, place_label?, source_url?` | `RecordOut` (201) |
| DELETE | `/api/v1/living/events/{record_id}` | Delete a local event. | Trip editor | none | 204 |
| GET | `/api/v1/living/visa-logs` | Your visa logs with their stay spans. | Signed-in user (private to you) | none | list of logs with spans |
| POST | `/api/v1/living/visa-logs` | Create a visa log. | Signed-in user | `VisaLogIn`: `label, country_code?, rule, allowed_days? (1-3660)` | log object (201) |
| POST | `/api/v1/living/visa-logs/{log_id}/spans` | Add an entry/exit span to a log. | Log owner | `VisaSpanIn`: `entered_on, exited_on?` | span object (201) |
| DELETE | `/api/v1/living/visa-logs/{log_id}` | Delete a visa log. | Log owner | none | 204 |
| GET | `/api/v1/living/permit` | Residence permit for a trip. | Trip viewer | query `travel_space_id` | `{permit, schengen_applies, note}`; permit has `state`, `days_left`, `progress` |
| PUT | `/api/v1/living/permit` | Add or change the permit (upsert). 422 for bad dates. | Trip editor | `PermitIn`: `travel_space_id, label, country_code (2), issued_on?, valid_until, renewal_opens_on?` | permit object |
| DELETE | `/api/v1/living/permit` | Remove the permit. | Trip editor | query `travel_space_id` | 204 |

## memories

Photos and journal notes on a trip. Source: `routes/memories.py`; schemas in `memory_schemas.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/memories` | Photos and notes for a trip. | Trip viewer | query `travel_space_id` | JSON object with photos and notes |
| POST | `/api/v1/memories/photos` | Add a photo record. | Trip editor | `PhotoIn`: `travel_space_id, asset_key, filename, taken_on?, latitude?, longitude?, place_label?, caption?, album?` | `PhotoOut` (201): `id, asset_key, filename, taken_on, latitude, longitude, place_label, caption, album, has_file, content_type, file_size, uploaded_by, mine` |
| DELETE | `/api/v1/memories/photos/{photo_id}` | Delete a photo and its stored files. | Sharer or trip owner (403 otherwise) | none | 204 |
| GET | `/api/v1/memories/moments` | The trip's photos grouped into moments; `travel_space_id`, optional `person_id`. | Trip member |
| GET | `/api/v1/memories/film` | Trip film storyboard (teaser on free, full on Trip Pass, Keeper, Premium). | Trip member |
| GET | `/api/v1/memories/trip-storage` | The trip's Trip Pass pool and the caller's use, the largest video the caller may add (`max_video_bytes`) and, after a pass ends, when the download window closes (`download_until`). | Trip member |
| POST | `/api/v1/plan/revenuecat` | RevenueCat webhook: purchases, renewals and expiries set Keeper, Premium or a Trip Pass. Same secret. Also handles transfers and product changes, ignores late or out-of-order events (a Keeper event does not replace a running Premium unless it is a downgrade at renewal), and never shortens a Trip Pass. Answers 200 with `handled` or `ignored` for these. | `Authorization: Bearer` secret |
| POST | `/api/v1/plan/trip-pass` | A payment provider reports a Trip Pass (`travel_space_id`, `tier` weekend, week or month, optional `until`). Same secret as the plan webhook. | `Authorization: Bearer` secret |
| GET | `/api/v1/memories/storage` | The caller's shared-photo storage. | Signed-in user | none | `used_bytes, limit_bytes, remaining_bytes` |
| POST | `/api/v1/memories/photos/upload` | Share a photo: stores the original byte for byte and an optional preview. 409 duplicate, also accepts MP4 and MOV videos, capped by plan (413 with the limit in the message). 413 over quota or file cap, 415 not a photo or video. | Trip contributor and above | multipart `file`, `thumb?`, `travel_space_id`, `asset_key?`, `filename?`, `taken_on?`, `latitude?`, `longitude?`, `place_label?` | `PhotoOut` (201) |
| POST | `/api/v1/memories/photos/upload-url` | Presigned PUT links so the phone uploads straight to R2. Checks the plan's file limit (no 250 MB server ceiling on this path). 501 when R2 is not configured. | Trip contributor and above | JSON `travel_space_id`, `asset_key`, `size`, `content_type`, `with_thumb?` | `key`, `upload_url`, `thumb_key`, `thumb_upload_url` |
| POST | `/api/v1/memories/photos/complete` | Records a directly uploaded file after checking it exists, its type, size, quota and duplicates. 409 duplicate, 413 over limit or quota, 415 not media, 422 missing object or foreign key. | Trip contributor and above | JSON `travel_space_id`, `asset_key`, `key`, `thumb_key?`, `filename?`, `taken_on?`, `latitude?`, `longitude?`, `place_label?` | `PhotoOut` (201) |
| GET | `/api/v1/memories/photos/{id}/url` | Short-lived presigned download link for a photo or video (`download=true` sets attachment). 501 without R2. | Trip member | none | `url` |
| GET | `/api/v1/memories/photos/{photo_id}/file` | The preview or the identical original. | Trip member | query `size=thumb\|original`, `download=true` | image bytes (`Cache-Control: private`) |
| POST | `/api/v1/memories/notes` | Add a journal note. | Trip editor | `JournalIn`: `travel_space_id, on_date, body (1-4000)` | `JournalOut` (201): `id, on_date, body` |
| DELETE | `/api/v1/memories/notes/{note_id}` | Delete a journal note. | Trip editor (or creator if no trip) | none | 204 |

## map

Source: `routes/map.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/map/points` | Located points plus the ones without coordinates. With a trip: the itinerary's stays, activities, restaurants and transport in order (`order`, `category`, `starts_on`, `address`; flights and cancelled left out). Without: own bookings (no flights), saved places, photos. Geocoding stops starting lookups after 10 seconds and remembers misses for 1 hour (2026-12-22). | Signed-in user; trip viewer if filtered | query `travel_space_id?`, `mode?` (2026-12-22: `itinerary` with a trip returns only the itinerary) | `{points[], unlocated[]}`. Points gain `day` (1 for the trip's first day), unlocated items gain `day` and `lookup` (false when there is nothing to search). Address-only itinerary items are geocoded through Apple Maps when its settings are set (at most 8 per request) and the coordinates are saved. |

## wallet

Travel documents and emergency contacts, private to the user unless a document is filed to a trip. Source: `routes/wallet.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/wallet/documents` | List your documents. | Signed-in user | none | `DocumentOut[]`: `id, travel_space_id, kind, title, reference_masked, expires_on, notes, file_name, content_type, file_size, has_file` |
| POST | `/api/v1/wallet/documents/upload` | Upload a scan or PDF. | Signed-in user; trip editor if `travel_space_id` is set | multipart: `file`, `kind = "other"` (must be a known type, else 422), `title?, expires_on?, travel_space_id?` | `DocumentOut` (201) |
| GET | `/api/v1/wallet/documents/{document_id}/file` | Download the stored file. | Owner or grantee | none | file bytes |
| POST | `/api/v1/wallet/documents` | Add a document record without a file. | Signed-in user; trip editor if `travel_space_id` is set | `DocumentIn`: `travel_space_id?, kind, title, reference? (max 80), expires_on?, notes?` | `DocumentOut` (201) |
| DELETE | `/api/v1/wallet/documents/{document_id}` | Delete a document. | Document owner | none | 204 |
| GET | `/api/v1/wallet/documents/shared` | Documents shared with you (adds `shared_by`). | Signed-in user | none | `DocumentOut[]` |
| GET | `/api/v1/wallet/documents/{document_id}/reference` | Full number; writes an audit entry. | Owner or grantee | none | `{reference}` |
| GET | `/api/v1/wallet/documents/{document_id}/grants` | People it is shared with. | Owner | none | `GrantOut[]`: `user_id, display_name` |
| PUT | `/api/v1/wallet/documents/{document_id}/grants/{member_id}` | Share with someone on one of your trips (else 422). Optional body `{lasts: 7d\|30d\|revoke}`; renews an existing grant. | Owner | none | `GrantOut[]` (now with `expires_at`) |
| DELETE | `/api/v1/wallet/documents/{document_id}/grants/{member_id}` | Stop sharing. | Owner | none | 204 |
| GET | `/api/v1/wallet/companions` | People who share a trip with you. | Signed-in user | none | `GrantOut[]` |
| DELETE | `/api/v1/wallet/documents` | Delete all your documents, files and grants. | Signed-in user | none | 204 |
| GET | `/api/v1/wallet/retention` | Your expired-document retention. | Signed-in user | none | `{days}` (null = keep) |
| PUT | `/api/v1/wallet/retention` | Set retention to 30, 90, 180, 365 or null (else 422); purges now. | Signed-in user | `{days}` | `{days}` |
| GET | `/api/v1/wallet/contacts` | List emergency contacts. | Signed-in user | none | `ContactOut[]`: `id, name, phone, relationship` |
| POST | `/api/v1/wallet/contacts` | Add an emergency contact. | Signed-in user | `ContactIn`: `name, phone (3-40), relationship?` | `ContactOut` (201) |
| DELETE | `/api/v1/wallet/contacts/{contact_id}` | Delete a contact. | Contact owner | none | 204 |

## tools

Packing lists, trip budgets, currency conversion, simple settlement. Source: `routes/tools.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/packing` | List packing items for a trip. | Trip viewer | query `travel_space_id` | `PackingOut[]`: `id, travel_space_id, kind, label, packed` |
| GET | `/api/v1/packing/suggestions` | Items packed on other trips and not already on this list, case-insensitive, nearest trip length first (2026-12-22). | Trip viewer | query `travel_space_id`, `limit?` (1-30, default 12) | `PackingSuggestion[]`: `label, kind, trips, from_trip` |
| POST | `/api/v1/packing` | Add a packing item. | Trip editor | `{travel_space_id, label (1-200), kind = "packing"}` | `PackingOut` (201) |
| PATCH | `/api/v1/packing/{item_id}` | Tick or untick an item. | Trip editor | `{packed: bool}` | `PackingOut` |
| DELETE | `/api/v1/packing/{item_id}` | Delete an item. | Trip editor | none | 204 |
| GET | `/api/v1/trip-budgets` | Read the caller's own budget for the trip (budgets are per person). | Trip viewer | query `travel_space_id` | JSON object |
| PUT | `/api/v1/trip-budgets` | Set the caller's own budget for the trip. | Trip editor | `{travel_space_id, amount (> 0), currency (3 letters)}` | `{amount, currency}` |
| GET | `/api/v1/fx/convert` | Convert an amount using the latest stored rates. | Signed-in user | query `amount (> 0), from_currency, to_currency` | conversion quote |
| GET | `/api/v1/settlement` | Who owes whom from a trip's split expenses. | Trip viewer | query `travel_space_id` | settlement object plus `home_currency` |

## members

People on a trip and the activity log. Source: `routes/members.py`. Roles you can assign: editor, contributor, viewer (owner cannot be assigned).

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/travel-spaces/{space_id}/members` | List members, owner first. | Trip viewer | none | `MemberOut[]`: `user_id, display_name, username, email, role, is_you, arrives_on, leaves_on` |
| PUT | `/api/v1/travel-spaces/{space_id}/members/{member_id}/window` | Set the days this member is on the trip (joining late or leaving early). Null clears it. | The member themself, or the trip owner | `{arrives_on?, leaves_on?}` (422 if leaves_on is before arrives_on; 403 for anyone else) | `MemberOut` |
| PATCH | `/api/v1/travel-spaces/{space_id}/members/{member_id}` | Change a member's role. | Trip owner | `{role}` | `MemberOut` |
| DELETE | `/api/v1/travel-spaces/{space_id}/members/{member_id}` | Remove a member; their personal copies are kept and votes dropped. Also revokes their share links for the trip. | Trip owner | none | 204 |
| POST | `/api/v1/travel-spaces/{space_id}/leave` | Leave a trip. The owner cannot (400). `remove_my_photos=true` also deletes the leaver's shared photos and files. Also revokes the leaver's share links for the trip. | Trip member | query `remove_my_photos?` | 204 |
| GET | `/api/v1/travel-spaces/{space_id}/activity` | Who changed what, newest first. | Trip viewer | query `limit = 50` (clamped 1-200) | `ActivityOut[]`: `id, actor_id, actor_name, entity_type, action, summary, created_at, involved` |

## slots

Invites, and shared decisions (slots with options and votes). Source: `routes/slots.py`. Everyone who accepts an invite joins as viewer until the owner changes their role.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| POST | `/api/v1/travel-spaces/{space_id}/invites` | Create an invite link (personal and single-use, or open). Marks the trip as a group. | Trip owner | `{invitee_name? (max 80), open = false, days = 14 (1-60)}`; a personal link needs a name (422) | `InviteOut` (201): `id, token, role, invitee_name, single_use, used, expires_at, revoked` |
| GET | `/api/v1/travel-spaces/{space_id}/invites` | List live invites. | Trip owner | none | `InviteOut[]` |
| DELETE | `/api/v1/travel-spaces/{space_id}/invites/{invite_id}` | Withdraw an invite. | Trip owner | none | 204 |
| GET | `/api/v1/invites/{token}` | Preview an invite before accepting. 404 unknown, 410 expired, revoked or used by someone else. | Signed-in user holding the token | none | `InvitePreview`: `trip_title, invited_by, invitee_name, role, already_member` |
| POST | `/api/v1/invites/{token}/accept` | Join the trip as a viewer. Existing members get their current role back unchanged. | Signed-in user holding the token | none | `AcceptOut`: `travel_space_id, role` |
| POST | `/api/v1/travel-spaces/{space_id}/slots` | Create a decision slot. | Trip contributor or above | `SlotIn`: `title (1-160), kind (stay, transport, activity, restaurant, other), day?, end_day?, time? (HH:MM), deadline?` | `SlotOut` (201) |
| GET | `/api/v1/travel-spaces/{space_id}/slots` | List slots. | Trip viewer | none | `SlotOut[]`: `id, travel_space_id, title, kind, day, deadline, status (open, decided, booked, declined), label, options[], my_vote, voters, voted, tie, decided_option_id, booking_id, note, listing, source, suggested_by, created_by_id, itinerary_item_id, created_at, end_day, time, booking, expense` |
| POST | `/api/v1/slots/{slot_id}/options` | Suggest an option. | Trip contributor or above | `OptionIn`: `title, notes?, estimated_cost?, currency? (max 3), free_cancellation?, breakfast_included?, rating? (0-10), provider?, url? (http/https), provider_id?, external_id?, listing_query?, details?` | `SlotOut` (201); options carry `id, title, notes, estimated_cost, currency, provider, url, price_observed_at, suggested_by, votes, leading, chosen, provider_id, details, price_previous, price_checked_at, availability, live_price, price_label` |
| POST | `/api/v1/travel-spaces/{space_id}/suggest` | Suggest a Discover tile for a day of the trip. Every tile gets its own decision. | Trip contributor or above | `SuggestIn`: `OptionIn` plus `kind` (default stay), `slot_id?` (add to that decision; else a new one is made), `day?`, `note?` (max 500), `listing?` (the tile), `tab?`; `decision_title?` is ignored | `SlotOut` (201) |
| GET | `/api/v1/slots/{slot_id}` | One decision. | Trip viewer | none | `SlotOut` |
| POST | `/api/v1/slots/{slot_id}/accept` | Go: decided and placed on its itinerary day (not booked). 409 if booked or nothing to accept. | Trip editor or above | none | `SlotOut` |
| POST | `/api/v1/slots/{slot_id}/decline` | Not going: status `declined`, taken off the itinerary. 409 if booked. | Trip editor or above | none | `SlotOut` |
| DELETE | `/api/v1/slots/{slot_id}` | Remove a decision and its itinerary item. 403 unless owner or suggester; 409 if booked. | Trip owner or suggester | none | 204 |
| DELETE | `/api/v1/travel-spaces/{space_id}/slots` | Clear every decision on the trip, booked ones included; a booked decision's itinerary item, booking and expense are kept. Writes an audit row. | Trip owner | none | `{removed}` |
| GET | `/api/v1/slots/{slot_id}/compare?sort=best\|price\|cancellation` | Options ranked with a 0-100 score. | Trip viewer | none | `CompareOut`: `slot_id, sort, options[] (with score), explanation, disclosure` |
| POST | `/api/v1/slots/{slot_id}/vote` | Vote for an option. | Trip contributor or above | `{option_id}` | `SlotOut` |
| POST | `/api/v1/slots/{slot_id}/close` | Close voting, optionally naming the winner (needed to break a tie). | Trip owner | `{option_id?}` | `SlotOut` |
| POST | `/api/v1/slots/{slot_id}/reopen` | Reopen a closed slot. | Trip owner | none | `SlotOut` |
| GET | `/api/v1/slots/{slot_id}/bookable` | The trip's bookings that can be linked to this decision (not cancelled, not linked to another decision), likely matches by kind first. | Trip editor or above | none | list of `{id, category, provider, confirmation_reference, starts_at, ends_at, location_label, price_amount, price_currency, likely}` |
| POST | `/api/v1/slots/{slot_id}/book` | Link the decided slot to a booking. | Trip editor or above | `{booking_id}` | `SlotOut` |
| POST | `/api/v1/slot-options/{option_id}/refresh-price` | Re-check a live option's price now (a check in the last 120 s is reused). 409 for a hand-added option or a booked decision, 503 provider off, 502 provider unreachable. | Trip viewer or above | none | `SlotOut` |

## ledger

Shared trip ledger: who paid, splits, and payments between people. Every route returns the refreshed ledger view for the trip. Each expense in the view carries `can_edit` (you added it, or you own the trip), `booking_id` and `refund_pending`. Its split shares are shown to the people in them and to whoever added it. Source: `routes/ledger.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/travel-spaces/{space_id}/ledger` | Ledger with balances and suggested settlements, plus `group_total` (every shared expense per currency, personal expenses excluded). | Trip viewer | none | ledger object |
| GET | `/api/v1/travel-spaces/{space_id}/ledger/bookings/{booking_id}` | Whether a booking is already split, whether you may split it, and who it can be split between (its travellers; just its owner if nobody else was added). `can_split` is false until at least two people are on the booking. A split linked to a booking is rejected (422) for anyone outside those people, or while only the owner is on it. | Trip viewer | none | `{split, can_split, member_ids}` |
| POST | `/api/v1/travel-spaces/{space_id}/ledger/expenses` | Add a shared expense. With `booking_id`: 403 unless you added the booking, 409 if it is already split. | Trip editor | `LedgerExpenseIn`: `name, category = other, amount (> 0), currency, spent_on, paid_by_user_id?, split_member_ids?, split_mode = "equal" (equal, percent, exact, shares), split_values?, booking_id?` | ledger object (201) |
| PATCH | `/api/v1/travel-spaces/{space_id}/ledger/expenses/{expense_id}` | Change an expense: details, payer and split are replaced. The amount stays in the currency entered. A former member already on the expense stays valid. | Trip editor; only the person who added it, or the trip owner (otherwise 403) | `LedgerExpenseIn` (as for create) | ledger object |
| DELETE | `/api/v1/travel-spaces/{space_id}/ledger/expenses/{expense_id}` | Delete a shared expense. | Trip member; only the person who added it, or the trip owner (otherwise 403) | none | ledger object |
| POST | `/api/v1/travel-spaces/{space_id}/ledger/payments` | Record a payment between two members. You must be the payer or receiver (403), and the two must differ and both be on the trip (422). | Trip member | `PaymentIn`: `from_user_id, to_user_id, amount (> 0), currency, paid_on?` | ledger object (201) |
| DELETE | `/api/v1/travel-spaces/{space_id}/ledger/payments/{payment_id}` | Delete a payment. | Trip member who is the payer, receiver or recorder, or the trip owner (otherwise 403) | none | ledger object |

## reviews

Email-driven changes to existing bookings (for example a cancellation) waiting for a decision. Source: `routes/reviews.py`. A review is visible if it is yours or belongs to a trip you are on; deciding on it has a further check.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/reviews` | List open reviews. | Signed-in user | query `travel_space_id?` | list of review objects |
| POST | `/api/v1/reviews/{review_id}/apply` | Apply the proposed change to the booking (for example cancel it). 422 if no booking is matched yet. | Review visible to you and allowed to decide | `{expense?: "remove" or "refund_pending"}` (what to do with expenses already logged) | result object |
| POST | `/api/v1/reviews/{review_id}/keep` | Keep the booking as it is and close the review. | Same as apply | none | result object |
| POST | `/api/v1/reviews/{review_id}/match` | Choose which booking the email is about. | Same as apply | `{booking_id}` | result object |

## forwarding

Your private forwarding address and the senders allowed to use it. Source: `routes/forwarding.py`. The inbound webhook itself is `POST /api/v1/emails/inbound` under inbox.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/users/me/forwarding` | Read your forwarding address and senders. | Signed-in user | none | `ForwardingOut`: `address, available, senders[]` (`id, email, status, source, held`) |
| POST | `/api/v1/users/me/forwarding/rotate` | Replace your forwarding address. | Signed-in user | none | `ForwardingOut` |
| POST | `/api/v1/users/me/forwarding/senders/{sender_id}/confirm` | Approve a sender and import the mail held from them. | Signed-in user (own sender) | none | `IngestOut[]` |
| POST | `/api/v1/users/me/forwarding/senders/{sender_id}/reject` | Reject a sender. | Signed-in user (own sender) | none | `ForwardingOut` |
| DELETE | `/api/v1/users/me/forwarding/senders/{sender_id}` | Remove a sender. | Signed-in user (own sender) | none | 204 |

## jobs

Source: `routes/jobs.py`.

| Method | Path | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| POST | `/api/v1/jobs/daily-sync` | Start the nightly Gmail sync for whoever is due now. A GitHub Actions workflow calls it every 15 minutes. The work runs in the background after the response. | GitHub OIDC token (audience `travel-os-daily-sync`, issued for the configured repository, `main` branch, `schedule` or `workflow_dispatch` events). 404 if no repository is configured, 401 without a bearer token or with an invalid one, 403 for the wrong repository, branch or event. | none | `{status: "started"}` (202) |

---

## share-cards

Trip, map, new-country, badge and Travel Wrapped card data and country outlines for the share-card builder. Source: `routes/share_cards.py`, built by `services/share_cards.py`. See [Share cards](features/share-cards.md). Read only: nothing is stored.

| Method | Path | Purpose | Who may call | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/v1/share-cards/trip/{space_id}` | The trip card: an allowlist of fields only. Title (up to 120 characters), `startDate`, `endDate`, `days`, `nights`, `countries`, `cities`, `flights` (not cancelled), `distanceKm` (route through the stops), `stops` (`city`, `countryCode`, `countryName`, `lat`, `lon` as public city centres rounded to 2 decimals, `nights`), `status`. No hotels, addresses, flight numbers, booking references, seats or times. | Any trip member (checked with `require_space`). A non-member and an unknown trip both get 404. | none | JSON trip card |
| GET | `/api/v1/share-cards/map/{space_id}` | The map card: an allowlist of fields only. `tripId`, title, `startDate`, `endDate`, `days`, `distanceKm`, `cities` (`name`, `countryCode`, `lat`, `lon` as public city centres rounded to 2 decimals, used only for drawing), `countries` (`code`, `name`) and `status`. No hotels, addresses, flights, booking references, seats or times. | Any trip member (`require_space`). A non-member and an unknown trip both get 404. | none | JSON map card |
| GET | `/api/v1/share-cards/new-country/{code}` | The New Country card for a country the person has been to: an allowlist of fields only. `countryCode`, `countryName`, `ordinal` (this is their Nth country), `month`, `year`, `firstCity` (first city of the first trip there), `rarityPct` (whole percent of active travellers who have been there, rounded down, at least 1; null when fewer than 1,000 active travellers), `visitedCodes` (all countries visited, for the Tally card) and `status`. Only trips with both dates and a start date on or before today count; drafts and future trips never unlock a country, and the home country is excluded. No hotels, addresses, flights, booking references or seats. | Signed-in user | path `code` (two letters, any case) | JSON new-country card. 404 when the code is malformed, is the home country, or the person has not visited it. |
| GET | `/api/v1/share-cards/trip/{space_id}/new-countries` | Country codes the person first visited on this trip (empty for drafts, future trips and the home country). Decides whether the share screen offers **New country**. | Any trip member (`require_space`). A non-member and an unknown trip both get 404. | none | JSON `{countryCodes: [...]}` |
| GET | `/api/v1/share-cards/milestone/{kind}` | The Badge card for one milestone: an allowlist of fields only. `kind` (`countries`, `continents` or `daysAbroad`), `tier` (`bronze`, `silver` or `gold`, the highest earned), `value`, `nextTarget` (null after gold), `earnedMonth`, `earnedPlace` (a country name, a continent name or a city; never a hotel, address or coordinate) and `tiersEarned`. Tier targets: countries 10 / 25 / 50, days abroad 100 / 250 / 500, continents 2 / 4 / 6. Continents include the home continent. Days abroad counts each calendar day of a dated, started trip once, up to today, skipping home-country days; drafts and future trips never count. | Signed-in user | path `kind` | JSON badge card. 404 when the kind is unknown or no tier is earned yet. |
| GET | `/api/v1/share-cards/trip/{space_id}/milestones` | The badge kinds whose highest earned tier was crossed on this trip (empty for drafts and future trips). Decides whether the share screen offers **Badge**. | Any trip member (`require_space`). A non-member and an unknown trip both get 404. | none | JSON `{kinds: [...]}` |
| GET | `/api/v1/share-cards/wrapped/{year}` | The Travel Wrapped card for one calendar year: an allowlist of fields only. `year`, `countries`, `cities`, `daysAway`, `trips`, `topDestinations` (up to 5: `countryCode`, `countryName`, `days`), `daysPerMonth` (12 numbers), `personality` (`name`, `line`, `traits`: three of `label`, `value`, `position` 0 to 1) and `photos` (`totals`, `topDestination`, `busiestMonth`, `personality`: ids of the person's own Memories photos from that year's trips, or null). Only dated, started trips count; drafts and undated trips never do. Days are split by date across New Year, and home-country days are left out. | Signed-in user | path `year` (integer) | JSON Wrapped card. 404 for the current year before 1 November, a future year, a year before 2000 or a year with no counted trip. |
| GET | `/api/v1/share-cards/overview` | What Profile › Share lists: `countries` (each `code`, `name`, first-visit order, home country left out) and `badges` (each `kind`, highest `tier` or null, `value`, `firstTarget`). Only counts and names; nothing about a trip. | Signed-in user | none | JSON `{countries[], badges[]}` |
| POST | `/api/v1/share-cards/events` | Share card analytics batch. Takes 1 to 20 events of the form `{event, props}`. Only the seven client events are accepted; each property must be one of its fixed values, anything else is dropped, and unknown events are rejected. Logged as one `share_event` line each; nothing is stored in a table. Rate limited per person per minute (`RATE_LIMIT_SHARE_EVENTS_PER_MINUTE`, default 30 batches). | Signed-in user | `{events: [{event, props}]}` (1 to 20) | 202 `{accepted, rejected}`; 429 `rate_limited` when over the limit. Never records titles, places, dates or URLs. |
| GET | `/api/v1/geo/countries` | Simplified country outlines (Natural Earth 1:50m) as a GeoJSON FeatureCollection, one feature per code (`id`, `code`, `name`). Codes without an outline are left out. Cached with long immutable headers. | Signed-in user | query `codes`: comma-separated ISO country codes, at most 60 (422 on an unknown code, an empty list or more than 60) | GeoJSON |

**Draft trips (2026-12-21):** a trip without start and end dates is still returned, with `status: "draft"`, `days` 0, `nights` 0 and `distanceKm` 0. A trip with dates returns `status: "verified"`.

## share-links

Public share links for a card: make one, list your own, stop one, and the public data, image and page that a link opens. Source: `routes/share_links.py`, built by `services/share_links.py`, `services/share_page.py`. See [Share cards](features/share-cards.md#public-share-links).

| Method | Path | Purpose | Who may call | Request | Response |
|---|---|---|---|---|---|
| POST | `/api/v1/share-links` | Make a public link for a card, or reuse the link for the same person and card design and replace its image. | Signed-in user | multipart: `meta` (JSON text, up to 4,000 characters: object, ref id, template, format, background, title, summary, and similar card fields) and `image` (JPEG or PNG, up to 4 MB) | `{shareId, url, reused}` |
| GET | `/api/v1/share-links` | List the person's own links. | Signed-in user | none | `{links: [...]}`, each with `shareId`, `url`, `object`, `title`, `createdAt`, `updatedAt`, `thumbnailUrl`, `thumbnailPath` |
| DELETE | `/api/v1/share-links/{shareId}` | Stop sharing a link. Its images are deleted. Repeating it is harmless. | Owner only | none | 204. 404 for another person's or an unknown link |
| GET | `/api/v1/public/share-links/{shareId}` | Public card data for a link: first name only, card title and summary, image and OG image URLs, view count. | Anyone (no sign-in) | none | JSON allowlist (`shareId`, `firstName`, `object`, `heading`, `title`, `summary`, `altText`, `draft`, `imageUrl`, `ogImageUrl`, `url`, `createdAt`). Counts a view. `Cache-Control: public, max-age=60`, `X-Robots-Tag: noindex`. 410 `revoked`, 404 unknown |
| GET | `/api/v1/public/share-links/{shareId}/image` | The card image. | Anyone | none | JPEG or PNG. `Cache-Control: public, max-age=300`. 410 or 404 as above |
| GET | `/api/v1/public/share-links/{shareId}/og.png` | The 1200 × 630 OG image for link previews. | Anyone | none | PNG, same cache headers. 410 or 404 as above |

The public page is served at the site root, not under `/api/v1`, and is not in the OpenAPI schema:

| Method | Path | Purpose | Response |
|---|---|---|---|
| GET | `/c/{shareId}` | The public share page: the card, the first name, OG tags, a "Make yours" button. Server-rendered HTML with no script, `noindex`, `Referrer-Policy: no-referrer` and a strict Content Security Policy. | HTML. 410 gone page, 404 missing page |
| GET | `/c/{shareId}/image` | The card image. | Same as the API image |
| GET | `/c/{shareId}/og.png` | The OG image. | Same as the API OG image |

Links are revoked (and their images deleted) when the trip is archived or deleted, when it is merged away, when the person is removed from or leaves the trip, and when the account is deleted. Links are included in the data export. Limits: `429` with `code: "rate_limited"` for 30 new links per person per hour (`RATE_LIMIT_SHARE_LINKS_PER_HOUR`), and 120 public requests per IP per minute (`RATE_LIMIT_PUBLIC_SHARE_PER_MINUTE`). Behind the website Worker the IP is Cloudflare's address. Image errors on POST: `413` `image_too_large`, `415` `unsupported_image`, `422` when the image cannot be read or is cut off, `404` when the card's trip or item is not found for the person.

## Website Worker: waitlist

Not part of the FastAPI API: it is served by the site Worker on vyago.app (`workers/site/src/waitlist.js`), is not under `/api/v1` and is not in the endpoint count or OpenAPI schema. Uncommitted and not live yet; it answers 503 until the Vyago Listmonk is set up. See [Waitlist](features/waitlist.md).

| Method | Path | Purpose | Who may call | Request | Response |
|---|---|---|---|---|---|
| POST | `/api/waitlist` | Add an email to the Vyago waitlist in Vyago's own Listmonk. | The site's own pages (`Origin` must match) | JSON `{email, website}`; `website` is a hidden bot trap and stays empty | `{ok: true}`, or `{ok: false, error}` |

Errors: 400 `email`, 403 `origin`, 405 `method`, 409 `manual` (cannot be added automatically), 413 `size`, 415 `type`, 429 `busy` (more than 5 a minute per address), 502 `unavailable` (Listmonk failed), 503 `unavailable` (not set up).

## Rate limits and AI ceiling
Every route except `/health` and the payment webhooks is rate limited per client address and per token, and routes that call paid services (AI, planner, search, previews, place lookups) have a tighter limit. Signed-in photo and file routes (`/memories/photos`, `/wallet/documents/{id}/file`, `/places/photos`) are instead limited per token on their own, larger window (`RATE_LIMIT_MEDIA_PER_MINUTE`, default 600), so a photo grid does not use up the general limits. The `/auth/email/` routes count as costly routes. Over a limit the API answers `429` with a `Retry-After: 60` header and `{"detail": ..., "code": "rate_limited"}`. When total AI spend reaches the global daily or monthly ceiling, AI routes answer `429` with `code: "ai_ceiling"`. Clients should treat both as "try later" and keep showing saved data. Settings: configuration-and-operations.md.

### Plan limit codes
Limit errors from the plan limits (see [Premium and costs](features/premium-and-costs.md)) carry a `code` in the JSON body alongside `detail`:

| Status | `code` | Returned when |
|---|---|---|
| 402 | `trip_limit` | Creating a sixth active trip on the free plan (`POST /travel-spaces`). |
| 429 | `ai_daily` | The person's daily AI requests are used up. |
| 429 | `ai_monthly` | The monthly AI requests or the person's monthly AI budget are used up. |
| 429 | `ai_ceiling` | Service-wide pause: total AI spend reached the global cap. Not an upgrade prompt. |
| 429 | `draft_limit` | Free plan's model-written itinerary drafts for the month are used up (`POST /travel-spaces/{id}/planner/draft`). |
| 413 | `storage_full` | Shared photo storage is full for the person and the trip's Trip Pass pool (no pass or pool full). Photo upload and the direct upload `complete` step. |
| 413 | `video_too_large` | A video is over the uploader's plan limit (`upload-url` and `complete`, and the multipart upload). The detail gives the limit in MB. |
| 402 | `film_locked` | A person's own cut of the trip film (`person_id`) needs a Trip Pass, Memory Keeper or Premium. |

`GET /plan` also returns the fields the plan screens read: `video_limits` (largest single video in bytes for `free`, `keeper`, `premium`, and `trip_pass`), `trip_passes` (active Trip Passes on the person's trips, each with `travel_space_id`, `title`, `tier`, `storage_bytes`, `expires_at` and `people`, soonest to end first), and `use.ai` (today and this month's AI requests, `drafts_used`, `drafts_limit`, and `enabled`, from the gateway usage summary).

*Last reviewed: 2026-12-23, b04542c with the waitlist change uncommitted · website Worker `POST /api/waitlist` (not a FastAPI endpoint; count unchanged). Previously 2026-12-22, 5b54c2f · store events, share link revocation and caching, `has_cities`, geocoding limits, flight search. Previously 2026-12-22, 94a571a · Aviasales flight search widens in four steps with the "Nearest date found" label and `details.other_dates`; 4 second Aviasales timeout. Previously 2026-12-22, 18b3dab · `/ai/chat` gains `follow_ups`, `tab` and `listing` on cards; `/map/points` gains `mode`, `day`, `lookup` and server geocoding; `GET /packing/suggestions` added (count 164). `GET /share-cards/wrapped/{year}` now opens 1 November, matching the app. Previously 2026-12-21, bf3f2ab (Step H) · share-cards: `overview` (Profile › Share hub) and `events` (analytics batch, 202), count 163. Previously 33023bf (share links) · share-links: six endpoints (make, list, stop, public data, image, OG image) and the public `/c/` page routes; endpoint count 161. Previously 093eed1 · share-cards: Travel Wrapped card (one new endpoint), endpoint count 155. Previously 2f5810c · share-cards: milestone badge card and trip milestones (two new endpoints), endpoint count 154. Previously db5a977 · new-country card and trip new-countries, count 152. Previously 2889c6b · share-cards: map card and country outlines (two new endpoints), endpoint count 150. Previously d1cc6d9: trip card, count 148. Previously 2026-12-21 (8352888) · rate limits: photo and file routes have their own per-token window. Previously 2026-12-21 (d67e6c1) · plan limit codes, `GET /plan` fields `video_limits` and `trip_passes`. Previously 2026-12-21 · 0bfd87b: `/ai/usage` draft fields, `planner/draft` 429 `draft_limit`, `photo` on `/inventory/search` listings and `/dashboard`, `/places/photos` off by default. Earlier: be164ad (chat history endpoints, `itinerary_exists`; email sign-in codes, global AI ceiling, rate limits).*

## Booking return loop

Source: `routes/return_loop.py`. See [Booking return loop](features/booking-return-loop.md).

| Method | Path | Purpose | Who may call | Request | Response |
|---|---|---|---|---|---|
| POST | `/api/v1/slots/{slot_id}/options/{option_id}/open` | Record that the link was followed; returns it. | Trip member | none | `{url, provider}` |
| POST | `/api/v1/slots/{slot_id}/options/{option_id}/not-booked` | Stop asking "Did you book?" for this option. | Trip member | none | `{ok}` |
| GET | `/api/v1/return-loop` | Confirmations that match a decision option, and links followed without a confirmation. | Signed-in user | none | `{matches[], prompts[]}` |
| POST | `/api/v1/slots/{slot_id}/confirm-booking` | Link the booking, mark the decision Booked, add the expense. | Editor or owner | `{booking_id, option_id?}` | `SlotOut` |

**Decision cities (2026-12-08):** slot create, patch and out carry `city` and `to_city`. For stay, activity and restaurant `city` must match a trip city (422 otherwise); for a flight both are free text. A stay overlapping a confirmed accommodation booking returns 409. Errors may carry a `code` next to `detail`.


- `GET /onboarding/preview` also accepts `start` (YYYY-MM-DD): the plan, stays and flights are built for that date and `dates.source` is `chosen`.
