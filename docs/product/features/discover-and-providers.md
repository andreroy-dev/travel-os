# Discover and Providers
> Save links to places and stays you find, and jump to Booking.com, Airbnb or Google Hotels with your dates filled in.

## What it does (for users)
- The **Discover** tab is a personal shelf of saved links (stays, activities, food, coworking, gyms) plus a list of **nights still open** in your trips.
- Save a link with a name and a web address. Filter by type and search by name. "Open on provider" takes you to the provider's own site.
- From a trip's open nights, "Find a place to book" builds search links for those exact dates at Booking.com, Airbnb and Google Hotels. Travel OS does not make the booking, shows no prices or availability, and says so. Once you book, forward or import the confirmation and it fills the gap.
- There is no live listing search. The "Provider search" card appears when you type a search and says that no provider feed is connected.

## How it works
- **Saved links.** `url` must be http or https with a host, else 422 "A listing link must be an http or https address." Name 1 to 200 characters, URL 8 to 500, notes up to 500, category free text up to 64 (default `accommodation`; the app sends `all` as `accommodation`). Listing is the caller's own, newest first.
- **Opening a link** (`POST /saved-listings/{id}/open`) records a click row and returns the URL plus a disclosure. The app then opens it with the phone's link handler.
- **Permissions.** A saved link with no trip is private to its creator. If `travel_space_id` is set the caller must be able to use that trip, and later open and delete follow trip membership. The app never sets a trip.
- **Inventory search.** `GET /inventory/search` queries a provider registry (`services/providers.py`). No adapter is registered, so it always returns `providers: []` and `listings: []`. This is deliberate: nothing is invented. A new adapter would implement `search(query)` and return normalized listings (provider, external id, name, category, coordinates, price, rating, booking URL, availability); the code states that the rest of the app never sees a provider's raw payload.
- **Stay search links** (`services/provider_links.py`, route `GET /travel-spaces/{space_id}/stay-search`). Needs `start` and `end` dates with end after start (else 422 "The check-out date must be after check-in."), and a city: the `city` query value, else the trip's destination name, else 422 "Add the city you want to stay in." Returns three links (Booking.com, Airbnb, Google Hotels) built with one guest and one room, and a disclosure. If an affiliate ID is configured it is added to the Booking.com link only.
- **Open nights** on the Discover tab use trip coverage (see [Itinerary and stay gaps](itinerary-and-stay-gaps.md)): the app asks for coverage of each dated, non-archived trip and lists the gaps.
- **Known-provider email parsing** (`services/provider_parse.py`) is a separate part: it reads Booking.com, Agoda and SmartBuy/Cleartrip-style confirmation emails after extraction, to fill stay dates, times, price and PIN. It runs inside the booking import, see [Pending bookings](pending-bookings.md) and [Bookings](bookings.md).
- `services/catalog.py` has `find_or_create_destination`, which finds or creates a destination (name, country, kind) used when trips and bookings are created.

Known gaps:
- No live provider feed, no prices, no availability, no ranking. The inventory route and the "Provider search" card are scaffolding for later.
- Saved links cannot be edited; only added, opened and deleted via the API (the app has no delete button).
- The app never shows the notes field and the trip field of a saved link.
- Affiliate tagging covers Booking.com only; the Airbnb and Google links are plain.
- Currency symbol parsing in provider emails handles euro, pound, dollar and rupee only.

## Screens and components
- `apps/mobile/app/(tabs)/discover.tsx`: Discover tab (search, type filters, open nights, saved links, "Save a link" sheet).
- `apps/mobile/components/StaySearchSheet.tsx`: "Find a place to book" sheet opened from a trip's gap (`app/spaces/[id].tsx`).

## API
All paths are under `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/inventory/search?q=&category=` | Provider listings (currently always empty) | Signed-in user |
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
`BOOKING_AFFILIATE_ID` (optional; added as the `aid` parameter on Booking.com links).

## Tests
- `apps/api/tests/test_v1_connections.py`: a saved link is not a booking and a click is recorded; inventory search returns no listings.
- `apps/api/tests/test_dashboard_situation.py`: stay-search links, city override and the bad-date error.
- `apps/api/tests/test_e2e_sanity.py`: stay-search from a real gap.
- `apps/api/tests/test_booking_identity.py`, `test_stay_coverage.py`: known-provider parsing and gap results.

## History
- `0e99b1b 2026-11-10 Add Travel OS with Gmail booking import and typed booking details.`
- `3daa776 2026-11-23 Prepare Travel OS for a hosted launch with real sign-in and trip coverage.`
- `fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.`
- `d719058 2026-11-24 Fix bugs found in a full sanity pass and add an end-to-end test of every module.`

## Related
[Itinerary and stay gaps](itinerary-and-stay-gaps.md), [Journeys and stays](journeys-and-stays.md), [Bookings](bookings.md), [Pending bookings](pending-bookings.md), [Travel spaces](travel-spaces.md), [Home dashboard](home-dashboard.md)

*Last reviewed: 2026-12-02 against commit 662e5b6.*
