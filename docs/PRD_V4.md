# Travel OS: Product Requirements Document v4

**4 December 2026 · Andre Roy**

This is the consolidated PRD. It merges PRD v3 (Final), the v3 addendum, the 2 December addendum and the 4 December decisions into one source of truth. Where a later decision overrides an earlier one, this document shows the later one. Items marked **Verify** must be checked against current provider, vendor and regulatory sources before they become firm requirements. Items marked **Built**, **Partial** or **Not built** describe the code on branch `testing-fixes-dec2` (commit `c5d0acd`).

## What changed since v3

| # | Change | Section |
|---|---|---|
| 1 | Booking policy is now staged: hand-off to the provider now, optional embedded booking later, never as seller early. The booking confirmation must return to the app. | 1, 4, 6, 12 |
| 2 | Provider system redesigned around tiers (live data, pre-filled link, closed), global versus regional scope, region-aware ranking and one cache. | 6 |
| 3 | Discover now covers stays, flights, and activities, tours and guides, with editable sort, and any member can suggest a listing into a trip as a decision. | 4, 6, 8 |
| 4 | Item status is now Proposed, Voted, Confirmed, Booked. | 8 |
| 5 | Onboarding is a sleek animated flow collecting the inputs providers need; the profile page becomes a summary. | 3 |
| 6 | AI planning agent specified: tools, firewall, model gateway, quotas, API-first hosting. | 10 |
| 7 | Monetisation and pricing worked through with unit economics. | 12 |
| 8 | Invites are personal and single-use; joiners start as viewers. | 7 |
| 9 | Gmail sync sanity rules; split rounding and greyed-out expenses; usernames and profile; "Day N in place" home line. | 3, 5, 7, 9 |
| 10 | Document protection (encryption, masking, grants, retention, biometric lock) is built. | 14 |
| 11 | Roadmap now shows build status per item. | 17 |

---

## 1. Product vision, principles and locked decisions

Travel OS is a global travel and lifestyle operating system: one app for everything that happens when you travel or live somewhere away from home. It works for a three-day vacation, a six-month stay in Germany, a year across Southeast Asia, or a multi-country journey. The first platform is iOS, with Android planned on a shared cross-platform foundation.

It is not a booking site, a conventional itinerary planner or an AI chatbot. It is a personal travel operating system that lets users:

1. Discover destinations, activities, accommodation and local services.
2. Compare products from different providers.
3. Plan the whole trip inside the app, with friends, without needing other apps.
4. Book with the provider (the traveller leaves the app only to pay), then have the confirmation return to the app automatically.
5. Manage itineraries, stays, transport and daily life.
6. Manage money, documents and travel requirements.
7. Get AI assistance grounded in their real circumstances.
8. Track visited places, keep photos and memories, and build a travel history that grows more valuable over time.

### 1.1 Core principles

- **Universal travel support:** holidays, long stays, temporary relocation and continuous travel.
- **One connected ecosystem:** every module shares the same user, location, booking and travel context.
- **Plan inside, book at the provider:** planning, deciding, discussing and tracking happen in the app. Booking and payment happen with the provider. (Staged policy in section 1.4.)
- **Discovery beyond tourism:** everyday living services and local experiences are included.
- **Adaptive experience:** the home dashboard changes with the user's situation.
- **AI proposes, code calculates, humans confirm consequential actions.**
- **Persistent travel identity:** preferences, history and memories carry across journeys.
- **Global from the start:** currencies, locations, time zones and travel requirements.
- **Meaningful free tier:** core organisation stays useful without a subscription.
- **Extensible architecture:** new providers, markets and categories are added by configuration, not by redesigning the platform. Partner status and permissions are configuration, so they can be upgraded after launch.

### 1.2 Strategic decisions (approved)

| Decision | Direction |
|---|---|
| Local-life scope | Everything relevant to living, travelling and spending time abroad |
| Discovery | Global search combined with curated and personalised recommendations |
| Home experience | Adaptive dashboard based on the current travel situation |
| Marketplace | All major travel and local-service categories, via external booking (staged, section 1.4) |
| Sharing at launch | Invitation-only shared Travel Spaces. No joining strangers' open trips at launch |
| Community | Specified now, built in Release 8 after trust and safety are in place |
| Brand identity | A travel operating system: one platform for everything |

### 1.3 Decisions locked at build kickoff

These override anything earlier that says otherwise.

- **Vote tie-break:** when a vote is tied, the trip owner decides.
- **Currency:** every shared trip has a trip currency chosen at creation. Expenses and bookings in another currency are converted once at entry, with the rate shown and stored. Balances never mix currencies (the shipped ledger keeps per-currency balances).
- **First build item:** booking identity fields (source channel, sender domain, booking URL, dedup key). Built.
- **Settlement is record-only:** the app records that a payment happened and never moves money.
- **Proposed, not yet confirmed:** guest participants (people without an account who can be added to a split and later claim their history), and an equal split among stay members as the default, editable per expense.

### 1.4 Staged booking policy (replaces "Travel OS never books")

| Stage | Booking model | Status |
|---|---|---|
| **Now** | **Hand-off.** The traveller opens the provider's page, books and pays there. The confirmation returns to the app (forwarded email, Gmail, upload) and links to the decision and itinerary item. | Build |
| **Later, optional** | **Embedded booking** with the provider as merchant of record. Enabled per provider by a `bookable_in_app` flag, default off. Not required and not relied on. | Do not build yet |
| **Avoid early** | Travel OS as the seller (licensing, PCI scope, liability). | No |

Rules so the later stage plugs in without rework:

1. Every provider record carries `bookable_in_app` (default false) and `booking_mode` (`handoff` or `embedded`). No screen assumes hand-off.
2. Partner status, keys, regions and allowed actions are provider configuration, not code paths. Upgrading a provider after launch is a configuration change.
3. The product must be fully usable for planning without leaving the app.
4. The return loop (a confirmation matched back to the item that prompted it) is a core feature, not an extra.
5. A listing is never shown as confirmed because the user tapped a booking link.

---

## 2. Target audience and Travel Spaces model

### 2.1 Audience

| Segment | Who | Needs |
|---|---|---|
| Holiday travellers | Travelling days to weeks | Discovery, flights and stays, activities, itinerary, bookings, expenses, documents, photos |
| Long-term travellers and backpackers | Weeks to months, often multi-country | Multi-city journeys, flexible stays, transport, budgets, visa and insurance info, eSIM, everyday services |
| Digital nomads and temporary residents | Extended stays in one place | Monthly accommodation, neighbourhoods, coworking, gyms, internet info, healthcare, recurring expenses, visa and stay tracking |
| Others | Business travellers, international students, people visiting family, people relocating temporarily | Configurable use of the same modules, without separate apps |

### 2.2 Travel Space concept

A Travel Space is the primary container for travel activity. It needs no fixed duration or single destination. Examples: a weekend in Bali; a European summer; six months living in Germany; a year across Asia; three months working remotely from Portugal.

A Space can contain stays, journeys, destinations, accommodation, transport, bookings, itinerary items, local services, expenses, documents, photos, albums, saved places and shared participants. Some bookings, expenses, photos and saved places can exist independently and be attached to a Space later, so no entity requires a mandatory trip id.

The user profile holds personal preferences, travel history, saved places and all Travel Spaces.

### 2.3 States

Planning, Upcoming, Active, Paused, Completed, Archived. Open-ended stays are supported.

**Status follows dates (Built).** A new trip takes its status from its dates: past is Completed, today is Active, future is Upcoming. Upcoming and Active trips advance by themselves when the home screen or trip list loads. Planning, Paused, Completed and Archived stay as the traveller set them.

### 2.4 Adaptive dashboard

Users can navigate to every module regardless of the current state.

| Situation | Home shows |
|---|---|
| No active Space | Discover destinations, continue planning, saved destinations, upcoming journeys, travel history, inspiration |
| Planning a trip | Itinerary, accommodation search, activities, transport, budget, booking status, preparation checklist |
| Short holiday (active) | Headline "Day N in <place>", today's plan, bookings and tickets, nearby places, weather, map, AI companion, expenses |
| Long-term stay | Current accommodation, monthly budget, local services, coworking and gyms, local events, recurring expenses, visa and permit info, nearby discovery |
| After a trip | Memories, photos, recap, expenses, visited places, statistics, next-journey planning |

**Headline rule (Built):** while a trip is active the headline reads "Day N in <place>", where the place comes from the itinerary entry covering today (the exact current location), not the trip name. If nothing covers today it falls back to the trip name.

---

## 3. Onboarding, profile and Travel Space creation

### 3.1 Onboarding (redesign: first build item of the next phase)

Onboarding is a short, sleek, animated flow of **single-question screens**, each with progress, back and skip. Every answer is optional and editable later. Answers write straight to the user's preferences. The final screen confirms what was saved. After onboarding the profile shows a compact read-only summary with "Edit"; it no longer carries the long preference form.

It collects the inputs the product and the providers need:

| Input | Why it is needed |
|---|---|
| Home country, residency country, passport nationality (a student in Germany with an Indian passport is a resident of Germany) | Provider region order, visa logic, currency |
| Home city and nearest airport | Flight origin, local-provider ranking |
| Currency, language, time zone (auto or override) | Display and provider locale |
| Trip type: holidays and short trips, long-term travel, living abroad, or a mix | Dashboard and defaults |
| Who usually travels with you (solo, couple, family with kids, friends) and typical group size | Guests and rooms in every query |
| Typical trip length and how flexible dates are (structured) | Flight and stay search windows |
| Budget level and typical nightly spend | Filtering and sorting stays and activities |
| Stay type and must-haves (hotel, apartment, hostel; kitchen, workspace, pool, quiet, pet-friendly) | Stay filters and ranking |
| What matters most for stays: price, rating or closeness | Default stay sort |
| Flight preferences: stops (direct only, up to one), time of day, preferred airlines, cheapest versus fastest | Flight sort and filter |
| Interests and trip type (food, culture, nature, adventure, nightlife, beaches) | Activity matching and Discover ranking |
| Pace (relaxed to packed) and climate | Activities per day, destination suggestions |
| Food and dietary needs | Restaurant filters |
| Accessibility needs | Activity and stay filters |
| Whether to prioritise home-country or destination-country providers; preferred providers | Provider ordering |
| Notifications | Push permissions |

Rules: cold-start recommendations depend on this set, so it must be asked early but never forced. Sign-in and sign-up sit in front of the flow. Non-Gmail ingestion routes (forwarding, share extension, upload) are shown as equal first-class options.

Status: **Partial.** The current onboarding collects countries, trip type, pace, climate, provider priority and time available. Interests, food, stay preferences and accessibility still sit on the profile page.

### 3.2 Profile and usernames (Built)

- Each user has a unique username used to find and add people (rules in `docs/PROFILE_WIREFRAME.md`).
- The profile screen is a header card, then grouped sections: Travel profile summary, Settings, Connections, Tools, Your data.

### 3.3 Creation paths

Path C is the most common real case and needs explicit state logic. Each path defines required fields, validation rules and transitions between states.

| Path | Starting point | User does | App does |
|---|---|---|---|
| A: Already booked | Existing confirmations | Adds bookings by email, upload, forwarding, barcode or manual entry | Syncs everything into the Space and shows gaps, such as a flight with no accommodation |
| B: Planning | A destination, such as "Spain" | Picks cities, compares stays and transport, builds the itinerary (by hand or with the AI planner) | Gives an overview (best months, weather, indicative budget, entry requirements), routes between cities, fills open slots |
| C: Mixed | Some bookings, some plans | Adds what exists, then plans the rest | Tracks booked and planned items separately |

### 3.4 The Spain journey (Path B)

1. Onboarding captures preferences.
2. The user types "Spain", taps "Where should I go?" (section 10.2), or speaks or types a request to the AI planner (section 10.5).
3. The app creates a Space in Planning state with fixed or flexible dates.
4. A country overview shows best months, weather by month, indicative daily budget (labelled an estimate) and entry requirements from official sources. Spain is in the Schengen area, so the 90/180-day rule applies to visitors.
5. The user chooses cities on a map. Travel times come from a routing provider, never from the AI.
6. The user compares stays, flights and activities in Discover, and suggests options into the Space as decisions. The group votes; the owner decides.
7. The traveller books with the provider. The confirmation returns to the Space (section 5) and the item becomes Booked.
8. A pre-departure checklist runs: passport validity, insurance, card and bank notice, eSIM, entry requirements.
9. During the trip the Active dashboard takes over; afterwards the recap, memories and expense summary.

---

## 4. Functional modules

### Module 1: Discover

A global discovery engine for travel and local life.

- **Destinations:** countries, cities, regions, neighbourhoods; curated and seasonal collections; filters for budget, interests, weather, duration and travel style; guides and practical information.
- **Stays:** hotels, hostels, apartments, serviced apartments, vacation rentals, homestays, monthly rentals, long-term stays, coliving.
- **Flights and ground transport:** flights, trains, buses, ferries, transfers.
- **Activities, tours and guides:** attractions, tours, adventure, culture, food and cooking classes, museums, nightlife, festivals, family-friendly options.
- **Local life:** coworking, work-friendly cafes, gyms, yoga and wellness, groceries, pharmacies, healthcare, laundry, libraries, shopping, local transport, car and bicycle rental, communities and events, connectivity.
- **Personalisation:** budget, interests, food, accommodation, travel style, accessibility, neighbourhood characteristics, available time. Location is used only with permission.
- **Who can use it:** anyone can browse. A member with contributor role or above can suggest a listing into a Space (section 8).

**Listing standard:** name, category, description, images, address and coordinates, distance, price and currency with its basis (per night, per person, total) and the date it was seen, rating with review count and source, provider, opening hours, availability state, booking link, last-verified timestamp. Stays show rooms and room types with price and cancellation terms where the provider supplies them. Flights show times, stops and duration. Activities show duration and inclusions. Verified data, estimates and AI suggestions are visibly distinct.

**Sorting:** cheapest, best rated, closest, best match (default from the user's stay or flight preference). The user can change it. Sorting by price applies only to live-data providers; link-only providers carry no price.

### Module 2: Provider system and booking marketplace

Aggregates inventory from external providers. Travel OS facilitates discovery, planning and hand-off booking and is not a booking operator in early stages. Full design in section 6. Categories: flights, hotels, hostels, apartments and rentals, tours and activities, attraction tickets, trains, buses, car rentals, motorbike and bicycle rentals, airport transfers, cruises, insurance (referral only), eSIMs, local experiences, coworking passes.

**External booking flow:** search, retrieve listings, normalise, deduplicate, compare, select, suggest to a Space, vote, decide, open the provider site or app, book externally, confirmation imported, booking attaches to the item.

**Listing statuses:** Discovered, Saved, Considering, Booking initiated (if trackable), Confirmed, Modified, Cancelled, Completed. Decision and itinerary items follow the lifecycle in section 8.1.

**Comparison:** where data permits, compare price, dates, location, ratings, inclusions, cancellation policy and provider. Never imply that listings are equivalent or that the cheapest is best. The meaning of "Best match" (the ranking basis) is shown to the user.

**Affiliate readiness:** affiliate identifiers, tracking parameters, deep links, click and campaign attribution, conversion reporting, commission reconciliation, regional partner configuration and disclosure where required.

### Module 3: Unified booking management

Organises all bookings regardless of where they were bought: flights, accommodation, activities, restaurants, car rentals, trains, buses, transfers, cruises, insurance. Ingestion is in section 5.

**Booking data:** provider, confirmation number, category, traveller details where necessary, date, time and time zone, location, price and currency, cancellation policy, check-in and check-out, status, source reference.

**Unified itinerary:** chronological, calendar, map, daily and booking views, with confirmed bookings, planned activities and completed activities clearly distinguished. Modification and cancellation emails update an existing booking only when the match is confident.

### Module 4: AI travel companion and planner

A context-aware assistant working from the user's Travel Space, bookings, itinerary, budget, expenses, saved places, history, preferences, weather and local services, subject to permissions. It answers questions ("What is planned tomorrow?", "How much have I spent this month?"), can create itinerary items, save places, add expenses, create checklists, search inventory and generate summaries. Consequential actions always need explicit confirmation. Proactive alerts cover flight and check-in reminders, weather alternatives, document expiry, budget alerts, visa-duration reminders and local events. The planner (build a whole trip from a spoken or typed request) is specified in section 10.5. Reliability and security rules are in section 10.

### Module 5: Stays and local-life management

Accommodation: monthly and multiple stays, check-in and out, rent, deposits, utilities, recurring payments, alternatives, saved properties.
Neighbourhood intelligence: compare areas on cost, transport, distance to work, amenities, services, reviews, sourced safety information and accessibility. Safety information is sourced and contextualised, with no guarantees.
Local-life dashboard: gyms, coworking, groceries, cafes, healthcare, pharmacies, laundry, libraries, transport, community groups, recurring activities.
Living-cost intelligence: estimated monthly costs and forecasts, with sourced estimates kept separate from the user's actual expenses.

### Module 6: Maps and location intelligence

An interactive map of destinations, current locations, saved places, confirmed bookings, accommodation, activities, services, visited places, photos, memories and historical routes. Filters by Space, date, category, booking status and saved, visited or planned. Route planning (walking, driving, public transport, multi-stop) uses a map and routing provider for all distances and times, never an LLM.

### Module 7: Travel memories and photo intelligence

A personal archive that grows with every journey.
- **Photo integration:** manual selection or automatic sync with explicit permission, limited-library support, iCloud-backed assets, deletion and resync, duplicate detection.
- **Metadata:** timestamp and GPS where available, reverse geocoding to country, city and neighbourhood, optional landmark recognition with confidence scores and user correction.
- **Organisation:** by Space, country, city, date, location, activity and album.
- **Memory generation:** AI journals, daily highlights, recaps, albums, shareable stories, travel books, short video recaps, yearly statistics.
- **Memory map:** select a city to see photos, dates, activities, accommodation and history.
- **Privacy:** explicit permission, local metadata processing where practical, user-controlled sync with pause and resume, delete and reprocess, clear retention, no upload of the whole library without authorisation, respect for iOS PhotoKit limits.

### Module 8: Travel wallet, documents and visa management

Documents: passports, visas, boarding passes, tickets, hotel confirmations, activity tickets, insurance, driving permits, IDs, emergency contacts. Essential documents are available offline.
Visa and stay tracking: expiry reminders, requirement research, stay-duration tracking, Schengen 90/180-day calculation for visitors, entry and exit history, supporting-document checklists. Information comes from current official sources; the app never guarantees entry or replaces official immigration advice. Security rules are in section 14.2.

### Module 9: Expenses and financial management

Manual entry, receipt scanning with AI extraction (confirmed before saving), categorisation, multi-currency support and conversion, history. Daily, trip, monthly-living and category budgets with forecasts and actual versus planned. Recurring expenses: rent, utilities, gym, coworking, phone plans, transport passes. Group expenses follow the ledger in section 9.

### Module 10: Social and collaborative travel

Shared Travel Spaces by invitation, collaborative itinerary editing, shared saved places, group expenses, voting and roles (sections 7 to 9). Public profiles, following, public itineraries, community recommendations and meetups arrive with the community layer (section 11). Collaboration comes before any full social network.

### Module 11: Travel utilities

Currency converter (indicative rates), world clock, time-zone converter, weather, translation and phrase help, eSIM discovery, packing lists, transport information, emergency information, flight status, connectivity information, event discovery, calendar support. Available independently and through the companion.

### Module 12: Rewards, loyalty and subscriptions

Referral rewards, premium-feature rewards, partner discounts, affiliate promotions, loyalty partnerships, verified-booking rewards and subscription benefits. Users are never rewarded for granting access to private data. Subscription design is in section 12.

---

## 5. Booking data ingestion

Travel OS builds a trip record from whatever the user already has, without requiring Gmail. This is also how bookings made at a provider **return to the app** (section 1.4).

Rules:
1. **User-initiated and least-privilege.** Every connection is explicit, minimally scoped and revocable.
2. **Deterministic parsing first, AI second.** Barcodes, structured email fields and provider identifiers are parsed by code. AI handles the rest and its output is validated before it becomes booking data.
3. **Multiple sources, one booking record.** The same booking may arrive by email, PDF, Wallet pass or calendar event and is deduplicated.
4. **Manual entry is always available.** No source is a hard dependency.

### 5.1 Source catalogue

| Source | How it works | Quality | Release | Status | Notes |
|---|---|---|---|---|---|
| Gmail API | OAuth, reads confirmation emails | High | 1 | Built | Restricted scopes; Google verification and security assessment needed. Verify. |
| Forwarding address | User forwards confirmations; inbound parsing | High | 1 | Built | Works with any provider; SPF/DKIM checks present |
| PDF or screenshot upload | OCR plus AI extraction | Medium | 1 | Built | Every extracted field validated; pending-booking review |
| Manual entry | Form | n/a | 1 | Built | |
| iOS share extension | User shares an email, PDF or text into the app | High | 1 | Not built | Provider-independent and user-initiated |
| Barcode and QR parsing | IATA boarding pass (BCBP), event tickets, vouchers | High, deterministic | 1 | Not built | No AI needed. Verify format coverage |
| Apple Wallet .pkpass | User opens or shares the file into the app | High | 1 | Not built | Apps cannot read the full Wallet, so import is file-based. Verify |
| Microsoft 365 / Outlook (Graph) | OAuth, reads mail | High | 2 | Not built | Work and personal accounts. Verify scopes |
| Calendar (EventKit) | Reads events with permission | Low to medium | 2 | Not built | For dates and timeline, not as the record of a booking |
| Airline and hotel reference lookup | Code and surname retrieve the booking via provider API | High | 2 where APIs allow | Not built | Depends on per-carrier and per-chain access. Verify |
| Partner booking feeds | Booking data under partner agreements | Highest | 7 | Not built | Needs a commercial agreement. Affiliate attribution alone gives counts, not itineraries |
| iCloud, Yahoo, other IMAP | IMAP with app password | Medium to high | Not at launch | n/a | Poor UX and security risk; forwarding is the route |
| Card transaction feeds | Infers bookings from transactions | Low precision | Not recommended | n/a | Financial regulation and privacy exposure |
| SMS parsing | Reads text messages | Not viable on iOS | Excluded | n/a | Restricted on Android under Play policy. Verify |
| Location history | Infers trips from location | Not recommended | Excluded | n/a | Sensitive, no reliable API |

### 5.2 Multiple email accounts

Supported. Accounts from different providers can be connected, each with its own token, scope, status and last-sync time. Each can be disconnected independently. Users can exclude mailboxes, labels or folders. Every imported booking records its account or channel. Bookings belong to the traveller, not the mailbox.

### 5.3 Deduplication

The primary key is provider, confirmation number (stored as a hash), traveller surname and travel date. Secondary matching on route or property, times and price flags possible duplicates for user confirmation and never merges silently. Modification and cancellation emails update a booking only on a confident match; otherwise they create a review item.

### 5.4 Users without Gmail

Forwarding, share extension, uploads, barcode parsing and manual entry give a full trip record. Onboarding shows these as equal first-class options and the product never says Gmail is required.

### 5.5 Booking identity fields

Every booking stores source channel, sender domain, provider name, booking URL where available and the hashed dedup key. Built.

### 5.6 Email security

- All email content is untrusted. Email text never changes system behaviour or triggers actions.
- Forwarded mail passes sender authentication where headers allow; unauthenticated senders are flagged for review.
- Unparseable or unsafe attachments are quarantined.
- Only extracted fields and a source reference are stored. Raw bodies are discarded after extraction unless the user opts in.

### 5.7 Sync sanity rules (Built)

- A booking claiming more than **45 nights** has its end date ignored when building or growing a trip. Auto-grouping stops once a trip would pass **60 days**.
- Every pending booking carries plain-language questions about anything suspicious (no date, end before start, unusually long span, date in the past), shown before the traveller adds it.
- AI never silently changes data. A later AI step may only turn the open questions into one short message the traveller answers with a tap. It sends only provider, dates, place and question, never the full email. Build it if rule-based questions prove too blunt or users leave many pending bookings unanswered.
- Existing trips with bad dates are not rewritten automatically.

### 5.8 The return loop (new, core)

When a traveller books at a provider after tapping "View on provider" from a decision option, the confirmation arrives by forwarding, Gmail, upload or import. The app matches it by provider, dates and place to the proposed or confirmed item and offers one tap: "This is the booking for [option]." On acceptance the item becomes Booked and stores the provider reference; a booking with a price creates its linked expense (section 8.4). The app also asks "Did you book?" when the traveller returns from a provider link. Replaces the earlier step of pasting a booking id by hand.

---

## 6. Provider system

### 6.1 Finding that shapes the design

For a developer without a company, almost no provider offers a self-serve API with live price, photos, rooms, reviews and a hand-off link. Providers fall into three tiers and the app treats them differently. Rates and terms come mostly from third-party pages and change often; each must be confirmed in the provider's own dashboard before building (**Verify**).

| Tier | What it gives | Who (self-serve today) |
|---|---|---|
| **A. Live data** | Price, photos, rating, availability in our own UI | Stays: LiteAPI. Activities: Viator (Basic Access). Places and restaurants: Google Places (New). Flights: Travelpayouts Aviasales Data API (cached, indicative prices). Events: Ticketmaster Discovery. Free POI and interest tags: OpenTripMap, OpenStreetMap, Wikidata |
| **B. Pre-filled deep link** | No data, but a tracked link that opens the provider with the user's city, dates and guests filled in | Booking.com, Agoda, Trip.com, Hostelworld, Traveloka, Expedia group, MakeMyTrip, Goibibo, EaseMyTrip, Cleartrip, GetYourGuide, Klook, KKday, Civitatis, Fever, Thrillophilia, Omio, 12Go, Trainline, FlixBus, Busbud, Skyscanner, Kayak |
| **C. Closed or wrong model** | Needs a company, or makes Travel OS the seller | Booking.com Demand API, Expedia Rapid, WebBeds, RateHawk, TBO, Dida, Travelgate, Despegar, Duffel, Mondee, Travelfusion, GetYourGuide Partner API, Rezdy, FareHarbor, Kiwi Tequila. Several become reachable once a company exists (Phase B). Amadeus Self-Service is shut down |

Consequences:
1. Photos, rooms, room types and price are available in full only for stays (LiteAPI), activities (Viator) and places (Google). Everywhere else the app shows a **provider card with a pre-filled link**, not its own price table. Room types from LiteAPI must be confirmed in its sandbox (**Verify**).
2. "Sort by cheapest" works for flights, stays and activities from live providers; it cannot work across link-only providers.
3. No scraper-style price APIs (SerpApi, Apify actors): legal risk is not acceptable for a published app.
4. Tripadvisor's legacy free API is reported retired in favour of Terra; treat as unavailable until verified.

### 6.2 Global versus regional

Every provider has a `scope` (global or regional) and a list of `regions` (ISO countries). Discover shows what applies to the trip's destination and the user's home country.

| Scope | Providers (category) | Regions |
|---|---|---|
| Global, live | LiteAPI (stays), Viator (activities), Google Places (places), Travelpayouts/Aviasales (flights) | World |
| Global, link | Booking.com, Agoda, Trip.com, Hostelworld, Traveloka, Expedia group, Skyscanner, Kayak, Omio, GetYourGuide, Klook | World; Agoda, Trip.com, Klook lean Asia |
| Regional, live | Ticketmaster (events); Rakuten Travel (stays, Japan, later) | Region only |
| Regional, link | India: MakeMyTrip, Goibibo, EaseMyTrip, Cleartrip, OYO, Thrillophilia, ixigo (Verify). Europe: Trainline, FlixBus, Omio, Civitatis. SE Asia: 12Go, Tiket, KKday, Traveloka. Middle East: Wego (API on request, fee reported) | As listed |

Routing rule: a provider shows when its regions include the **destination** (what can be booked there) or, for flights and ground, the **origin or destination**. The user's **home country** only reorders: local providers rank first when the trip is in or from the home region, and the user's provider priority overrides. ISO country codes are the key ("Doha" is in Qatar). Countries with no regional providers fall back to global aggregators. Launch order: global providers, then India (Booking.com, Agoda, then the MakeMyTrip family).

### 6.3 Provider capability matrix

One entry per provider, per category, per region:
- Public API status (yes, partial, no) and what it allows: search, price, availability, booking, or deep link only
- Affiliate programme and approval process
- Permitted data display, caching duration and attribution
- Rate limits and SLAs
- Whether booking must happen in the provider's own flow
- Currency support and regional coverage

Where no API exists the fallback is a deep link, and the listing states that availability is not verified.

### 6.4 Integration policy and architecture

No unrestricted scraping and no bypassing of authentication, anti-bot systems or technical limits. Official APIs, partner feeds or licensed data only.

1. **Provider record:** `id`, `category` (stay, activity, flight, ground, place, event), `tier`, `scope`, `regions`, `needs` (query fields required), `attribution`, `cache_ttl`, `image_policy` (hotlink or store), `enabled`, `bookable_in_app`, `booking_mode`.
2. **Query:** location (city or coordinates), guests, rooms, origin and destination, dates and a preferences block drawn from onboarding.
3. **Normalised listing:** provider, external id, name, category, description, coordinates, price amount and currency, `price_basis`, `price_level`, `price_observed_at`, `expires_at`, rating, `review_count`, rating source, images (list), `attribution`, `refundable`, address, start and end times and duration, rooms (type, price, cancellation) for stays, stops for flights, booking URL, availability, last updated.
4. **Two adapter kinds** behind one registry: a live adapter returns listings; a link adapter returns a provider card with a pre-filled URL and the disclosure. A provider is disabled automatically when its key is missing, so the app never invents results.
5. **Cache table** (provider, external id, normalised payload, fetched at, expires at) so decisions show a stable snapshot and quotas are protected. Honour each provider's caching terms (for example Google coordinates for at most 30 days).
6. **Ranking is code, not AI:** score from price, rating weighted by review count, distance to the point the user cares about and match to stated preferences; the user can switch sort.
7. Normalise categories, names, coordinates, prices, currencies, ratings, images, URLs and timestamps; deduplicate listings. Show a freshness indicator on every listing. Respect rate limits, retry safely, monitor provider health. A provider failure is isolated. Adding a country means adding adapters and matrix entries, not changing core code. A written retention rule per provider.
8. **Image rights:** hotlink provider photos; do not copy to our storage unless the provider's terms allow. Viator reviews must not be search-indexed.
9. Secrets live in API environment settings only.

Status: **Partial.** A `ProviderAdapter` scaffold exists with nothing registered; three stay-search link cards exist (Booking.com, Airbnb, Google Hotels).

### 6.5 Candidate providers (original list, kept for reference)

| Category | Region | Candidates |
|---|---|---|
| Stays | Global | Booking.com, Airbnb, Agoda, Expedia, Hotels.com, Vrbo, Trivago |
| Flights | Global | Google Flights, Skyscanner, KAYAK, Amadeus, Sabre |
| Stays and flights | India | MakeMyTrip, Cleartrip, ixigo, Goibibo, Yatra, Airbnb India |
| Trains and buses | India | IRCTC, RedBus |
| Flights and stays | Qatar | Qatar Airways direct, Expedia and Booking.com coverage, local operators |
| Trains, buses, cars | US | Amtrak, FlixBus, Greyhound, Hertz, Enterprise, Turo, Hopper |
| Activities | Global | GetYourGuide, Viator, Klook, Tiqets |
| Car rental | Global | Rentalcars, Discover Cars |
| eSIM | Global | Airalo, Holafly, provider-direct options |

### 6.6 Provider build phases

1. Onboarding and preference fields (section 3.1).
2. Provider foundation: records, extended query and listing, cache, region filtering, ranking, generalised link adapters; tested with a fake adapter.
3. Link providers first (they need only sign-ups): Travelpayouts (Trip.com, Agoda, Booking.com, Hostelworld, Traveloka, Aviasales links), INRDeals or Cuelinks for India, Omio and 12Go for ground.
4. Activities live: Viator (proves the full path: adapter, cache, Discover card, suggest to trip, decision option).
5. Stays live: LiteAPI, including rooms and a hosted hand-off (confirm one exists).
6. Flights: Aviasales Data API with sorting by price, stops and duration, labelled "recent price, check live".
7. Places and restaurants: Google Places, then free interest data.
8. Later: Ticketmaster, Civitatis and Fever, Wego and Kayak applications, Rakuten.

Phase B (company and commercial access): apply to LiteAPI and Viator higher tiers, Booking.com and Expedia partner programmes, Duffel or similar for flights, GetYourGuide and Klook partner APIs. Each approval flips a provider from link to live, or from hand-off to embedded, without changing screens. Review seller-of-record and refund responsibility with a lawyer before enabling any embedded booking.

---

## 7. Shared Travel Spaces

Several people can plan one trip at the same time. Sharing is by invitation only. Joining strangers' open trips is deferred to section 11.

### 7.1 Roles and permissions (Built)

| Role | Can do |
|---|---|
| Owner | Everything, including deleting the Space, managing roles, breaking ties and making final calls |
| Editor | Add and edit bookings, itinerary items and expenses; suggest; vote |
| Contributor | Suggest and comment; vote; cannot edit confirmed items |
| Viewer | View the itinerary and shared items; **votes are not counted**; sees balances but cannot add expenses or suggest |

A non-member receives "not found"; a member without the role receives "forbidden". Document access is separate from role: passports and identity documents are never shared by default; the owner can grant a specific document to a specific member and revoke it.

### 7.2 Invites (Built)

- Every invite link is created for **one person and works once**. A used, revoked or expired link is refused.
- Even a general link carries no permission. **Everyone who joins starts as viewer.** The owner then promotes the person to editor or contributor.
- Joining, role changes and revocations are written to the audit log.

### 7.3 Concurrent editing

Presence shows who is in the Space and what they are editing (Not built). Start with versioned writes and conflict detection; simple fields use last-write-wins with a conflict prompt. Real-time merging of itinerary ordering (operation-based merging or CRDTs) is needed only if live co-editing becomes core (**Verify** before committing). Every change is logged with who, when and what. Changes to confirmed bookings are limited to owners and editors, and every such change notifies all members.

### 7.4 Shared data rules

- A member's connected account (Gmail, Outlook) is personal and never shared with the Space.
- Members choose which confirmed bookings to share, per item and never per inbox. Shared items show who shared them.
- Removing a member revokes their access to shared items. Items they added stay unless the owner removes them. Their votes are dropped and counts redone.
- A member who leaves keeps personal copies of bookings they imported to their own account.

### 7.5 Notifications

Members are notified of new suggestions, votes needing input, decisions, changes to confirmed bookings, "not booked" reminders and approaching deadlines. Preferences are per member, per Space.

---

## 8. Suggestions and decisions by vote

Members recommend activities, stays, restaurants, flights and transport for each day, and the group decides.

### 8.1 Suggestion object and lifecycle

- **Target:** a day, a time slot or an open slot.
- **Item:** a provider listing (from Discover), a saved place, a free-text idea or an AI proposal.
- **Provider-listing fields:** provider, external id, link, image, rating and review count, price and currency with basis and the date seen, a stored snapshot of the listing, and who suggested it.
- **Estimated cost,** labelled an estimate unless verified.
- **Comments and votes.**
- **Status:** **Proposed** (suggested, awaiting votes) → **Voted** (votes cast) → **Confirmed** (decided by the group or the owner; shows "Not booked" until booked) → **Booked** (a confirmation was imported). A suggestion is never treated as a booking.

### 8.2 Suggest from Discover

Each Discover result and each link card has **"Suggest to a trip"**: choose a Space, optionally choose a decision or open a new one for that kind and day, add a short note. Contributors and above only. The decision screen shows the option as a card: photo, provider badge ("from Viator"), price with its basis and date seen, rating with count, "Suggested by Maya" and **"View on provider"**. Prices read "seen 4 Dec"; nothing is described as live or bookable unless the provider says so. Free-text options keep working. Status: **Not built**; decisions currently hold free-text options only.

### 8.3 Voting rules (Built)

- Any member (contributor and above) can suggest an option for a slot.
- Every member except viewers gets one vote per slot and can change it until the slot closes. Viewers can look but their votes are not counted.
- The option with the most votes goes into the itinerary. If two or more tie, the owner picks among them. A solo owner needs no vote.
- Approval means the group wants it; booking is recorded only when a confirmation is imported.

### 8.4 Booking and the owner nudge (Built)

A confirmed option that is not yet booked shows "Not booked" on the itinerary and reminds the owner, repeated until it is booked or dropped. When anyone records the booking (by hand, forwarded confirmation or inbox match, section 5.8) the entry becomes Booked and links to that booking.

**Whoever books, pays.** Recording a booking with a price creates an expense automatically, paid by the person who booked, in the trip currency, split by the trip's default rule, linked back to the booking. Editing the booking price updates the expense and writes an audit entry. The payer can be changed on the expense.

### 8.5 Slot conflicts and timing

Two confirmed items cannot occupy the same slot without a warning. Times are stored with time zones; items that cross zones are checked for feasibility. Suggestions that conflict with confirmed bookings are flagged.

### 8.6 Where suggestions come from

Members (free text, saved places); providers (listings, within each provider's display, caching and attribution rules, with freshness shown); AI (proposals for open slots, labelled with reasons and sources, same lifecycle). Open slots are a first-class object so the companion can fill them. Provider prices are shown as provided; derived or AI figures are marked as estimates. Confirmed items can carry a planned cost that feeds the Space budget.

### 8.7 Edge cases to test

- A vote changes after the slot is decided: the owner is asked whether to reopen.
- A member leaves or is removed: their votes are dropped and the count redone.
- The owner is the only member: no vote needed.
- A tie with no owner action after a set period: the slot stays open and the owner is nudged.
- A provider price changes between suggestion and booking: the snapshot shows the date seen.

---

## 9. Shared expense ledger (Built)

A Splitwise-style ledger inside each shared trip, so the group sees who paid what and who owes whom. Settlement is record-only: no money moves through the app.

### 9.1 Model

- **Expense:** description, category, total, date, one or more payers (with the amount each paid) and a split among participants. May link to a booking.
- **Split types:** equal, exact amounts, percentages, shares.
- **Validation:** percent splits total 100 within 0.01; exact amounts add up to the total; people with no value are left out; at most 30 people per expense. Rounding remainders go to named people and are never lost.
- **Default:** equal split among stay members, editable per expense (proposed).
- **Participants:** trip members, plus guests without an account who can claim their history on sign-up (proposed; Not built).
- **Settlement:** a recorded payment from one participant to another. The button reads "Record settlement" and states that payment happens outside the app. Partial settlement is supported.
- **Currency:** one trip currency; other-currency entries are converted once at entry with the rate stored; balances never mix currencies.

### 9.2 Balances

Net balance per person is total paid minus total owed, adjusted by settlements. Simplify debts (on by default, can be switched off): net everyone, then repeatedly match the largest debtor to the largest creditor, giving at most N-1 payments. The detailed pairwise view stays available.

### 9.3 Integrity and visibility

- All money maths uses decimals in one tested module.
- Edits and deletes write an audit entry (who, when, before and after). Deleted expenses stay visible, struck through, until the trip closes.
- Only the creator, the payer or the owner can edit an expense. Viewers see balances but cannot add.
- An expense added by someone else that does not include you still appears in the activity and expense lists, **greyed out**, with a note that you are not part of it. It does not change your balance and you cannot see its split.

### 9.4 Test gates

- Splits always sum to the total, for every split type and awkward totals such as 100.00 across 3 people.
- Balances across all members always sum to zero.
- Simplified payments clear every balance to zero in at most N-1 payments.
- A booking with a price creates exactly one linked expense; editing it updates that expense and never duplicates it.

Ledger form gaps still open: no date or category picker on a new expense.

---

## 10. Discovery, recommendations and the AI agent

### 10.1 Personalised discovery

The Discover page recommends destinations, activities and stays from preferences, travel history and current context, with curated collections and AI picks labelled as such. Day-one users with no history get recommendations from onboarding preferences (cold start, Release 2). Every recommendation states its basis ("warm in October, matches your food interests"). Provider results follow display, caching and attribution rules. Verified data is visually separated from estimates and AI suggestions, and the UI enforces it.

### 10.2 "Where should I go?"

A guided flow takes preferences in and returns ranked destinations. Each result shows its reasons, indicative cost, weather by month and entry requirements. Every figure is labelled verified or estimated, with source and date. Status: **Not built.**

### 10.3 AI principle

AI proposes, code calculates, humans confirm consequential actions. Deterministic code handles budgets, currency, dates, visa-day counts, time zones, routing distances, prices and ranking. AI never invents a booking, availability or price, uses current sources for time-sensitive facts, identifies uncertainty and respects permissions. AI assistance stays useful when other modules are unavailable. The model never states a price, availability or distance it did not receive from a tool result.

### 10.4 AI features

| Feature | Input | Output | Confirmation |
|---|---|---|---|
| Booking extraction | Emails, PDFs, screenshots | Booking fields with confidence | Yes, before import |
| Planning assistant and destination recommender | Preferences, history, context | Ranked options with reasons | No, outputs labelled |
| Itinerary suggestions and trip planner | Open slots, spoken or typed request, preferences | Proposed items | Yes, before entering the itinerary |
| Companion (conversational actions) | User request | Actions such as adding items or saving places | Yes, for every consequential action |
| Expense extraction | Receipt images | Amount, currency, category | Yes, before saving |
| Photo landmark tagging | Photos and metadata | Tags with confidence | User can correct |
| Memory and journal generation | Trip data and photos | Drafts | User reviews before sharing |
| Translation and phrase help | Text or speech | Translations | No |
| Support triage (if added) | Support requests | Category and priority | Staff review |

### 10.5 The AI planning agent

The agent is the planner on top of the Space. The user types or speaks a request ("10 days in Portugal in May, relaxed, two couples, mid budget"). Voice is the phone's speech-to-text feeding the same input.

1. **Understand:** the request plus saved preferences become a structured brief (destinations, dates, group, budget, interests, pace), which the user confirms.
2. **Plan:** a day-by-day skeleton (cities, days, slot types).
3. **Fetch:** code, not the model, calls the provider adapters and ranks real listings.
4. **Propose:** results are saved to the Space as **Proposed** items with real provider cards. Nothing is booked or confirmed by the AI.
5. **Iterate:** "swap the Tuesday museum for something outdoors" changes only the proposal.
6. **Hand over:** the group votes, the owner confirms, the traveller books at the provider, and the confirmation returns (section 5.8).

The itinerary is the source of truth; the companion writes into it only with confirmation. Open slots are the bridge: "Evening, open slot" offers "Ask AI to suggest dinner nearby", and accepting shows "Add to plan" then a confirm card. The AI button is available on every screen. The agent respects existing bookings and time zones.

**Tool allow-list.** Read-only: get preferences, get trip, list itinerary, search stays, search activities, search flights, search places, get weather, get open nights. Write, always as proposals needing a human tap: propose itinerary item, propose decision option, propose edit. Nothing can delete data, move money, send messages, change roles or read documents.

### 10.6 AI firewall: what the model may see

Treat the model vendor as an outside party and the model's output as untrusted.

**Never sent to a model:** wallet documents, passport and ID numbers or any document-vault content; payment details, card data, bank details, tokens and keys; other members' private data (per-person balances, private expenses, private notes); full raw emails (only parsed fields); exact home address, phone number, email.

**Sent only as needed:** first name or nickname, home country and city, budget band, interests, group size, trip dates and places. Never a user id or email.

**Controls:**
1. Server-side only: the app never holds a model key.
2. Tool calls run as the user through the same permission checks (viewers cannot propose; non-members get "not found").
3. Prompt-injection defence: provider text, reviews, email text and pasted content are wrapped as untrusted data and cannot trigger write tools; writes are proposals the user sees.
4. Quotas: daily and monthly caps per user and plan (30 requests a day today), a hard monthly spend cap per account, a global kill switch.
5. Audit: every tool call and proposal is logged. Store the structured brief and result, not raw chat, unless the user opts in.
6. Vendor terms: no training on our data, shortest retention, disclosure in the privacy policy.
7. Output checks in code: validate dates, currencies and totals; reject any item with no source listing behind it.
8. **Model gateway:** one internal interface selects vendor and model, so swapping vendors, adding a fallback or moving a task to a self-hosted model is a configuration change.

### 10.7 Model strategy and hosting

- **Hosted API at launch** (OpenAI is in use today with gpt-4o-mini; a second vendor is configured for resilience). Cost scales with real use and there is no idle GPU.
- **Routing by task:** a small, cheap model for classification, extraction and short chat; a mid-tier model only for full itinerary builds and revisions. Prompt caching (preferences and system prompt repeat on every call) and batch pricing for background jobs.
- **Self-hosting an open-weight model** is revisited only if model spend becomes a large share of revenue, load is steady and high (sources cite billions of tokens a month), and a data-residency or contract reason appears. Even then, move narrow tasks (classification, embeddings, speech) first. Amazon's open-weight Ergo (announced 1 December 2026) is coding-focused, very large (one unverified report says 1.1 trillion parameters) and priced above small models on Bedrock; not a fit today.
- Documents: passport and visa images are not sent to AI unless the user explicitly requests extraction, then only for that request.
- Usage and cost per active user are tracked from day one.
- Full analysis: `docs/AI_AGENT_AND_BUSINESS_PLAN.md`.

### 10.8 Evaluation and transparency

Test sets for extraction accuracy by source type and country; target zero invented confirmation numbers, dates or prices. Recommendation quality measured by save and approval rates. Regression tests before every model change. AI content is labelled in the UI, estimates and sourced data are shown separately, and users can turn off AI features and keep the core app. Check EU AI Act transparency obligations per market (**Verify**).

### 10.9 Growth through AI

Acquisition: shareable AI recaps and journals. Retention: personalised recommendations. Entry point: the companion and planner are the main way new users start. Metrics per feature: activation, retention, share rate and suggestion approval rate.

---

## 11. Community (Release 8)

Specified now and built later, because trust and safety architecture is expensive to retrofit. At launch there is no way to join a stranger's open trip.

### 11.1 Trip posts seeking companions
Fields: destination, dates (fixed or flexible), budget range, what the poster is looking for, number of spots, visibility. Moderation runs before publication. Posts expire on a set date and close when full. No gender or age filters at launch (discrimination risk; **Verify** by market). Posters and joiners must be 18 or older.

### 11.2 Traveller profiles
Fields: bio, interests, travel style, languages, travel history (only with consent), verification status, reviews. Each field is public or private. The trip owner sees the profile on a join request; wider visibility is a separate setting.

### 11.3 Join request and auto-invite flow
1. A user views a trip post and submits a request with a short message.
2. The owner sees the requester's profile and can accept, decline or ask a question.
3. On acceptance the requester becomes an invitee. Default permissions are limited: view the itinerary and shared items, suggest and vote. No access to documents or money unless granted. (Consistent with section 7.2: joiners start as viewers until promoted.)
4. Rules define removal, leaving or closure of the post.

### 11.4 Trust and safety
Identity verification with defined levels; ratings and reviews after the trip with rules against retaliation; report, block and mute tools; a moderation team with response times and escalation to law enforcement; a liability disclaimer; contact details shared only with consent; group costs between strangers settled outside the app; content policy and moderation in each supported language.

---

## 12. Monetisation and subscriptions

### 12.1 Booking model

See section 1.4. Hand-off now; embedded booking optional later; never seller early.

### 12.2 Revenue streams

1. **Premium subscription** (main early revenue): high-cap or unlimited AI planning, more saved trips and members, offline itineraries and exports, price alerts. The free tier stays useful: Spaces, itinerary, decisions, ledger, wallet and a small capped AI allowance.
2. **Affiliate commissions** on booked trips. Real but modest and unpredictable: some Indian hotel payouts are reported as a fixed few hundred rupees a sale and Booking.com cut small affiliates in 2025. Treat as a bonus, not the base.
3. **Partner and live-booking margin** once partner status exists (LiteAPI, Viator Full, Duffel and others), with seller-of-record questions settled first.
4. **Sponsored discovery and promoted listings**, clearly labelled, once there is audience.
5. **Partner integrations and relevant advertising.**
6. **B2B** at scale: corporate travel, relocation firms, universities, white-label planning for agencies, aggregated anonymised insights with consent and legal review.

### 12.3 Subscription tiers (hypotheses)

Prices are hypotheses to validate through market research and willingness-to-pay testing. Do not finalise them early.

| Tier | Indicative price | Benefits |
|---|---|---|
| Free | $0 | Core travel organisation, capped AI (for example three itinerary builds a month) |
| Plus | $3.99 to $5.99 a month (v3 hypothesis) | More AI usage, planning, selected enhanced features |
| Premium | $9.99 to $14.99 a month (v3 hypothesis) | Advanced AI, memories, storage, analytics, offline, ad-free |
| **Launch test range (4 Dec)** | **$6.99 to $9.99 a month, or $49 to $79 a year, as one paid tier** | Competitors found: Wanderlog Pro about $40 a year, Layla about $49 a year, Stardrift $9.99 a month or $99.99 a year |

### 12.4 Unit economics (assumptions, not measurements)

Model prices (per million tokens, from third-party trackers; **Verify** on vendor pages): small model about $0.10 input and $0.50 output; mid-tier about $2 input and $10 output.

Assumed heavy subscriber per month: four full itinerary builds (about 30,000 input and 6,000 output tokens each) plus 100 chat turns.

| Setup | Model cost per heavy user per month |
|---|---|
| Everything on the mid-tier model, no caching | about $2.60 |
| Everything on the small model | about $0.13 |
| Routed (small for chat, mid-tier for builds, with caching) | roughly $0.50 to $1.00 |

At $7.99 a month, a heavy user, a 15% store fee, about $1 of model cost and $0.50 of other variable cost, margin is about $5.30 (about 66%); at a 30% store fee about 55%. Margin stays healthy if model cost doubles, so do not self-host to save money at launch. Apple and Google fee terms were not confirmed (**Verify**). Other costs: Google Places per-call billing, maps, speech, push, email, hosting, error tracking, support, refunds. Free users are the largest hidden cost: cap their AI allowance. Cross-border subscriptions may create tax registration duties (section 15). Replace these assumptions with a real cost log from the first test users within the first month.

### 12.5 Monetisation by scale

| Stage | Approach |
|---|---|
| Early, small user base | Free tier with capped AI. Paid tier raises limits. Affiliate revenue covers base AI costs |
| Growth | Affiliate commissions, labelled sponsored discovery, partner offers, subscriptions scaled to AI usage |
| Scale | B2B licensing, white-label, aggregated insights with consent and legal review |

Each stage has a cost ceiling so AI cost never exceeds revenue per user.

---

## 13. Technical architecture and data model

### 13.1 Technology stack

| Layer | Target (v3) | As built today |
|---|---|---|
| Mobile | React Native, Expo, TypeScript; iOS first | Expo SDK 58, expo-router, supabase-js (PKCE) |
| Backend | Python, FastAPI, modular monolith | FastAPI, SQLAlchemy 2, Alembic, pytest, uv |
| Database | PostgreSQL with PostGIS | Postgres on Supabase (SQLite locally) |
| Authentication | Supabase Auth | Supabase Auth |
| Storage | AWS S3 | Supabase Storage |
| AI | OpenAI plus a second provider | OpenAI gpt-4o-mini (30 requests per user per day) |
| Background processing | Redis and Celery | GitHub Actions nightly sync; no queue yet |
| Hosting | n/a | Render Docker web service |
| Maps | Google Maps Platform | Not yet wired |
| Notifications | APNs and FCM | Expo push |
| Analytics | PostHog | **Not wired** (also no error tracking) |

Start with a modular monolith and extract high-load workloads (photo processing, provider aggregation, email ingestion, AI) only when usage justifies it.

### 13.2 Backend domain modules

Authentication and users; preferences; Travel Spaces; members and permissions; stays; journeys; destinations; locations; discovery; provider integrations; travel inventory; affiliate tracking; bookings; email and ingestion; itinerary and suggestions; votes; local-life services; maps and routing; AI orchestration and model gateway; documents; visa and travel requirements; photos and albums; memories; expenses and ledger; notifications; audit log; social collaboration; rewards and subscriptions.

### 13.3 Core entities

users, user_preferences, integrations (one row per connected account), travel_spaces, space_members, invites, stays, journeys, destinations, locations, provider records, provider_listing_cache, provider_clicks, affiliate_conversions, bookings, booking_sources, emails, itinerary_items, suggestions (decision options with provider fields), votes, saved_places, local_services, documents and document grants, visa_records, photos, photo_locations, albums, memories, expenses, expense_payers, expense_splits, settlements, recurring_expenses, budgets, conversations, ai_usage, notifications, audit_log, shared_trips, participants, rewards, subscriptions.

New preference fields for onboarding: home city, nearest airport, travelling party, group size, stay priority, flight stops, flight time of day, preferred airlines, structured trip length and date flexibility, nightly spend. Existing fields: home currency, locale, time zone and auto flag, budget level, travel style, interests, food preferences, accommodation preferences, accessibility notes, notifications, document retention days, home country, residency country, passport nationality, trip type, pace, climate, available time, provider priority.

Use stable identifiers, timestamps, indexes and relational integrity. Do not make a trip id mandatory for every entity. Bookings carry source channel, sender domain, booking URL and a hashed dedup key.

### 13.4 Architecture rules

- Permissions go through one permission helper rather than per-route checks.
- Every write path on bookings, members, votes and expenses produces an audit entry.
- Provider adapters sit behind one interface, and the interface exists before any provider is live.
- AI is specialised by task and not one unrestricted agent; AI output is validated before it becomes confirmed data; all model calls go through the gateway (section 10.6).
- Photo pipeline: request iOS permissions, fetch only authorised assets, extract metadata, match to Spaces, reverse geocode, upload only as authorised, generate derived assets, optional vision, persist corrections. Handle duplicates, iCloud-only assets, background limits and user deletion.
- Gmail pipeline: OAuth, minimal scopes, secure refresh-token storage, background sync, classification, structured extraction, validation, dedup, Space association, update detection. Evaluate Google OAuth verification before launch.

### 13.5 API surface

`/api/v1/` auth, users, preferences, travel-spaces, members, invites, stays, journeys, destinations, locations, discovery, inventory, providers, bookings, itinerary, suggestions, votes, integrations, emails, local-services, maps, photos, albums, memories, documents, visa, expenses, settlements, budgets, ai, notifications, rewards, subscriptions.

### 13.6 Non-functional requirements

- **Performance:** fast initial dashboard; essential booking details available without AI; cached itinerary and documents; asynchronous photo processing; indexed queries; object storage for media; provider-listing caching; background jobs for heavy work.
- **Reliability:** retryable jobs, idempotent email imports, provider failure isolation, booking validation, graceful degradation, offline access to essential travel information.
- **Global support:** multiple currencies, time zones, date and address formats, multi-language architecture, regional content and privacy requirements.
- **Scalability:** no premature microservices; clean module boundaries.
- **Observability (not built):** error tracking and product analytics before wider testing; AI cost log.

---

## 14. Security, privacy and compliance

Each policy below needs a named owner, a review cycle and a link from this document.

### 14.1 Policies to write

| Policy | Covers |
|---|---|
| Information security | Governance, responsibilities, review |
| Access control | Least privilege, role-based staff access, MFA for all staff, logging of every staff access to user data |
| Encryption | TLS in transit; encryption at rest; field-level encryption for sensitive fields |
| Key management | Storage, rotation schedule, access control |
| Secrets management | No secrets in code or client apps; OAuth tokens encrypted and rotated |
| Secure development | Code review, dependency scanning, static analysis, secret scanning in CI |
| Mobile security | Secure local storage, certificate pinning, protection of offline documents on a compromised device |
| Backup and recovery | Frequency, restore testing, recovery-time targets |
| Logging and audit | What is logged, retention, tamper protection |
| Incident response | Detection, containment, notification timelines, communications. GDPR requires notifying the regulator within 72 hours of a reportable breach |
| Vulnerability disclosure | Public reporting channel for researchers |
| Penetration testing | Before launch, then on a fixed cadence |
| Data classification | Each data type and its required protection |
| AI data handling | What the model may see (section 10.6), vendor terms, retention |

### 14.2 Identity documents (passports, visas, IDs) (Built)

- Collect only what is needed, often the passport number and expiry date and not a full scan.
- Encrypt each document with a per-user key so a database breach exposes nothing readable.
- Require device biometric or passcode to view a document; show masked values by default.
- Never share documents with other members by default; grants are per document and per member and are audited.
- Define retention after a trip (user-set days), with one-tap deletion.
- Exclude documents from AI processing unless the user explicitly requests it.

### 14.3 Booking, email, payments and shared data

Store extracted fields and a source reference, not raw email bodies, unless the user opts in. Connection tokens are encrypted, minimally scoped and revoked on disconnect. Export and deletion remove imported data and revoke tokens. Travel OS does not store card numbers; booking and payment happen on provider sites (and, if embedded booking is ever enabled, with the provider as merchant of record). Avoid direct card processing, which would bring PCI DSS into scope. Shared-Space visibility follows section 7.4. Permission changes and document grants are written to the audit log.

### 14.4 Privacy and compliance by market

Every row is an obligation to verify, not a confirmed requirement. Build to the strictest applicable standard, then add market-specific settings.

| Market | Regime to verify | Notes |
|---|---|---|
| EU and Germany | GDPR | Lawful basis per processing activity; data processing agreements with every vendor; impact assessments for passports and location data |
| UK | UK GDPR | Separate from EU GDPR after Brexit |
| India | Digital Personal Data Protection Act 2023 and rules | Verify current rules |
| Qatar | Personal Data Privacy Protection Law and sector rules | Verify the current version |
| US | State privacy laws (California CCPA/CPRA and others) | COPPA applies if under-13s can sign up; plan to exclude them |
| Other | Brazil, Australia, Singapore and others | Check each before the market opens |

### 14.5 Privacy artefacts and app store compliance

Privacy policy per market, a record of processing activities, and a subprocessor list covering AI, maps, analytics, email and hosting vendors. Data export and account deletion (required by Apple, Google and GDPR). Consent screens for location, photos and each connected account. Apple: privacy nutrition labels, App Tracking Transparency if any tracking is used, in-app account deletion, photo and location permission rules, affiliate-link rules. Google Play: data safety form, permissions policy, account deletion. Accessibility: WCAG-aligned design; the European Accessibility Act may apply (**Verify** scope).

---

## 15. Regulated features, licensing, localisation and operations

### 15.1 Regulated features: keep, restructure or remove

| Feature | Recommendation | Reason |
|---|---|---|
| Travel insurance sales | Refer to a licensed partner by deep link. Do not sell directly | Distribution needs licensing: IDD in the EU, state licences in the US, IRDAI rules in India |
| Visa information | Keep checklist and stay tracker. Remove any guarantee of entry. Source from official sites with a last-checked date | Information, not legal advice |
| Settling expenses between users | Record balances only. Settle outside the app | Holding or moving money may trigger payment regulation: PSD2, RBI rules, US money transmitter licences |
| Currency conversion | Indicative rates only, labelled | Converting or holding money is regulated |
| Embedded booking or acting as seller | Not early; legal review first | Merchant-of-record, consumer protection, refunds, licensing |
| Referral and loyalty rewards | Keep, with published terms per market | Check consumer protection rules; avoid lottery-like mechanics |
| Sponsored listings and affiliate links | Keep, clearly labelled | Disclosure rules: FTC in the US, ASA in the UK, equivalents elsewhere |
| Cross-border subscriptions | Keep; check tax registration | EU VAT OSS, India GST on digital services and others. Verify with an accountant |
| Precise location and photo metadata | Keep at the least precise level needed; no location history by default | Sensitive data |

### 15.2 Data licensing and third-party terms

Maps: Google Maps Platform terms restrict caching and display. Weather, currency, visa and event data: check licence terms for commercial use. Provider data: record display rules, caching limits and attribution for every adapter. Ratings and reviews: confirm whether they can be displayed, and for how long. Provider images: hotlink unless terms allow storing.

### 15.3 Localisation and global operations

Languages at launch and a process for adding more; right-to-left support (Arabic, relevant to Qatar). Currency, date and address formats per market; country-specific pricing and any purchasing-power adjustment. Support channels and hours per market. Moderation of user content in each supported language.

### 15.4 Operations and policies

Customer support channels, hours, response times and escalation. Data retention schedule by data type. Acceptable use policy; terms of service, with separate terms for community features and for the AI planner; content policy. Provider outage communication plan. Vendor due diligence for every processor. The company, brand and partner applications (Phase B) are set up in parallel with Release 2.

---

## 16. Additional launch features and wireframe alignment

### 16.1 Features beyond PRD v2

Pre-departure checklist; safety sharing (opt-in, with emergency contacts); shareable itinerary link for people without the app (a growth loop); disclaimers and a dispute path for bookings made outside the app (Travel OS is not the operator and says so plainly); offline maps and routes (confirm scope for Release 6); one-way calendar export; customer support model.

### 16.2 Wireframe alignment

The 14 wireframes built to date cover: Travel Companion chat, Compare & book, Discover, Place detail, Expenses, Home (active trip), Long-stay home, Map, Memories, Welcome, Profile, Trip detail, Trips list, Travel Wallet. Screens still to design are listed in `docs/DESIGN_BRIEF.md` (onboarding flow, Discover marketplace, Suggest to a trip and decisions, booking return, AI planner, group and invites, group money, privacy, premium, system screens, design system and motion).

Corrections needed on existing screens:

| Screen | Issue | Required change |
|---|---|---|
| Living in Nuremberg | "Residence permit: 142 of 180 days remaining" mixes two concepts; the 90/180 rule applies to short visa-free Schengen stays, a residence permit has no such counter | Separate a Schengen tracker (visitors) from a permit expiry and renewal tracker (residents) |
| Onboarding | Captures trip type only | Replace with the flow in section 3.1 |
| Profile, connected accounts | Reads "Gmail, photos" | Show multiple email accounts, the forwarding address, share extension and calendar as equal options |
| Profile | Utilities grid, no username or preference summary | Header with username, preferences summary with "Edit" |
| Profile, free plan | "1 active Travel Space" limit conflicts with the meaningful free tier principle | Decide the free-tier limit explicitly (open decision) |
| Expenses, Settle up | Implies money moves | Rename to "Record settlement" and state that payment happens outside the app |
| Compare and book | Affiliate note is small; "Best match" ranking undefined | Clear disclosure per market; show the ranking basis; add "Suggest to a trip" |
| Home and companion | AI itinerary swaps and dinner additions must stay proposals | Keep the confirm step; store as proposals until accepted |
| Trip detail, shared space | Needs voting and status labels | Add Proposed, Voted, Confirmed, Booked labels and the vote UI |
| Discover | No flights, sort or price basis | Add flights, stays and activities results with sort and filters (section 4) |
| App name | Placeholder "[APP NAME]" | Final one-word name pending availability checks (app stores, domains, trademarks) |

---

## 17. Roadmap, build phases and KPIs

The whole vision is architected upfront; implementation is progressive. Android follows once the iOS experience is stable.

### 17.1 Release roadmap with build status

| Release | Scope | Status |
|---|---|---|
| 1. Core foundation | Auth, profile, Spaces with states, stays and journeys, manual bookings, Gmail multi-account, forwarding, upload, booking identity and dedup, document vault, audit log, unified itinerary, adaptive dashboard, initial AI assistant | **Built**, except share extension, barcode and .pkpass (Not built), saved-place edit and delete (Partial) and onboarding capturing preferences (**Partial, top priority**) |
| 2. Discovery and collaboration | Discover with cold start and "Where should I go?", provider framework and first adapters, external booking links, comparison, affiliate readiness, Outlook, calendar read, reference lookup, invitation-only Spaces with roles, presence, suggestions, voting, not-booked nudge, whoever-books-pays, ledger | Collaboration, voting, ledger **Built**. Provider framework **Partial** (scaffold only). Live-listing decisions, cold start, "Where should I go?", Outlook, calendar read, presence, guest split participants **Not built** |
| 3. AI companion and context | Contextual assistant, personalised recommendations, natural-language itinerary creation (planner), local-life recommendations, weather, notifications, conversational actions | **Partial**: assistant exists, planner and model gateway not built |
| 4. Long stay and local life | Monthly accommodation, local services, coworking and gyms, neighbourhood research, monthly budgets, recurring expenses, local events, visa and permit tracking | **Built / Partial**: living, visa days and stay coverage present; local events and neighbourhood research thin |
| 5. Memories and photos | Photo picker and authorised sync, metadata, location matching, memory map, albums, journals, AI recaps | **Partial** |
| 6. Complete travel management | Travel wallet, documents, offline documents and maps, receipts, multi-currency, advanced notifications, more providers | Wallet and documents **Built**; offline maps **Not built** |
| 7. Monetisation | Affiliate partnerships, expanded inventory, conversion tracking, premium subscriptions, sponsored listings, partner offers, rewards, partner booking feeds, Phase B partner status | **Not built** |
| 8. Community | Profiles, trip posts, join requests, public journals and itineraries, meetups, advanced analytics, loyalty partnerships, trust and safety first | **Not built** |

Changes from PRD v2: Outlook moves from Release 6 to Release 2, and the shared expense ledger and collaboration move into Release 2.

### 17.2 Build phases and test gates

One phase at a time. A phase is done only when its new tests pass, the full existing suite is green and a manual check of the affected screens is complete (147 API tests pass today; no mobile UI tests exist). Nothing in a later phase starts before then.

**Completed (v3 order):** booking identity fields; profile and preference fields; permission helper and members; audit log; invites, suggestions and votes; expense ledger; remaining ingestion (PDF and screenshot, forwarding with SPF/DKIM, Gmail sanity rules); document protection.

**Next (v4 order):**

| Phase | Build | Gate |
|---|---|---|
| A1 | **Onboarding redesign** and new preference fields; profile becomes a summary | Onboarding saves and reloads every field; skip works; existing users unaffected; manual check on device |
| A2 | Mobile lint restored; error and usage tracking | Lint runs clean in CI; errors reach the tracker |
| A3 | **Provider foundation** (records, query and listing, cache, ranking, region filter, link adapters) | Fake-adapter tests; ranking and region tests; missing key disables a provider |
| A4 | Link providers (Travelpayouts, India networks, Omio, 12Go) in Discover | Each pre-filled URL tested once in a browser; disclosure shown |
| A5 | **Suggest to a trip** and provider-backed decision options; statuses Proposed, Voted, Confirmed, Booked | Edge cases in section 8.7 pass; viewers cannot suggest |
| A6 | **Booking return loop** (match a confirmation to an item; "Did you book?") | Same confirmation by Gmail, forward and upload yields one booking linked to the item |
| A7 | Live providers one at a time: Viator, LiteAPI, Aviasales, Google Places | Per provider: adapter, cache, card, suggest-to-trip, caching terms honoured |
| A8 | **Model gateway** with usage logging and spend caps | Caps, quota and kill switch tested |
| A9 | **AI planner** (brief, draft, proposals), then voice entry, free allowance and paywall | Planner writes proposals only; firewall tests (no document or private ledger data in prompts) |
| A10 | Missing ingestion: pkpass, barcode, share extension; Outlook; calendar read | Fixtures per path land in the same dedup flow |
| A11 | Premium subscription and cost dashboard | Entitlements enforced server-side |
| B | Company and partner applications (section 6.6) | Provider flipped by configuration only |

Other open fixes: replace the pasted-booking-id step with a picker; one-tap "fix dates" for old trips; ledger date and category pickers; remove dead code (`services/settlement.py`, trip `ledger_currency`); verify the Booking.com `aid=` still tracks; animation and design pass per screen.

### 17.3 KPIs

| Area | Metrics |
|---|---|
| Acquisition | Downloads; registrations; organic and referral registrations; discovery engagement |
| Activation | Finished onboarding; first Travel Space; first email or forwarding connection; first booking imported; first place saved; first itinerary; first shared Space invite; first suggestion into a trip |
| Engagement | Monthly active users; active Spaces; discovery searches; listings saved; provider-link clicks; suggestions and votes; AI plans per user; confirmations imported back (the return loop); photos organised |
| Retention | 30- and 90-day retention; repeat Spaces; post-trip retention; long-stay engagement |
| Monetisation | Affiliate click-through and attributable conversion; revenue per active user; free-to-paid conversion and retention; sponsored revenue; **model cost per active user** |

### 17.4 Differentiation

Travel OS wins through the combination, not any single feature: a Space model for trips and open-ended stays; a global marketplace; a local-life platform; a context-aware AI companion and planner on real travel data; a group decision loop from Discover to a booked, imported confirmation; a personal travel graph linking bookings, places, photos, expenses and memories; an adaptive interface; and a travel identity that improves across journeys.

---

## 18. Open decisions and verification

### 18.1 Open decisions

- Provider routing: confirm both home and destination country, with the roles in section 6.2.
- Regulated features: confirm the removals and referrals in section 15.1.
- Launch markets: which countries get full provider coverage at launch (global first, then India; Qatar and the US mean more adapters, legal reviews and affiliate sign-ups).
- Embedded booking: confirm it stays optional and late (section 1.4).
- Community: confirm the 18+ minimum and no gender or age filters at launch.
- Card transaction feeds: confirm exclusion. iCloud and Yahoo mail: confirm forwarding as the route.
- Offline maps: confirm they are in scope for Release 6.
- Guest participants who can later claim their history (proposed). Default split: equal among stay members (proposed).
- Free-tier limits: active Travel Spaces and AI allowance. Paid-tier price and structure (one tier at the launch test range, or Plus and Premium).
- Company setup and brand: legal entity, app name (one-word name with Indian heritage, pending availability across app stores, domains, trademarks, company registries).
- Whether to keep the AI "question step" for Gmail sync deferred (section 5.7).

### 18.2 Verification before sign-off

Nothing below becomes a firm requirement until checked against current sources.

- Gmail restricted-scope requirements and Google's verification and security assessment
- Microsoft Graph mail scopes, and consumer versus work account differences
- Current API availability, terms, caching and image rules for each provider in section 6 (LiteAPI room types and hosted hand-off; Viator Basic Access limits; Aviasales path format; Booking.com and Agoda link patterns and tracking)
- Airline and hotel booking-retrieval APIs by carrier and chain, and the identifiers they need
- iOS limits on Wallet pass import and EventKit permissions
- Android SMS policy (only if Android is built)
- Barcode format coverage for IATA boarding passes and event tickets
- Concurrency approach for real-time itinerary editing
- Privacy-law obligations per launch market, including Qatar and India
- Legal position on gender or age filters in community posts, by market
- Identity-verification providers and costs for community
- EU AI Act timelines and obligations
- LLM prices (all figures in section 12.4 come from third-party trackers), self-hosting break-even, and Apple and Google subscription fee terms
- Tax obligations for cross-border subscriptions
- Insurance and payment licensing thresholds in each launch market
- Seller-of-record, refund and consumer-law position before any embedded booking
- Display, caching and licence terms for maps, weather, currency, visa, event and review data

---

## Supporting documents

- `docs/PRD_V3_GAP_REVIEW.md`: PRD v3 against the code, with health checks and ordered fixes
- `docs/PRD_V3_ADDENDUM_DEC2.md` and `docs/PRD_V3_ADDENDUM_DEC4.md`: the change specs merged into this document
- `docs/PROVIDER_INTEGRATION_PLAN.md` and `docs/PROVIDER_APIS.md`: provider research and plan
- `docs/AI_AGENT_AND_BUSINESS_PLAN.md`: agent design, firewall, self-host versus API, unit economics
- `docs/DESIGN_BRIEF.md`: screens still to design
