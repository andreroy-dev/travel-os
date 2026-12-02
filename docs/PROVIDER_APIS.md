# Provider APIs for live decision options

Researched 2 December 2026. Travel APIs change often; several programs below closed or went partner-only in 2024 to 2026. Re-check a provider's page before signing up. Where a fact comes from a third-party source rather than the provider, it is marked "(unverified)".

## Where this plugs in

- `apps/api/app/services/providers.py` defines `ProviderAdapter.search(ListingQuery) -> list[NormalizedListing]` and a `ProviderRegistry` with nothing registered.
- `apps/api/app/services/provider_links.py` builds search links (Booking.com with an optional `aid`, Airbnb, Google Hotels) that carry no price.
- The decisions screen (`apps/mobile/app/decisions/[id].tsx`) shows `SlotOption` rows with `title`, `notes`, `estimated_cost`, `currency`, votes. It has no field for a provider, link, image or rating yet, so live listings need a small API and type change before they can show up as options.
- The PRD hands the traveller to the provider to book (PRD 2.3). That rules out APIs that only make sense if Travel OS itself sells the ticket and takes payment, unless that policy changes.

What a solo developer without a company can realistically get, in short: Viator, LiteAPI, Google Places, Foursquare, Travelpayouts (flight data) and affiliate deep links are open. Booking.com, Expedia, Hotelbeds production, Skyscanner, Kiwi and Amadeus are not.

## Stays

| Provider | Access for a solo developer | Cost / earnings | Returns | Terms that matter | India / global |
|---|---|---|---|---|---|
| **LiteAPI (Nuitee)** | Self-serve. Free account, sandbox key from the dashboard, no card needed ([docs](https://docs.liteapi.travel), [dev site](https://dev.liteapi.travel/)). | Usage-based; most calls free, some price-index endpoints $0.05 per request; commission on bookings ([pricing](https://docs.liteapi.travel/reference/api-pricing-usage-costs)). | Hotel content (images, star rating, guest rating, location) and live rates with availability and cancellation terms. | Bookings go through LiteAPI's own flow and payment; check how to hand off to a hosted booking page rather than taking cards in-app. | Global, includes India. |
| **Booking.com Demand API** | Closed to small developers. Needs Managed Affiliate Partner status, a signed contract and an account manager ([prerequisites](https://developers.booking.com/demand/docs/getting-started/prerequisites)). | Commission. | Full search, prices, availability, reviews. | Max two API keys per account. | Global. |
| **Booking.com affiliate links** | In June 2025 Booking.com dropped thousands of small direct affiliates (mostly under ~€1,000/month) and routed them to Awin / CJ ([Skift](https://skift.com/2025/05/30/why-booking-com-cut-thousands-of-affiliate-partners-and-what-comes-next/), [PhocusWire](https://www.phocuswire.com/booking-terminates-partnerships-content-creators)). | Commission via the network. | Links only, no data. | Network tracking links differ from the old `aid=` parameter that `provider_links.py` appends; check before relying on `booking_affiliate_id`. | Global. |
| **Expedia Rapid** | Must become an Expedia Group partner and pass a launch review; separate B2C/B2B rules, PCI evidence ([Rapid](https://partner.expediagroup.com/en-us/join-us/rapid-api), [B2C requirements](https://developers.expediagroup.com/rapid/setup/launch-requirements/b2c-standalone)). Not realistic without a company. | Margin / commission. | Full content and rates. | Strict fee-display and branding rules. | Global. |
| **Hotelbeds (APItude)** | Self-serve evaluation key, 50 requests/day ([docs](https://developer.hotelbeds.com/documentation)). Production needs a distribution agreement and certification ([Vervotech](https://www.vervotech.com/hub/integrations/hotelbeds-api/), unverified). | Net rates (you set the markup). | Content, rates, availability. | B2B wholesaler: you are the seller. Poor fit for the hand-off model. | Global. |
| **Agoda** | Partner portal with onboarding, IP whitelist and certification; rate limits set at onboarding ([FAQ](https://developer.pps.agoda.com/docs/faq), [certification](https://developer.agoda.com/demand/docs/best-practices-certification-process)). Affiliate links are easier. | Commission. | Search (price, availability) plus content feeds. | Refresh content daily. | Strong in Asia and India. |
| **Travelpayouts / Hotellook** | Closed. Hotellook and its API were switched off on 20 October 2025 ([FAQ](https://support.travelpayouts.com/hc/en-us/articles/29534131568530-FAQ-on-the-closure-of-Hotellook)). | n/a | n/a | n/a | n/a |
| **Google Hotels** | No public price-search API. The Travel Partner API is for hotels and OTAs sending prices into Hotel Center, allowlisted ([docs](https://developers.google.com/hotels/hotel-prices/dev-guide/api-auth)). | n/a | n/a | Keep the existing search link. | n/a |
| **Airbnb** | No public API for third parties. | n/a | n/a | Keep the existing search link. | n/a |

## Activities and tours

| Provider | Access | Cost / earnings | Returns | Terms that matter | India / global |
|---|---|---|---|---|---|
| **Viator Partner API** | Basic Access is granted on affiliate sign-up, no approval or minimums, no cost ([affiliate](https://partnerresources.viator.com/travel-commerce/affiliate/)). Full Access needs approval and certification. | Standard commission on bookings within a 30-day cookie window. | Product search (`/products/search`, `/search/freetext`), from-price, images, rating and review count, duration, product URL with tracking ([technical guide](https://partnerresources.viator.com/travel-commerce/technical-guide/)). | Basic Access cannot use the bulk `modified-since` ingestion endpoints; search endpoints must not be used to bulk-ingest. Some endpoints cited at 30 requests/min (unverified). Booking happens on viator.com, which matches the PRD. | Global, includes India. |
| **GetYourGuide Partner API** | Token issued by GetYourGuide on request, not self-serve; 130 calls/min default ([getting started](https://github.com/getyourguide/partner-api-spec/wiki/Getting-started)). Affiliate links run through Awin. | Commission, 30-day cookie ([Awin](https://ui.awin.com/merchant-profile/18925)). | Tours, prices, images, ratings, links. | Asks partners to call in real time and not scrape the API to cache it. | Global; India coverage thinner. |
| **Tiqets** | Distributor API is free after an eligibility review; affiliates can request it in the affiliate portal, some access now self-service ([API program](https://www.tiqets.com/partner-program/api-program), [blog](https://www.tiqets.com/partner-program/blog/tiqets-partner-api-affiliates/)). | Commission. | Attractions and museum tickets, prices, images. | | Mostly Europe and major cities. |
| **Headout** | Affiliate API (discovery plus hand-off to Headout checkout) and a full Partner API; sandbox available ([docs](https://partner.headout.com/docs)). | Commission. | Products, categories, cities, prices. | | Major cities; limited in India. |
| **Musement (TUI)** | Affiliate search-only integration needs a contract via business@musement.com ([docs](https://partner-api.musement.com/api/getting-started/)); also offered via Travelpayouts on request. | Commission. | Catalogue search. | | Europe-heavy. |
| **Klook** | Affiliate portal with links and widgets ([affiliate.klook.com](https://affiliate.klook.com)); API tiers described only by third parties ([adivaha](https://www.adivaha.com/klook-partner-api.html), unverified). | Commission. | Unclear for small affiliates. | | Strong in Asia, includes India. |

## Places and restaurants

| Provider | Access | Cost | Returns | Terms that matter | India / global |
|---|---|---|---|---|---|
| **Google Places API (New)** | Self-serve Google Cloud project with billing. | Per-SKU monthly free caps since March 2025: 10k Essentials, 5k Pro, 1k Enterprise; accounts on India pricing get 70k / 35k / 7k ([changes](https://developers.google.com/maps/billing-and-pricing/march-2025)). Paid rates per 1,000 calls on the [pricing sheet](https://developers.google.com/maps/billing-and-pricing/pricing). | Name, address, location, rating, review count, price level, opening hours, photos, Google Maps URL, website. Field masks decide the SKU tier. | `place_id` may be stored; lat/lng only cached up to 30 days; attribution required when shown without a Google map ([service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms)). No bookable price or availability. | Best coverage in India and globally. |
| **Foursquare Places** | Self-serve developer account. | Up to 10k free Pro-endpoint calls, then volume pricing; Premium fields (ratings, photos, hours) cost more ([pricing](https://foursquare.com/pricing/)). Pricing change reported for June 2026 (unverified). | Name, category, location; ratings, price tier, photos, hours on Premium. | Attribution required. | Global, thinner in Indian cities. |
| **Yelp Places API** | 30-day trial (5,000 calls) for evaluation only; paid plans from about $229/month (unverified, [Yelp](https://business.yelp.com/data/products/places-api/), [TechCrunch](https://techcrunch.com/2024/08/02/yelps-lack-of-transparency-around-api-charges-angers-developers)). | Expensive for a personal project. | Ratings, reviews, price tier, photos. | | Weak outside US/Europe; not useful in India. |
| **Tripadvisor Content API** | Self-serve key, card required; 5,000 free calls/month on the legacy API ([FAQ](https://tripadvisor-content-api.readme.io/reference/faq)). A newer "Terra" API with 1,000 free calls is reported to replace it ([Terra](https://docs.terra.tripadvisor.com/docs/rate-limits); sunset date unverified). | Paid beyond free tier. | Location details, rating, review count, up to a few reviews and photos, Tripadvisor link. | Strict display rules: bubble rating, logo, link back on every page. | Global, includes India. |

## Flights

| Provider | Access | Cost | Returns | Terms that matter | India / global |
|---|---|---|---|---|---|
| **Travelpayouts – Aviasales Data API** | Free account, join the Aviasales program, get a token ([requirements](https://support.travelpayouts.com/hc/en-us/articles/203956083-Requirements-for-Aviasales-data-API-access), [API](https://support.travelpayouts.com/hc/en-us/articles/203956163)). | Free; commission on bookings via the link. | Cached cheapest prices by route and date (from the last 2–7 days of user searches), airline, stops, deep link. | Prices are indicative, not live; Travelpayouts suggests caching 24 h; rate limits apply ([limits](https://support.travelpayouts.com/hc/en-us/articles/4402565416594)). Live Flight Search API needs 50k MAU. | Global; India routes covered, but data is per market. |
| **Duffel** | Self-serve sign-up, test mode at once; live mode needs business verification ([help](https://help.duffel.com/hc/en-gb/articles/360019685959-Why-do-I-have-to-provide-business-information-when-activating-my-account)). Whether an individual in India can go live is unconfirmed. | $3 per order, 1% managed content, $0.005 per search above 1,500 searches per order; zero orders counts as one ([pricing](https://duffel.com/pricing), [agreement](https://duffel.com/services-agreement)). | Live offers with exact price, fare rules, baggage. | You are the seller: booking and payment happen in your app. No outbound booking link. Search-only use pays excess-search fees. Conflicts with the hand-off model. | Global airline content. |
| **Amadeus Self-Service** | Shut down 17 July 2026; keys disabled, SDKs archived; Enterprise only ([Amadeus statement](https://amadeus.com/en/industry-messaging/statement-regarding-amadeus-for-developers-portal), [PhocusWire](https://www.phocuswire.com/amadeus-shut-down-self-service-apis-portal-developers)). | n/a | n/a | n/a | n/a |
| **Kiwi.com Tequila** | Public registration closed in 2024; partnership only (reported by [Ignav](https://ignav.com/docs/kiwi-tequila-alternative), unverified; Kiwi's own [note](https://media.kiwi.com/articles-and-interviews/better-for-business-kiwi-com-takes-a-new-approach-to-partnerships/)). | n/a | n/a | n/a | n/a |
| **Skyscanner Travel API** | Reviewed applications only; established businesses with over 100k monthly traffic ([criteria](https://skyscannerpartnersupport.zendesk.com/hc/en-us/articles/10881149122717-What-is-the-acceptance-criteria-for-the-Travel-API)). | Not per call. | Live prices and links. | No caching or redistribution. | Global. |

## Ground transport

| Provider | Access | Cost / earnings | Returns | Terms that matter | India / global |
|---|---|---|---|---|---|
| **12Go** | Affiliate sign-up for deep links and search forms; API only for sites with significant traffic ([affiliate](https://blog.12go.asia/how-much-can-i-earn-12go-affiliate/amp)). | Up to 50% of 12Go's commission; India blog cites 60 INR per seat ([India](https://blog.12go.asia/?p=68)). | Links; API returns trips, times, prices if granted. | | Covers 1,000+ Indian train and 320+ bus routes, plus South-East Asia. |
| **Omio** | Affiliate programme (deep links, widgets) via Impact / Travelpayouts; Search API case by case with traffic criteria ([affiliate](https://www.omio.co.uk/affiliate), [Travelpayouts](https://www.travelpayouts.com/en/offers/omio-affiliate-program)). | About 6% (sources vary 2–8%). | Links; API gives trains, buses, flights with prices if granted. | | Europe, US, some other markets; not India. |
| **Trainline** | Affiliate links via Partnerize; the API is a commercial B2B deal; terms forbid scraping or direct API use without written consent ([affiliates](https://www.thetrainline.com/about-us/partnerships/affiliates), [partner solutions](https://tps.thetrainline.com/)). | Commission, rate set on approval. | Links only for affiliates. | | UK and Europe. |
| **Rome2Rio** | Owned by Omio since 2019. Old docs describe a keyed Search API with a free tier ([docs](https://cms.rome2rio.com/documentation/1-4/search)); no current sign-up found. Treat as unavailable unless they reply. | Unknown. | Route options, modes, duration, rough price ranges. | | Global, includes India. |

## Recommended build order (one provider per category)

1. **Activities: Viator (Basic Access).** The only program here that gives real prices, ratings, images and a tracked booking link on the day you sign up, at no cost, and it already books on the provider's site. Best first adapter to prove the whole path (adapter, registry, API, decision option).
2. **Places / restaurants: Google Places API (New).** Self-serve, best coverage in India, generous free caps on India pricing. Gives rating, review count, price level and a Maps link, but no bookable price, so `availability` should say "not bookable" or "open now". Use tight field masks to stay on cheaper SKUs.
3. **Stays: LiteAPI.** The one self-serve hotel API with live rates and availability. Use it for search and price display; keep the Booking.com / Airbnb / Google Hotels links for comparison. Confirm a hosted hand-off page exists before building, since the PRD keeps payment off Travel OS.
4. **Flights: Travelpayouts Aviasales Data API.** Free, self-serve, returns prices and an affiliate deep link. Prices are cached and indicative, so label them "recent price, check live". Revisit Duffel only if Travel OS ever decides to sell tickets itself.
5. **Ground: no live API yet.** Add 12Go (India and Asia) and Omio (Europe) affiliate deep links to `provider_links.py`, in the same style as `stay_search_links`. Apply for 12Go API access once there is traffic.

Keep each adapter behind the existing registry, cache results per query for a short time where terms allow (not for GetYourGuide or Skyscanner), and never show a price older than the provider's limit.

## What the owner must sign up for

All of these are your own accounts; none were created during this research. Keep keys in the API's environment settings, not in the repo.

| Account | Where | What you get | Notes |
|---|---|---|---|
| Viator affiliate | [partnerresources.viator.com](https://partnerresources.viator.com/travel-commerce/affiliate/) | Partner ID and Basic Access API key | Needs a website or app description and payout details. |
| Google Cloud project with billing | [console.cloud.google.com](https://console.cloud.google.com) | Places API (New) key | Set a budget alert and restrict the key to the API server. |
| LiteAPI | [dashboard.liteapi.travel](https://dashboard.liteapi.travel) | Sandbox key, later live key | Read live-key and payout terms before going live. |
| Travelpayouts | [travelpayouts.com](https://www.travelpayouts.com) | API token and marker, Aviasales program | Also gives access to some other brands' links. |
| 12Go affiliate | affiliate@12go.asia / [12go.asia](https://12go.asia) | Affiliate ID for deep links | |
| Omio affiliate (optional) | [omio.co.uk/affiliate](https://www.omio.co.uk/affiliate) | Tracking links | |
| Booking.com via Awin or CJ (optional) | [awin.com](https://www.awin.com) | Network tracking links | Replaces the old direct `aid`. |
| Foursquare (optional fallback) | [foursquare.com/developers](https://foursquare.com/developers) | API key | Only if Google costs grow. |

## Mapping onto `NormalizedListing`

| Field | Viator | Google Places | LiteAPI | Travelpayouts flights |
|---|---|---|---|---|
| `provider` | `"viator"` | `"google_places"` | `"liteapi"` | `"aviasales"` |
| `external_id` | product code | place ID | hotel ID (+ rate/offer ID) | origin-destination-date key |
| `name` | product title | display name | hotel name | "Airline, DEL → BOM" |
| `category` | `activity` | `restaurant` / `place` | `stay` | `flight` |
| `description` | short description | editorial summary | hotel description | stops / flight number |
| `latitude`, `longitude` | from destination or meeting point (often missing) | location (cache ≤ 30 days) | hotel location | none |
| `price_amount`, `price_currency` | from-price per person | none (price level only) | total for stay or per night | lowest cached fare |
| `rating`, `rating_source` | rating / `"viator"` | rating / `"google"` | guest rating / source | none |
| `booking_url` | product URL with tracking | Google Maps URL | hand-off URL (to confirm) | Aviasales deep link with marker |
| `availability` | "available on date" from search | "not bookable" / open now | "available" / "sold out" | "recent price, not live" |
| `last_updated` | fetch time | fetch time | fetch time | `found_at` from the cache |

Fields the dataclass is missing:

- `image_url` (or a short list). Every source except flights has photos; Google photos need a separate media request and attribution.
- `review_count`. A 4.8 from 6 reviews is not a 4.8 from 6,000.
- `price_basis`: per person, per night, total stay, per seat. Without it, prices from different providers cannot be compared.
- `price_level` (Google's 1–4 scale) for places with no exact price.
- `price_is_live` or `price_observed_at`, so cached flight prices are never shown as bookable.
- `expires_at`: when the listing must be re-fetched or deleted (Google lat/lng, LiteAPI rate expiry, Viator price freshness).
- `attribution`: text or logo key the UI must show (Google, Tripadvisor, Foursquare).
- `refundable` / `cancellation_note` for stays and activities.
- `starts_at`, `ends_at`, `duration_minutes` for flights, trains and tours.
- `address` (human-readable), useful for places and stays.
- `ListingQuery` also needs a location (city or lat/lng), number of guests, and origin/destination for flights and ground.

On the app side, `SlotOption` needs at least `provider`, `external_id`, `booking_url`, `image_url`, `rating` and `review_count` (or a link to a stored listing) so a live result can be added to a decision and voted on like a hand-typed option.
