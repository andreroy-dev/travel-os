# Discover and Providers
> Save links to places and stays you find, and jump to Booking.com, Airbnb or Google Hotels with your dates filled in.

## What it does (for users)
- The **Discover** tab is a personal shelf of saved links (stays, activities, food, coworking, gyms). Nights in your trips with no stay booked are no longer listed on the page: a small bed button at the top right shows how many nights are open, and tapping it opens **Nights to book** (each trip, its nights and dates, and "Open trip"). The button is hidden when every night has a stay.
- **Search without typing (2026-12-07).** With nothing typed, Discover searches your next trip's destination ("For your trip to Lisbon"), using its first open nights or else the trip's dates. **All** now searches stays, things to do and, once your nearest airport is set, flights, and each result is labelled Stay, Flight, Thing to do or Place. **Food**, **Coworking** and **Gyms** search Google Maps for restaurants, coworking spaces or gyms in the place.
- **Trip and city switcher (2026-12-07).** Directly under the Discover title, the trip name with a down arrow picks which trip Discover searches: your upcoming trips (with start dates), or **Anywhere** to search only what you type. It starts on your next trip. When the chosen trip has more than one city (from its planned and booked cities), the city choice appears beside it, in grey with its own down arrow: **All cities** (up to four) or one city, each with its own nights. Results are grouped under each city with its dates. Every city gets stays and things to do; flights and trains are searched for the first city only. Typing a place replaces the cities but keeps the trip's dates. "Send to which trip?" lists the chosen trip first.
- Save a link with a name and a web address. Filter by type and search by name. "Open on provider" takes you to the provider's own site.
- From a trip's open nights, "Find a place to book" builds search links for those exact dates at Booking.com, Airbnb and Google Hotels. Travel OS does not make the booking, shows no prices or availability, and says so. Once you book, forward or import the confirmation and it fills the gap.
- **Live prices (2026-12-05).** Once their keys are set, Discover shows live results from four providers: LiteAPI hotel rates for stays, Aviasales fares for flights (cached fares, labelled "Recent price, check live"), Viator tours for activities and Google Places for places. Each result names its provider and says when the price was seen. Results only come from providers that serve the destination's country, and prices are asked for in your home currency. If a provider fails or times out, the screen says which one and shows the rest.
- Typing a city under the Stays, Flights, Activities (or All, which searches stays) pills shows provider cards. **Launch set (2026-12-06):** stays from Booking.com, Airbnb, Agoda, Expedia, Hotels.com, Hostelworld, Trip.com and Google Hotels; flights from Skyscanner, KAYAK, Expedia, Trip.com and Google Flights; activities from Viator, GetYourGuide, Klook and Tripadvisor. Each card opens the provider with the city, dates and number of guests (and rooms, where the site takes them) already filled in. Stay links need dates, taken from your first open night; flight links need your nearest airport, and KAYAK and Expedia flights also need a date. Hostelworld opens a web search for its city page, because Hostelworld has no search address that takes a city name; guests and dates are picked there. Each card says it opens the provider's site and that Travel OS does not make the booking or see prices. For activities, Viator also returns live tours with a from-price, rating and review count once its API key is set (see Settings); until then only the cards appear.

## How it works
- **Saved links.** `url` must be http or https with a host, else 422 "A listing link must be an http or https address." Name 1 to 200 characters, URL 8 to 500, notes up to 500, category free text up to 64 (default `accommodation`; the app sends `all` as `accommodation`). Listing is the caller's own, newest first.
- **Opening a link** (`POST /saved-listings/{id}/open`) records a click row and returns the URL plus a disclosure. The app then opens it with the phone's link handler.
- **Permissions.** A saved link with no trip is private to its creator. If `travel_space_id` is set the caller must be able to use that trip, and later open and delete follow trip membership. The app never sets a trip.
- **Provider framework** (`services/providers.py`, added 2026-12-04, PRD v4 A3). A `ProviderRecord` (id, name, category stay/activity/flight/ground/place/event, kind link or live, regions, `needs_key` setting, cache TTL, attribution, `bookable_in_app` false, `booking_mode` handoff) describes each provider. Two adapter kinds share one `ProviderRegistry`: a live adapter returns `NormalizedListing`s (price, basis, rating, review count, images, refundable, expiry and more); a link adapter returns a card with a pre-filled URL and the disclosure. A provider is skipped when its `needs_key` setting is empty or its regions exclude the query country. Live results are cached in memory per provider and query for the record's TTL (not yet a database table), de-duplicated by name and place, and ranked in code (`rank`: price, rating damped by review count, the user's stay priority; sort best, price or rating). One provider raising an error is recorded and the others still answer.
- **Inventory search.** `GET /inventory/search` returns `providers`, ranked `listings`, `cards`, `errors` (live provider id to reason, for failures and timeouts: `HTTP <status>` when the provider answered with an error, `Timeout`, or the error type; the server log also records the status and the first 300 characters of the reply, with long token-like strings hidden), `searched` (live providers asked) and `query` (the search as run, to send back when a listing is suggested to a trip so its price can be re-checked). `currency` defaults to the caller's home currency, else USD. Each provider has `PROVIDER_TIMEOUT_SECONDS`. `listings` is empty unless a live adapter is enabled; nothing is invented. Unknown category or sort gives 422.
- **Live adapters:** `services/liteapi.py` (stays; hotel rates, booking hands off to LiteAPI's hosted page or `LITEAPI_BOOKING_DOMAIN`), `services/aviasales.py` (flights; Travelpayouts Data API cached fares, `price_label` "Recent price, check live"), `services/viator.py` (activities) and `services/google_places.py` (places, Places API New; no price). Each is off while its key is empty. Request and response field names follow the providers' public docs and have not yet been run against real keys.
- **Link adapters** (`services/provider_links.py`): stays (Booking.com, Airbnb, Google Hotels, Agoda, Expedia, Hotels.com, Trip.com, Hostelworld, plus MakeMyTrip and Cleartrip only when the home country is India), flights (Google Flights, Skyscanner, KAYAK, Expedia, Trip.com), ground transport (Omio, 12Go; need a from and a to city) and activities (Viator, GetYourGuide, Klook, Tripadvisor). Expedia and Hotels.com share one `Hotel-Search` format (destination, dates, adults, rooms); Trip.com stays carry adults, rooms and dates; GetYourGuide carries `date_from` and `date_to`; KAYAK uses `/flights/{from}-{to}/{depart}[/{return}]/{n}adults`; Expedia and Trip.com flights are round trip when there is an end date, else one way. Link cards carry no prices, photos or availability: only the live adapters do (LiteAPI stays, Viator activities, Aviasales fares and Google Places), and Agoda would join them only once its affiliate API access is approved. A card is only returned when the query has what the link needs. When `TRAVELPAYOUTS_MARKER` and a partner's `TP_PROGRAM_*` id are set, the link is wrapped as a Travelpayouts affiliate link; otherwise it stays a plain search URL. MakeMyTrip and Cleartrip are plain (INRDeals or Cuelinks not built yet).
- **Discover** has a Trains & buses pill with a Travelling from field. It sends the home country only for trains and buses (regional providers); stays, flights and activities no longer send it, because LiteAPI then searched the city inside the home country and found nothing.
- **Provider fixes (2026-12-07).** LiteAPI first turns the city into a LiteAPI place id (`GET /data/places?textQuery=`, cached in memory, about $0.01 a lookup) and searches rates by `placeId`; only when that finds nothing does it fall back to city name plus country, and with no country it returns nothing. `guestNationality` is the user's passport nationality, else home country, else US. Activities also ask Google Places (`RELATED` in `providers.py`), with the text "things to do in {city}"; other place searches send "{term} in {city}". Aviasales asks for the departure and return month, since cached fares rarely exist for an exact day.
- **Stay search links** (`services/provider_links.py`, route `GET /travel-spaces/{space_id}/stay-search`). Needs `start` and `end` dates with end after start (else 422 "The check-out date must be after check-in."), and a city: the `city` query value, else the trip's destination name, else 422 "Add the city you want to stay in." Returns three links (Booking.com, Airbnb, Google Hotels) built with one guest and one room, and a disclosure. If an affiliate ID is configured it is added to the Booking.com link only.
- **Open nights** on the Discover tab use trip coverage (see [Itinerary and stay gaps](itinerary-and-stay-gaps.md)): the app asks for coverage of each dated, non-archived trip and lists the gaps.
- **Known-provider email parsing** (`services/provider_parse.py`) is a separate part: it reads Booking.com, Agoda and SmartBuy/Cleartrip-style confirmation emails after extraction, to fill stay dates, times, price and PIN. It runs inside the booking import, see [Pending bookings](pending-bookings.md) and [Bookings](bookings.md).
- `services/catalog.py` has `find_or_create_destination`, which finds or creates a destination (name, country, kind) used when trips and bookings are created.

- **Suggest to a trip** (2026-12-04): each provider card and live listing has a button that asks which trip, then calls `POST /travel-spaces/{id}/suggest`; the result is a decision option, see [Decisions and voting](decisions-and-voting.md). Nothing is booked. A live listing also sends `provider_id`, `external_id`, `listing_query` and `details`, so the [price watch](decisions-and-voting.md) can keep its price current.

Known gaps:
- The LiteAPI, Travelpayouts and Google Places keys are set on staging (2026-12-07) but the adapters have not yet been checked against real responses; failures now show in the Render log as `provider <id> failed: HTTP <status> …`. Google Places asks for rating, price level and editorial summary, which Google bills at its higher Text Search tiers; cap the daily quota in Google Cloud to limit cost. No ground-transport prices (Omio and 12Go are links). The cache is in memory and resets on restart.
- Saved links cannot be edited; only added, opened and deleted via the API (the app has no delete button).
- The app never shows the notes field and the trip field of a saved link.
- Links were opened by hand on 2026-12-06: Expedia hotels, KAYAK, Trip.com flights and Klook opened with the search filled in. Hotels.com may redirect to a country site that drops the dates; GetYourGuide may ignore the city in some regions; Tripadvisor blocks automated checks, so its link is untested.
- Airbnb, Google, Expedia, Hotels.com, KAYAK and Tripadvisor links are never affiliate-tagged, and nor is the Hostelworld web-search link; the Travelpayouts partners are tagged only once their programme ids are set.
- Currency symbol parsing in provider emails handles euro, pound, dollar and rupee only.

## Screens and components
- `apps/mobile/app/(tabs)/discover.tsx`: Discover tab (search, trip and city switcher under the title, live results and provider cards grouped by city, filter pills, the open-nights button and "Nights to book" sheet, saved links, "Save a link" sheet).
- `apps/mobile/components/Dropdown.tsx`: the shared select used for the trip and city (here in its `link` style: plain text with a down arrow that opens a menu anchored under it).
- `apps/mobile/lib/tripTargets.ts`: turns a trip's cities (`GET /travel-spaces/{id}/days` stops) into search targets with each city's bookable nights; falls back to the destination and its first open nights.
- `apps/mobile/components/StaySearchSheet.tsx`: "Find a place to book" sheet opened from a trip's gap (`app/spaces/[id].tsx`).

## API
All paths are under `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/inventory/search?q=&category=&country=&start=&end=&guests=&origin=&sort=&currency=` | Ranked listings and link cards | Signed-in user |
| GET | `/saved-listings` | List the caller's saved links | Signed-in user |
| POST | `/saved-listings` | Save a link | Signed-in user (trip editor if a trip is given) |
| POST | `/saved-listings/{listing_id}/open` | Record a click and return the URL | Owner (or trip member) |
| DELETE | `/saved-listings/{listing_id}` | Delete a saved link | Owner (or trip editor) |
| GET | `/travel-spaces/{space_id}/stay-search?start=&end=&city=` | Provider search links for a gap | Trip members |

## Data
- `saved_listings` (`SavedListing`): user_id, travel_space_id (set null on trip delete), name, category, url, notes, created_at.
- `listing_clicks` (`ListingClick`): user_id, saved_listing_id (cascade), created_at.
- `destinations` (`Destination`): kind, name, country_code, parent, coordinates; unique on name, country and kind.
Migrations: `c767c642008b_initial_schema.py`, `f2fb84cb8af7_long_stay_money_memories_wallet_tools.py`.

## Settings
`BOOKING_AFFILIATE_ID` (optional; added as the `aid` parameter on Booking.com links); `LITEAPI_API_KEY`, `LITEAPI_BOOKING_DOMAIN`; `TRAVELPAYOUTS_TOKEN`, `TRAVELPAYOUTS_MARKER`, `TRAVELPAYOUTS_TRS`, `TP_PROGRAM_BOOKING`, `TP_PROGRAM_AGODA`, `TP_PROGRAM_TRIP_COM`, `TP_PROGRAM_HOSTELWORLD`, `TP_PROGRAM_OMIO`, `TP_PROGRAM_12GO`, `TP_PROGRAM_GETYOURGUIDE`, `TP_PROGRAM_KLOOK`; `VIATOR_API_KEY`; `GOOGLE_PLACES_API_KEY`; `PROVIDER_TIMEOUT_SECONDS` (default 10).

## Tests
- `apps/api/tests/test_v1_connections.py`: a saved link is not a booking and a click is recorded; inventory search returns no listings.
- `apps/api/tests/test_price_watch.py`: LiteAPI place-id search, city and country fallback, nationality; Aviasales month dates; activities include Google Places with "things to do in".
- `apps/api/tests/test_provider_failures.py`: a failed provider call reports `HTTP <status>` and hides token-like text in the log.
- `apps/api/tests/test_providers.py`: ranking, caching, key-missing disable, region filter, failure isolation, de-duplication, link cards, and the launch set carrying guests and dates (`test_launch_provider_links_carry_guests_and_dates`).
- `apps/api/tests/test_dashboard_situation.py`: stay-search links, city override and the bad-date error.
- `apps/api/tests/test_e2e_sanity.py`: stay-search from a real gap.
- `apps/api/tests/test_booking_identity.py`, `test_stay_coverage.py`: known-provider parsing and gap results.

## History
- `0e99b1b 2026-11-10 Add Travel OS with Gmail booking import and typed booking details.`
- `3daa776 2026-11-23 Prepare Travel OS for a hosted launch with real sign-in and trip coverage.`
- `fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.`
- `d719058 2026-11-24 Fix bugs found in a full sanity pass and add an end-to-end test of every module.`

- (uncommitted) 2026-12-04 Provider framework, flight and activity link cards, Discover restyle.
- d82d8c0 2026-12-06 Launch provider set: Expedia, Hotels.com, KAYAK, Expedia and Trip.com flights, Klook and Tripadvisor links; guests, rooms and dates on more links; Hostelworld via web search.
- 18ad100 2026-12-07 Trip and city switcher moved under the Discover title as text with a down arrow; the boxed dropdowns under the search box are gone.
- 34e06d9 2026-12-07 Trip dropdown and, for multi-city trips, a City dropdown; results grouped by city.
- f41653c 2026-12-07 Discover searches your next trip without typing, All mixes stays, things to do and flights, open nights move into a top-right alert; LiteAPI searches by place id, Google Places answers activities, Aviasales asks by month.
- e243417 2026-12-07 Provider failures report the HTTP status to the app and log the status and a short reply to the server log.
- 4d3d46f 2026-12-05 LiteAPI, Aviasales and Google Places live adapters, Travelpayouts affiliate links, home-currency prices, provider errors and the search query in the response.

## Related
[Itinerary and stay gaps](itinerary-and-stay-gaps.md), [Journeys and stays](journeys-and-stays.md), [Bookings](bookings.md), [Pending bookings](pending-bookings.md), [Travel spaces](travel-spaces.md), [Home dashboard](home-dashboard.md)

*Last reviewed: 2026-12-07 against commit 18ad100.*

## History (A7)
- 2026-12-04 Viator live adapter (`services/viator.py`): POST `/search/freetext` with the `exp-api-key` header, 12 products, normalised to listings, cached 30 minutes, 8 second timeout, disabled without a key. Test: `test_viator_live_normalizes_and_is_off_without_key`.
