# Discover providers: cheapest setup and costs

> Which provider to use for each part of Discover, how to set each one up, and what it costs at different sizes. Companion to `DISCOVER_PLAN.md`.

**Written:** 2026-12-07 against commit 49b7c36. Prices are from public pages and partner help centres checked on this date; figures marked "unconfirmed" need checking in the provider's dashboard. No key values belong in this file: it names settings only.

## 1. The pick per area

| Area | Use | What it costs you | What it earns you |
|---|---|---|---|
| Stays | **LiteAPI** (already wired) with its free white-label booking page | Free. Search, rates and hotel details have no fee while the look-to-book ratio stays reasonable | The margin you set on each booking, paid weekly |
| Flights at launch | **Aviasales Data API via Travelpayouts** (already wired) | Free. Prices are cached (up to about a week old) | About 1.1–1.5% of the ticket, through Travelpayouts |
| Live flights (later) | **Duffel** | $0.005 per search beyond 1,500 searches per order; $3 + 1% per ticket sold; Duffel Links (their booking page) about $99 a month, unconfirmed | Your own markup on tickets sold |
| Activities | **Viator Partner API, Basic access** (already wired) | Free | About 8% of the booking, unconfirmed (4% through Awin) |
| Restaurants, gyms, coworking, sights | **Google Places API (New)** (already wired) | Free up to each SKU's monthly cap, then per 1,000 calls (section 3) | Nothing: no commission |
| Link-only providers (Booking.com, Agoda, Trip.com, Hostelworld, Airbnb) | Travelpayouts affiliate links (already wired) | Free | 4–5% on hotels where the program pays |

Ruled out:
- **Amadeus Self-Service:** shut down on 17 July 2026.
- **Travelpayouts live flight search:** needs 50,000 monthly users.
- **SerpApi or other Google Flights scrapers:** $25 for 1,000 searches, which is about five times Duffel's worst case, and they are unofficial.
- **Foursquare:** about half Google's price at volume, but ratings and photos sit in its dearer tier. Revisit only past about 10,000 monthly users.

## 2. Step-by-step setup

The API reads each setting from the Render dashboard in production and from `apps/api/.env` locally. Set the same names in both.

### 2.1 LiteAPI (stays)

1. Sign in at the LiteAPI dashboard and copy the **sandbox** key. Set it as `LITEAPI_API_KEY` in `apps/api/.env` for testing.
2. In the dashboard, open the white-label site settings. Note its booking domain and set it as `LITEAPI_BOOKING_DOMAIN`.
3. Set your margin (commission) in the dashboard. Start at 8–10% so prices stay close to the big sites.
4. Add your payout details so the weekly commission payout can reach you.
5. For production: add a card (LiteAPI requires one for the live key), copy the **production** key, and set `LITEAPI_API_KEY` in Render. The prepaid wallet is only needed if the app ever books and pays through the API itself. The white-label page takes the traveller's card. (Inferred from the docs; confirm in the dashboard.)

### 2.2 Travelpayouts / Aviasales (cached flights and affiliate links)

1. Already in use. In the Travelpayouts dashboard, check that the Aviasales program is joined, plus any hotel programs you want on the "More providers" screen.
2. Check that `TRAVELPAYOUTS_TOKEN`, `TRAVELPAYOUTS_MARKER` and `TRAVELPAYOUTS_TRS` are set in Render.
3. Add a payout method. The minimum is about $50 by PayPal; bank transfer may be higher.

### 2.3 Viator (activities)

1. In the Viator Partner dashboard, check that the account has Basic access with the **affiliate** API key. The key is already set as `VIATOR_API_KEY`.
2. Read the commission rate shown in the dashboard. If it is still 4%, ask Viator partner support about the API affiliate rate.
3. Add payout details.

### 2.4 Google Places (restaurants, gyms, coworking, sights)

1. In Google Cloud Console, open the project that owns `GOOGLE_PLACES_API_KEY`.
2. Under **APIs and services**, make sure **Places API (New)** is enabled.
3. Under **Credentials**, restrict the key to Places API (New) only. It is used from the server, so don't add app restrictions that would block Render.
4. Under **Billing > Budgets and alerts**, create a budget of $25 a month with emails at 50%, 90% and 100%.
5. Under **Quotas** for Places API (New), cap requests per day so a bug can't run up a bill. Start at 500 Text Search, 300 Place Details and 1,500 Photo requests a day, and raise the caps as usage grows.

### 2.5 Duffel (live flights, later)

Not needed for launch. When live flights are wanted:
1. Create a Duffel account. Test mode is instant and free.
2. Send me the test key, which I will name `DUFFEL_API_KEY`, and I will build against it.
3. For live: complete Duffel's business verification, decide on Duffel Links (their hosted booking page, so the app never takes payment) versus selling in the app, and set your markup.

### 2.6 One-off store costs (not Discover, for the full picture)

- Apple Developer Program: $99 a year.
- Google Play: $25 once.

## 3. Cost scenarios

### 3.1 Assumptions

Per monthly active user (MAU):
- 4 place searches (Food, Coworking, Gyms);
- 2 place detail screens, with reviews and hours;
- 15 place photos: the list loads the first photo of each card as it scrolls into view, and the detail gallery loads more on swipe;
- stay, flight and activity searches as often as they like, since those cost nothing.

Google prices used, per 1,000 calls after the free cap:

| SKU | Free each month | Price |
|---|---|---|
| Text Search Pro: name, address, photo reference, type | 5,000 | $32 |
| Place Details Enterprise + Atmosphere: rating, hours, reviews, phone, website | 1,000 | $25 |
| Place Photos | 1,000 | $7, then $5.60 past 100,000 |

Rating appears on the detail screen. Adding it to the list cards moves Text Search to Enterprise ($35, with only 1,000 free), about +$105 a month at 1,000 MAU.

### 3.2 Monthly cost

| | 100 MAU | 1,000 MAU | 10,000 MAU |
|---|---|---|---|
| LiteAPI, Aviasales, Viator, Travelpayouts links | $0 | $0 | $0 |
| Google: place searches | $0 (400) | $0 (4,000) | $1,120 (40,000) |
| Google: place details | $0 (200) | $25 (2,000) | $475 (20,000) |
| Google: photos | $4 (1,500) | $98 (15,000) | $973 (150,000) |
| **Total, launch setup** | **≈ $4** | **≈ $123** | **≈ $2,570** |
| Optional: Duffel live search (10 per MAU, flights still booked on Aviasales) | $5 | $50 | $500 |
| Optional: Duffel Links | $99 | $99 | $99 |

### 3.3 What it could earn (illustrative only)

Assumptions:
- 1% of MAU book a $300 stay a month, at an 8% margin;
- 1% book a $400 flight, at about 1.3%;
- 2% book a $90 activity, at about 8%.

| | 100 MAU | 1,000 MAU | 10,000 MAU |
|---|---|---|---|
| Stays (LiteAPI margin) | $24 | $240 | $2,400 |
| Flights (Travelpayouts) | $5 | $52 | $520 |
| Activities (Viator) | $14 | $144 | $1,440 |
| **Earned** | **≈ $43** | **≈ $436** | **≈ $4,360** |
| **Less launch-setup cost** | **≈ +$39** | **≈ +$313** | **≈ +$1,790** |

These booking rates are guesses, not data. Premium subscriptions are not counted.

### 3.4 Keeping Google cheap

Google Places is the only part that grows with use, and it earns nothing. In order of effect:
1. Ask Google only for the fields each screen shows. The list never asks for reviews or hours.
2. Load photos only for cards on screen, one photo per card, and more only when the gallery is swiped.
3. Cap place searches for free users (for example 10 a month) and make more a Premium feature. This uses the existing plan limits.
4. Keep Google's daily quotas and the budget alert in place.
5. Past about 5,000 MAU, compare Foursquare's per-call prices for the list and keep Google for the detail screen.

Google's terms don't allow storing place content beyond the place ID (and coordinates for 30 days), so search results can't be shared between users from a cache.

## 4. The $0 setup

No single provider covers everything for free. This combination does, with three trade-offs:

| Area | Free source | Trade-off |
|---|---|---|
| Stays | LiteAPI | None: free, with photos, rooms and prices |
| Flights | Aviasales Data API (cached prices and price calendar) + prefilled Aviasales link for live prices and booking (one-way, return and multi-city) | Prices shown in the app can be days old; the live price appears on Aviasales |
| Activities | Viator Basic | None |
| Places: list and details | Google Places with daily quotas set at or under the free caps, so Google refuses calls instead of billing | About 160 searches, 30 detail screens and 30 photos a day in total |
| Places: overflow | Geoapify (OpenStreetMap data, 3,000 free requests a day, commercial use allowed with attribution) | Names, address, type, often hours and website; no ratings, reviews or photos |
| Place photos past the cap | Category art or a map preview instead of a photo | Not a real photo |

Not used: the Tripadvisor Content API (its legacy version is reported to sunset in August 2026) and the Foursquare open dataset (no ratings or photos; a bulk download, not an API).

### 4.1 Place photos at scale (updated)

People open many places and swipe through many photos, so Google's per-photo price ($7 per 1,000 photos) does not scale. Two ways to show full place cards without paying per photo:

| Option | What the user sees | Cost | Catch |
|---|---|---|---|
| **Apple MapKit place card** (iOS native; MapKit JS in a web view for Android) | Apple Maps' own place card: hours, phone, website, link to Apple Maps; no photos; Apple's own thumbs-up rating in some cities (checked in the prototype, see below) | Free: 25,000 service calls and 250,000 map views a day with the Apple Developer membership you need anyway | Apple's card design, not ours; coverage outside big cities to check; needs a development build |
| **Google Places UI Kit, Place Details element** (iOS, Android and web) | Google's card with the full photo gallery, rating, reviews, hours, price level | Billed per card, not per photo: 5,000 free a month, then $5 per 1,000 | Google's card design, styled within limits; needs a development build or a web view |

The list itself comes from Geoapify (free) or Google Text Search with IDs and basic fields only. Only the place ID, name and location are stored when a place is suggested to a trip, which both terms allow.

Cost with Google UI Kit, assuming 20 place cards opened per user a month: 100 MAU $0, 1,000 MAU ≈ $75, 10,000 MAU ≈ $875. With Apple: $0 at all three, but without photos (the photo check failed).

**Prototype:** Settings → Labs → Free place photos (`apps/mobile/app/place-card-lab.tsx`, module `apps/mobile/modules/apple-place-card`) searches Apple Maps and opens Apple's card, to settle the photo and rating question on a real iPhone (iOS 18+, development build).

**Result (2026-12-07, iPhone 18 Pro simulator):** Apple's card shows **no photos**, even for a well-known Tokyo café (Blue Bottle Coffee Shibuya). The card shows the name, category, a map, opening hours, phone, website, address, and Get Directions / Open in Apple Maps buttons. Ratings appear only where Apple has its own ratings: Shibuya showed a thumbs-up score (93%, 43 ratings), while Ubud showed none. There are no written reviews. Apple's card therefore cannot be the photo source. A workable mix:

- Apple MapKit for search, map, hours and contact details (free).
- Google Places UI Kit Place Details only when the user opens a place to decide (billed per card, about $75 a month at 1,000 MAU).
- Or one Google photo per list row ($7 per 1,000 photos), with the full gallery on the Google card.

### 4.2 Free place imagery (no key, no billing)

No free source gives Google's per-place gallery (the business's own interior and food photos). The prototype instead combines free sources that cover most of what a traveller wants to see:

| Source | What it shows | Cost and terms | Tested (2026-12-07, simulator) |
|---|---|---|---|
| **Apple Look Around** (`MKLookAroundSceneRequest` + `MKLookAroundViewController`, iOS 16+) | Interactive street-level panorama at the place, in our app | Free, no key, part of MapKit | Shibuya, Blue Bottle: works, opens at Kitaya Park where the café is. Ubud: none ("Apple has no Look Around imagery here"). Coverage is mostly the US, Europe, Japan and a few other countries |
| **Wikimedia Commons geosearch** (photos taken within 150 m) | Real CC-licensed photos near the place | Free, no key; show author and licence under each photo; send a User-Agent; heavy use gets rate-limited (HTTP 429), so cache results on the server | Ubud temple (Pura Dalem Agung Padangtegal): 10 photos, all of the temple and Monkey Forest. Shibuya café: 10 street and park photos nearby. Ubud restaurant: 3, but of a different restaurant next door |
| **Business website share image** (`og:image` / `twitter:image`) | The picture the business chose for link previews | Free; it is their published image, shown with a "From example.com" credit and a link back | Ubud restaurant: found, but a logo. Blue Bottle: none |
| **Google Maps Embed API, street view mode** (web view) | Google Street View at the place | Free and unlimited, but needs a Google key and a billing account on file | Not built (no key) |
| **Photos users add** | Travellers' own photos of places on their trip | Free up to storage limits (for example Cloudflare R2: 10 GB free) | Not built |
| **Open in Google Maps** link | Google's full gallery and reviews, outside our app | Free | Not built (a plain link) |

Not free: Foursquare place photos (Premium, about $18.75 per 1,000 calls), Tripadvisor (Content API retired; the successor gives a one-time 1,000 free entities), Mapillary (free, but its terms for commercial apps are unclear).

What this means for Discover:

- **Sights, temples, beaches, parks, old streets:** Wikimedia is good and free. Cache the photo list per place on the server so each place costs Wikimedia one request ever.
- **Cafés, restaurants, gyms, coworking:** Wikimedia photos are of the street, not the business, and sometimes of a neighbour. Use them only as a "nearby" strip, never as the hero photo. Look Around (where Apple has it) is the honest "what it looks like from outside" view; the website image is worth showing only when it is not a logo (check the image's aspect ratio and size).
- **Hero image when nothing fits:** category art or a map snapshot (`MKMapSnapshotter`, free).
- The only route to the business's own photos at $0 is to send people to Google Maps. If that is not good enough, the cheapest paid step is still one Google photo per row (section 4.1).

**Prototype:** the lab screen (`apps/mobile/app/place-card-lab.tsx`, `apps/mobile/lib/free-place-photos.ts`, `lookAround` in `modules/apple-place-card`) shows all three free sources for any Apple Maps result.

### 4.3 Google photos at $0 (the place sheet)

The owner's rule: place photos must cost nothing. Wikimedia is dropped. Google's own photos (the same gallery Google Maps shows, interiors included) are used inside Google's free monthly allowance, with a hard cap on the server so the bill cannot go above $0.

**What a place sheet shows and what each part costs**

| Part | Google product | Free allowance | Our cap |
|---|---|---|---|
| Finding the place and its photo list | Text Search Pro (field mask `places.id,places.photos,…`) | 5,000 a month | 4,500 a month (`google_photo_lookups_monthly_cap`) |
| Each photo shown in the app | Place Details Photos (`/v1/{photo}/media`, `skipHttpRedirect=true`) | 1,000 a month | 900 a month (`google_photos_monthly_cap`), 4 per place (`google_photos_per_place`) |
| "Open Street View" in the app | Maps Embed API, streetview mode | Unlimited, $0 | none needed |
| Checking Street View exists first | Street View Image Metadata | Unlimited, $0 | none needed |
| "Open on Google Maps" (full gallery, reviews, directions) | Maps URLs deep link | No key, $0 | none needed |
| "More details" | Apple place card (MapKit on device) | No key, $0 | none needed |

At 4 photos a place, 900 photos cover about 225 place openings a month. When a cap is reached the sheet keeps working: it shows "See photos on Google Maps" instead of the strip, which opens the full Google gallery for free.

**How the $0 is guaranteed**

1. The server counts every billable call per calendar month (UTC) in the database (`provider_usage` table) and refuses to call Google once a cap is reached. The caps sit 10% under Google's free allowance.
2. In Google Cloud, set daily quotas as a second fence: Places API (New) "Place photo media requests per day" about 30, "SearchText requests per day" about 150. Quota enforcement lags a little, which is why the server cap is the main guard.
3. Add a budget alert at $1 on the billing account. Google requires a billing account on file even for free usage; nothing is charged while usage stays under the free allowance.
4. The key stays on the server. The phone receives only short-lived photo URLs (`googleusercontent.com`) and the author credits Google requires us to show. Photos are not stored or cached (Google's terms allow caching only the place ID).

**Keys**

- `google_places_api_key` (server): Places API (New) only.
- `google_maps_embed_key` (server, sent to the phone inside the embed URL): Maps Embed API only, restricted to that API. Embed keys are designed to be visible; restrict it so it cannot be used for anything billable.

**Flow**

1. The user searches (Apple Maps search, free) and taps a place.
2. The phone calls `GET /api/v1/places/photos?name=…&lat=…&lng=…`. The server looks the place up near the point, fetches up to 4 photo URLs, and returns them with credits, the Google place ID, a Google Maps link and (when imagery exists) a Street View embed URL.
3. The sheet shows the photo strip (tap for full screen), then three buttons: **Open Street View** (Embed in an in-app web view; falls back to Apple Look Around, then to the Google Maps pano link), **More details** (Apple place card) and **Open on Google Maps**.

When the free caps start to bind, the cheapest paid step is Google photos ($7 per 1,000), then Duffel for live flights ($0.005 per search).

## 5. Sources

- LiteAPI: [API pricing](https://docs.liteapi.travel/reference/api-pricing-usage-costs), [revenue and commission](https://docs.liteapi.travel/docs/revenue-management-and-commission), [white-label site](https://docs.liteapi.travel/docs/whitelabel-booking-site), [FAQ](https://docs.liteapi.travel/docs/faq)
- Duffel: [how pricing works](https://help.duffel.com/hc/en-gb/articles/4408067390098-How-does-pricing-work), [Links cost](https://help.duffel.com/hc/en-gb/articles/10093030907026-How-much-will-it-cost-to-use-Duffel-Links)
- Travelpayouts: [programs and rates](https://support.travelpayouts.com/hc/en-us/articles/203955763), [Aviasales program](https://travelpayouts.com/en/offers/aviasales-affiliate-program)
- Google: [Maps Platform pricing](https://developers.google.com/maps/billing-and-pricing/pricing), [Places usage and billing](https://developers.google.com/places/web-service/usage)
- Flights comparison: [flight API free tiers](https://thunderbit.com/blog/best-flight-api-with-free-tiers), [Google Flights API options](https://flightpowers.com/guides/google-flights-api)
- Activities: [Viator vs GetYourGuide affiliate programs](https://track360.io/blog/viator-getyourguide-affiliate-programs-operator-teardown-2026)
- Foursquare: [pricing](https://foursquare.com/pricing/)
- Free fallbacks: [Geoapify pricing](https://geoapify.com/pricing), [Foursquare Open Source Places](https://docs.foursquare.com/data-products/docs/fsq-places-open-source), [Tripadvisor API options](https://www.socialcrawl.dev/blog/best-tripadvisor-data-apis-2026)
- Place cards: [Apple Maps on the web (MapKit JS quotas)](https://developer.apple.com/maps/web/), [MapKit places, WWDC24](https://developer.apple.com/videos/play/wwdc2024/10097/), [Google Places UI Kit](https://developers.google.com/maps/documentation/javascript/places-ui-kit/overview), [Places SKU details](https://developers.google.com/maps/billing-and-pricing/sku-details/places)
- Free place imagery: [MKLookAroundSceneRequest](https://developer.apple.com/documentation/mapkit/mklookaroundscenerequest), [MediaWiki geosearch](https://www.mediawiki.org/wiki/Extension:GeoData), [Wikimedia User-Agent policy](https://foundation.wikimedia.org/wiki/Policy:User-Agent_policy), [Reusing Commons content](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia), [Open Graph protocol](https://ogp.me/), [Maps Embed API billing](https://developers.google.com/maps/documentation/embed/usage-and-billing), [Mapillary terms](https://www.mapillary.com/terms), [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
