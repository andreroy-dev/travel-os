# Discover rebuild plan

> How Discover becomes the wireframe design (B1–B11, C1, J13): results with photos and prices, a detail screen for every result, booking that opens the provider with everything prefilled, and every result able to go to a trip for a group decision. The same data later feeds the AI planner.

**Written:** 2026-12-07 against commit 49b7c36. Planning document: not yet built.

## 1. Where the app is against the wireframes

| Wireframe | Now | Gap |
|---|---|---|
| B1 Stay results | One mixed list, one photo, "Open on provider" | Category tabs, header with dates · guests · rooms, photo carousel, rating, tags (free cancellation, breakfast), price per night, sort, bookmark |
| B2 Flight results | Cached Aviasales prices, single date | Route bar (DPS ⇄ SIN), one-way / return / multi-city, date changing, cabin, travellers, sort chips (Cheapest, Fastest, Best, Direct), airline, times, stops, bags |
| B3 Activity results | Viator search with one photo | Duration, pickup, group size, tags, "from $X / person", detail screen |
| B4, B5 Sort and Filter sheets | None | Price range, minimum rating, stay type, must-haves, free cancellation only |
| B6 Stay detail and room types | None | Photo gallery, room types with bed, size, view, refund policy and price per room |
| B7 Link-only providers | Cards mixed into results | A separate "More providers" screen, each prefilled |
| B8–B11 Loading, no results, provider error, offline | Partly | Skeleton cards, per-provider error, offline state |
| C1 Suggest to a trip | "Send to which trip?" list | Trip, decision (e.g. "Where to stay · Fri 13 – Sun 15"), note, role check |
| J13 Compare and book | None | The same stay across providers, side by side |

## 2. What each provider can actually give us

| Area | Provider (already wired) | What it can give | Limit |
|---|---|---|---|
| Stays | LiteAPI `/hotels/rates` + `/data/hotel` | Live rates per room type and occupancy (adults, children, rooms), refund policy, board (breakfast), hotel photos, room photos (via `mappedRoomId`), facilities, description, policies, location | Booking: the white-label page is prefilled with hotel, dates and guests. Full in-app booking (prebook + Payment SDK + book) is possible later, but then we send confirmations and handle support |
| Stays (no prices) | Booking.com, Agoda, Trip.com, Hostelworld, Airbnb links | Prefilled city, dates, guests | No prices or photos: these stay on the B7 "More providers" screen |
| Flights | Aviasales Data API (Travelpayouts) | Cached recent prices by date and month, airline, stops, departure time | Not live, not multi-city, prices up to a few days old. Live search on Travelpayouts needs 50,000 monthly users |
| Flights (live) | **Duffel** (not wired) | Live offers for one-way, return and multi-city (any number of slices), cabin, passengers, fare brands with bags and change/refund rules | Needs a Duffel account and verification. Duffel sells the ticket, so booking either happens in the app (we become the seller) or through Duffel Links (their hosted, branded booking page). Search is free up to 1,500 searches per booking, then a small charge per search |
| Activities | Viator Partner API (Basic access) | Search, full product detail (photos, itinerary, inclusions, meeting point, pickup, cancellation policy, reviews), availability schedules and prices by age band | Booking happens on viator.com. Date and travellers cannot be prefilled on the Viator link, so the app shows the chosen date and party before opening it |
| Restaurants, gyms, coworking, sights | Google Places API (New) | Text and nearby search, photos, rating and review count, reviews, opening hours, price level, phone, website, "reservable", Google Maps link, editorial summary | Billed per field group. Photos, reviews and hours are the dearer groups, so the list asks for little and the detail screen asks for the rest |

## 3. The design

### 3.1 One Discover shell (B1–B3)

- Header: "Stays in Ubud", with the dates, guests and rooms under it. Tapping the line opens a sheet to change them (dates, adults, children, rooms). The trip switcher picks the defaults.
- Tabs: Stays, Flights, Activities, Food, Coworking, Gyms. Each tab keeps its own search, sort and filters.
- Sort sheet (B4) and Filter sheet (B5) per tab. Filters run on the server, so counts ("Show 24 stays") are real.
- Every card shows a photo carousel (1/8), name, place and distance, rating, tags, price with its basis, "seen" time, the provider, a bookmark, and **Suggest to a trip**.
- Tapping a card opens its **detail screen**. Booking is only on the detail screen.
- "More providers" (B7) sits at the end of the results as one row.

### 3.2 Detail screens

| Kind | Shows | Book |
|---|---|---|
| Stay (B6) | Gallery, type, area, rating, facilities, description, policies, map, **room types** (bed, size, view, refund date, board, price per night and total) | Opens the LiteAPI booking page with hotel, room, dates and guests prefilled |
| Flight | Each leg with times, airports, duration, layovers, aircraft, fare brands (bags, changes, refunds), price per person and total | Duffel Links, or the airline or OTA page prefilled with the route, dates, passengers and cabin |
| Activity | Gallery, highlights, itinerary, what's included and not, meeting point and pickup, duration, group size, cancellation, reviews, a date and party picker with the real price | Opens the Viator product page; the chosen date and party stay on screen for the user to pick there |
| Place | Photos, rating and reviews, opening hours (open now), price level, address with map, phone, website | Opens the website, reservation link, or Google Maps |

### 3.3 Flights (B2)

- Route bar with swap. Trip type: one-way, return, multi-city (add up to 5 legs).
- Date chips with the cheapest price per day (the Aviasales price calendar), so changing dates is one tap.
- Travellers (adults, children, infants) and cabin.
- Sort chips: Cheapest, Fastest, Best match, Direct. Filters: stops, airlines, departure time, bags.
- Live results come from Duffel once it is set up. Until then, the Aviasales results stay, labelled "Recent price, check live", and the booking opens Aviasales with the same itinerary prefilled (it supports multi-city links).

### 3.4 Suggest to a trip (C1) and compare (J13)

- The sheet picks the trip and the decision ("Where to stay · Fri 13 – Sun 15"), or starts a new one, with an optional note. Viewers cannot suggest.
- The option keeps the full listing: photos, the chosen room or fare, price, refund rule, provider ids and the search. The price watch already re-checks these.
- On a stay decision, **Compare and book** lists the same stay on each provider that has it.

### 3.5 Built for the AI planner

Every result, from any provider, becomes one shape the planner can reason about:

- category and sub-type (stay, flight, activity, restaurant, gym, coworking, sight);
- location (lat/lng, area), opening hours or time slots, duration;
- price with its basis (per night, per person, total), currency, refund rule;
- rating, review count, tags (free cancellation, pickup, breakfast, kitchen, workspace);
- provider ids, the search that found it, and a booking handoff (URL and prefill).

The planner already fetches through the same provider registry, so as each provider gains detail, the planner gets it too. A later step lets the planner fill a day: an activity in the morning, lunch nearby and open at that hour, the stay near the day's places, flights matched to the dates. The planner proposes these as options in decisions, as today; nothing is booked.

## 4. Build order

| Step | What | Needs from you | Size |
|---|---|---|---|
| 1 | Discover shell: tabs, header with dates and party, sort and filter sheets, card design, states (B8–B11) | Nothing | ≈ 3 days |
| 2 | Stays: LiteAPI hotel details and room types, gallery, stay detail screen (B6), prefilled booking page | LiteAPI booking domain set; a LiteAPI sandbox key for testing | ≈ 3 days |
| 3 | Activities: Viator product detail, availability and price by date and party, activity detail screen | Confirm the Viator key works for product detail and availability | ≈ 2 days |
| 4 | Places: restaurants, coworking, gyms and sights with a detail screen | Place Details and Place Photos enabled on the Google key, with a budget alert | ≈ 2 days |
| 5 | Flights: trip type, multi-city, travellers, cabin, date chips, sort chips; prefilled booking links | Nothing for the cached version | ≈ 3 days |
| 6 | Live flights through Duffel, with Duffel Links for booking | A Duffel account, verification, and a decision on Links (see section 5) | ≈ 3 days |
| 7 | Suggest to a trip (C1) with decision picker and note; Compare and book (J13) | Nothing | ≈ 2 days |
| 8 | Planner uses the richer listings to fill days | OpenAI key (already on the launch list) | ≈ 3 days |

Steps 1–5 and 7 need nothing new from you, apart from small settings. Only step 6 waits on a new account.

## 5. Decisions for the owner

1. **Flights.** Live search with one-way, return and multi-city needs Duffel. Recommended: open a Duffel account now (the sandbox is instant), and use Duffel Links for booking at launch so we don't take payments. Until then, flights use cached prices and prefilled links.
2. **Stays booking.** Recommended: keep the LiteAPI white-label page (prefilled), not in-app payment, for launch. In-app booking means we send confirmations and handle changes and refunds.
3. **Where this sits in the launch plan.** The roadmap's next open items are Phase 0 (0.6 inbound mail, 0.7 cold-start test, 0.8 setup mail delivery), then Phase 1 forwarding. Recommended: build Discover steps 1–5 and 7 now, as part of Phase 3, then return to forwarding.
