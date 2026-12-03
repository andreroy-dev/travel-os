# Provider integration plan: Discover, listings and shared decisions

Written 4 December 2026. Builds on `docs/PROVIDER_APIS.md` (2 December research) and three more research passes done today (stays, flights and ground, activities). Rates and access terms come mostly from third-party pages and change often; anything marked (unverified) must be checked in the provider's own dashboard before building.

## 1. The finding that shapes everything

For a solo developer without a company, almost no provider offers a self-serve API with live price, photos, rooms, reviews and a hand-off link. Providers fall into three tiers, and the app must treat them differently.

| Tier | What you get | Who (self-serve today) |
|---|---|---|
| **A. Live data** | Price, photos, rating, availability in our own UI | Stays: LiteAPI. Activities: Viator (Basic Access). Places and restaurants: Google Places (New). Flights: Travelpayouts Aviasales Data API (cached, indicative prices). Events: Ticketmaster Discovery. Free POI and interest tags: OpenTripMap, OpenStreetMap, Wikidata. |
| **B. Deep link with pre-filled search** | No data, but a tracked link that opens the provider with the user's city, dates and guests filled in | Booking.com, Agoda, Trip.com, Hostelworld, Traveloka, Expedia/Hotels.com/Vrbo (approval), MakeMyTrip, Goibibo, EaseMyTrip, Cleartrip, GetYourGuide, Klook, KKday, Civitatis, Fever, Thrillophilia, Omio, 12Go, Trainline, FlixBus, Busbud, Skyscanner, Kayak |
| **C. Closed or wrong model** | Needs a company or makes us the seller (we take payment, which the PRD forbids) | Booking.com Demand API, Expedia Rapid, WebBeds, RateHawk, TBO, Dida, Travelgate, Despegar, Duffel, Mondee, Travelfusion, GetYourGuide Partner API, Rezdy, FareHarbor, Amadeus (shut down), Kiwi Tequila |

Consequences:

1. The user's vision ("photos, rooms, room types, price, from every global provider") is achievable in full only for stays via LiteAPI, activities via Viator, and places via Google. For everything else we show a **provider card with a pre-filled link**, not our own price table.
2. "Sort by cheapest" works for flights (Aviasales data), stays (LiteAPI) and activities (Viator). It cannot work across Tier B links, because we hold no prices for them.
3. Avoid scraper-style price APIs (SerpApi, Apify actors). Google sued SerpApi in December 2025; the legal risk is not worth it for a published app.
4. Room types: LiteAPI returns rates by room; the plan assumes it supplies them but this must be confirmed in the sandbox (unverified).

## 2. Global versus local

Every provider gets a `scope` and a list of `regions` in the registry. Discover shows what applies to the trip's destination and the user's home country.

| Scope | Provider (category) | Regions |
|---|---|---|
| **Global, live** | LiteAPI (stays), Viator (activities), Google Places (places), Travelpayouts/Aviasales (flights) | World (Viator and LiteAPI include India) |
| **Global, link** | Booking.com, Agoda, Trip.com, Hostelworld, Traveloka (SE Asia leaning), Expedia group, Skyscanner, Kayak, Omio, GetYourGuide, Klook | World; Agoda, Trip.com and Klook lean Asia |
| **Regional, live** | Ticketmaster (events): US, Europe, Australia, thin in India. Rakuten Travel (stays, free API): Japan, later | Region only |
| **Regional, link** | India: MakeMyTrip, Goibibo, EaseMyTrip, Cleartrip, OYO, Thrillophilia, ixigo (unverified). Europe: Trainline, FlixBus, Omio, Civitatis (Spain and LatAm too). SE Asia: 12Go, Tiket, KKday, Traveloka. Middle East: Wego (API on request, fee reported) | As listed |

Rule: a provider shows when its regions include the **destination** (what you can book there) or, for flights and ground, the **origin or destination**. The user's **home country** only reorders: local providers are ranked first when the trip is in or from the home region, and user-set provider priority (already in preferences) overrides.

## 3. Architecture

Extend the existing `services/providers.py` rather than replace it.

1. **Provider record** (code constant first, table later): `id`, `category` (stay, activity, flight, ground, place, event), `tier` (live, link), `scope` (global, regional), `regions` (ISO country list), `needs` (which query fields it requires), `attribution`, `cache_ttl`, `image_policy` (hotlink only vs store), `enabled`.
2. **`ListingQuery`** gains: location (city or lat/lng), guests, rooms, origin and destination (flights, ground), dates, and a `preferences` block (see section 5).
3. **`NormalizedListing`** gains the fields already listed in `PROVIDER_APIS.md`: `image_url` (list), `review_count`, `price_basis`, `price_level`, `price_observed_at`, `expires_at`, `attribution`, `refundable`, `address`, `starts_at`/`ends_at`/`duration_minutes`, plus `rooms` (list of room type, price, cancellation) for stays and `stops` for flights.
4. **Two adapter kinds** behind one registry: `LiveAdapter.search(query)` for Tier A, and `LinkAdapter.links(query)` for Tier B, returning a provider card with a pre-filled URL and the disclosure. `provider_links.py` already does this for three stay sites; generalise it.
5. **Cache table** `provider_listing_cache` (provider, external id, normalized payload, fetched_at, expires_at) so decisions can show a stable snapshot and quotas are protected. Honour each provider's caching terms (e.g. Google lat/lng at most 30 days, Tripadvisor Location ID only).
6. **Ranking** is our code, not AI (PRD principle: code calculates). Score from price, rating weighted by review count, distance to the point the user cares about, and match to stated preferences. The user can switch sort: cheapest, best rated, closest, best match.
7. **Secrets** live in API environment settings; each adapter is disabled automatically when its key is missing, so the app never invents results.

## 4. From Discover to a shared decision

Today a decision option is typed text (`SlotOption`: title, notes, estimated cost). Change:

1. Add to `SlotOption`: `provider`, `external_id`, `booking_url`, `image_url`, `rating`, `review_count`, `price_amount`, `price_currency`, `price_basis`, `price_observed_at`, `listing_snapshot` (JSON), `suggested_by`. Keep free text working.
2. In Discover, each result and each link card gets **"Suggest to a trip"**: pick a travel space, optionally a decision (or open a new one for that kind and day), add a short note. Contributors and above only (viewers cannot, matching current rules).
3. The decision screen shows the option as a card: photo, provider badge ("from Viator"), price with its basis and date seen, rating with count, "Suggested by Maya", and **"View on provider"**, which opens the link. Votes work as today.
4. When the owner decides and the user books on the provider's site, the forwarded confirmation imports as usual and links to the decision (replaces the "paste a booking id" step).
5. Prices are shown as "seen on 4 Dec"; nothing is described as live or bookable unless the provider says so.

### 4a. Staged booking policy (agreed 4 December)

The product aim is that people plan the whole trip inside the app and leave only to pay.

| Stage | Booking | Status |
|---|---|---|
| **Now (Phase A)** | **Hand-off.** The traveller opens the provider's page, books and pays there. The confirmation comes back into the app (forwarded email, Gmail, upload) and links to the decision and the itinerary item. | Build |
| **Later (not relied on)** | **Embedded booking** with the provider as merchant of record (for example a hosted checkout or partner API). Optional, per provider, behind a `bookable_in_app` flag that defaults to off. | Do not build yet |
| **Avoid early** | We are the seller (licensing, PCI, liability). | No |

Design rules so Phase B plugs in without rework:

1. Every provider record has `bookable_in_app` (default false) and a `booking_mode` (`handoff` or `embedded`). The UI reads the flag; no screen assumes hand-off.
2. Itinerary items and decision options carry a status: `proposed`, `voted`, `confirmed`, `booked`. An imported confirmation moves an item to `booked` and stores the provider reference.
3. Partner status and permissions live in provider configuration (keys, tier, regions, allowed actions), not in code paths, so upgrading a provider after launch is a config change.
4. **The return loop is a core feature, not a nice-to-have**: a confirmation import matches by provider, dates and place to a proposed item and offers one-tap "this is the booking for X".

## 4b. Phase B: company and commercial access

Once a company exists, apply for: LiteAPI and Viator higher tiers, Booking.com and Expedia partner programs, Duffel or similar for flights, GetYourGuide and Klook partner APIs. Each approval flips a provider from link to live, or from hand-off to embedded, without changing the product's screens. Review seller-of-record and refund responsibility with a lawyer before turning on any embedded booking.

## 5. What onboarding must collect

Provider calls need these inputs. Marked: **have** (collected today), **move** (collected on the profile page, move into onboarding), **new**.

| Need | Why | Status |
|---|---|---|
| Home country and city, residency, passport nationality | Provider region order, visa notes, currency | have (country); new: home city and nearest airport |
| Currency and language | Price display, provider locale | have |
| Who usually travels with you (solo, couple, family with kids, friends) and typical group size | Guests and rooms in every query | new |
| Typical trip length and how flexible dates are | Flight and stay search windows | have (time available, free text); make structured |
| Budget level and what you usually spend per night | Filter and sort stays, activities | move (budget_level) |
| Stay type and must-haves (hotel, apartment, hostel; kitchen, workspace, pool, quiet, pet-friendly) | Stay filters and ranking | move |
| Stay priority: price, rating or closeness | Default stay sort | new |
| Flight preferences: stops (direct only, up to 1), time of day, preferred airlines, cheapest versus fastest | Flight sort and filter | new |
| Interests and trip type (food, culture, nature, adventure, nightlife, beaches) | Activity match and Discover ranking | move |
| Pace (relaxed to packed) and climate | Activity count per day, destination suggestions | have |
| Food and dietary needs | Restaurant filters | move |
| Accessibility needs | Activity and stay filters (OSM `wheelchair` tags) | move |
| Provider region priority, preferred providers | Ordering | have (provider_priority) |

Most are new columns or fields on `user_preferences` (stay priority, flight stops, time of day, airlines, travelling party, group size, home city, nearest airport). Onboarding becomes a short, animated flow of single-question screens (with skip), writes straight to preferences, and the profile page keeps only a compact read-only summary with "Edit".

## 6. Build phases

Each phase ends with its own tests green, the full suite green and a manual check on the phone (PRD 17.2).

1. **Onboarding redesign and preference fields** (today's first task). No provider calls yet. Adds the new preference columns and migrates the profile editing into onboarding.
2. **Provider foundation**: provider records with scope and regions, extended `ListingQuery` and `NormalizedListing`, the listing cache, region filtering and ranking, and generalised link adapters. Tested with a fake adapter.
3. **Link providers (Tier B) first**, since they need only sign-ups: Travelpayouts (Trip.com, Agoda, Booking.com, Hostelworld, Traveloka, Aviasales links), INRDeals or Cuelinks for India (MakeMyTrip, Goibibo, EaseMyTrip, Cleartrip, Thrillophilia), Omio and 12Go for ground. Discover shows provider cards for the destination.
4. **Activities live: Viator.** Proves the full path (adapter, cache, Discover card, suggest to trip, decision option).
5. **Stays live: LiteAPI**, including rooms and a hosted hand-off (confirm one exists; otherwise show the price and hand off to the comparison links).
6. **Flights: Aviasales Data API** with sorting by price, stops and duration, labelled "recent price, check live".
7. **Places and restaurants: Google Places**, then free interest data (OpenTripMap, OSM, Wikidata) for ranking.
8. **Later**: Ticketmaster events, Civitatis and Fever feeds if granted, Wego and Kayak applications once there is traffic, Rakuten for Japan.

## 7. Sign-ups to start now (owner's own accounts)

Travelpayouts (first: one account gives Aviasales data, Trip.com, Agoda, Booking.com, Hostelworld, Traveloka links), Viator affiliate, LiteAPI sandbox, Google Cloud Places key with a budget alert, INRDeals or Cuelinks, 12Go, Civitatis, Fever. Hostelworld and Thrillophilia: ask about feeds. Check Booking.com tracking through Awin or CJ before relying on the old `aid=` parameter.

## 8. Corrections and open risks

- `PROVIDER_APIS.md` still says Tripadvisor offers 5,000 free calls on the legacy API. Today's research says that API is reported retired in favour of Terra (1,000 free calls, strict caching and attribution). Treat as unavailable until verified.
- Image rights: provider photos are generally for display next to the product. Hotlink; do not copy to our storage unless a provider's terms say so. Viator reviews must not be search-indexed.
- Affiliate income is not guaranteed: Booking.com cut small affiliates in 2025, and some Indian-network listings restrict India traffic (unverified).
- Several Indian affiliate payouts and Wego's reported yearly fee are from third parties; confirm before planning on them.
- Pre-filled link patterns (Aviasales path format, Booking.com, Agoda) must each be tested once in a browser.
