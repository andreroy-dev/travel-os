# Share cards
> Make a 1080-pixel image of a trip to post, or a public link to it (Copy link; a public page at vyago.app/c/): a Trip card (Ledger, Route Poster, Stopline) a Map sticker (Route Line, Country Fill, Compass Stamp) or a New Country card (Unlock, Passport Stamp, Tally) or a Badge for a milestone (Medal, Ladder, Headline) or a yearly Travel Wrapped (BigNumber, Spotlight, Chart; four cards each). Trip and Map cards carry up to four stats. Behind a feature flag; Trip, Map, New Country, Badge and Wrapped objects built.

## What it does (for users)
- From a trip's Memories screen, **Make a share card** opens a full-screen builder.
- The card shows the trip's title, dates and up to four stats: days, countries, cities, distance travelled, flights and nights.
- Three templates, all for a trip:
  - **Ledger:** logo and kicker at the top; title, meta line, route strip and stats stacked at the bottom. Works for any trip.
  - **Route Poster:** photo or colour at the top with the title; a paper panel below with a map of the stops joined by arcs, and the stats. It shows up to four stats in every format (Step I). Needs two or more stops with known places.
  - **Stopline:** a big day count on the left and a vertical list of stops on the right. Needs two or more stops. The stop list spacing was fixed in Step I.
- A **Trip / Map** switch (the "Card" control, shown only when the flag is on) chooses what the card is about. The app remembers the last template for each.
- Map templates (same formats and backgrounds as the Trip cards):
  - **Route Line:** the route drawn over faded land, with city dots and labels, and a stats row.
  - **Country Fill:** the visited countries filled in, with callouts for the cities.
  - **Compass Stamp:** a round stamp with the route inside and the title on the rim.
- A trip with one city frames the whole country. Route Line draws the country outline and drops the distance stat.
- Route Poster now shows faded land under its route.
- Meta lines (the line under each title) use the label colour on every template (Step I).
- **Photo shade.** On a photo background the dark layer behind the text is now as light as the photo allows. A bright photo gets a stronger shade (a sunny landscape about 0.59); a dark photo gets the 0.35 floor. Until the app has a build with the new native module, and on the web, the old fixed 0.68 shade is used. Route Poster keeps its own fixed gradient.
- **New country** (shown in the same Card control only when the trip took the person to a country for the first time): a card that celebrates that country. It uses the first unlocked country; there is no picker yet. The Stats tile is hidden for this card. Same formats and backgrounds as the other cards.
  - **Unlock:** the country's outline, "Country N" and its name, the month and year, and the first city.
  - **Passport Stamp:** a round stamp with the outline, name and date. No rarity bar.
  - **Tally:** a grid of every country visited so far, the new one last. Past about 40 countries the oldest collapse into a "+N more" tile placed first.
  - Unlock and Tally show a rarity line and bar (for example "Only 3% of travellers have been here") when the server has a rarity figure. With none, the line is hidden.
- **Badge** (shown in the same Card control only when this trip crossed a tier of a milestone; with several, the first in the order countries, continents, days abroad is used, no picker yet). The Stats tile is hidden. The title is "Share badge". Same formats and backgrounds as the other cards. If the badge fails to load the screen says "Could not load the badge card." with a "Back to trip cards" link.
  - **Medal:** the round badge, its tier and title, the month and place it was earned, and a progress bar to the next tier, drawn as value ÷ next target (25 of 50 shows half), or the line for gold.
  - **Ladder:** the three tier badges in a row, locked ones greyed, with the unlocked line and what is left to go.
  - **Headline:** a big headline such as "Gold · April 2026" with the badge and a line about where the last tier was crossed.
  - **Tiers:** countries 10 / 25 / 50 (bronze, silver, gold), days abroad 100 / 250 / 500, continents 2 / 4 / 6. A tier counts at the exact target.
  - **What counts:** countries are the ones from the New Country rules (dated, started trips; home country excluded). Continents include the home continent, so the first new continent earns bronze (2). Days abroad counts each calendar day of a dated, started trip once, up to today; days in the home country are skipped; drafts and future trips are ignored.
  - **BadgeArt:** one drawn rosette (rings, ticks, three tier diamonds, the number and its label, a small glyph for the kind) in bronze, silver or gold metal. Locked tiers use greyed metals at low opacity.
- **Travel Wrapped** (a year in travel, not tied to one trip). Opened from a **{year} Wrapped** row on Profile (flag only), not from a trip. The row and the Wrapped screen show only from 1 November to 31 December (`wrappedAvailable` in `features/shareCards/wrapped.ts`). Outside those dates the row is hidden, the Share hub leaves Wrapped out and the Wrapped route redirects to Home. The screen is titled "Share Wrapped". It has a **Wrapped card** control (Card 1 to Card 4), a template carousel and the usual format and background controls; the stats and object pickers are hidden. If the year has nothing to show the screen says "No {year} Wrapped yet. It needs at least one confirmed trip that year." with a Close link.
  - **Four cards per template:** card 1 is countries and cities (with days away), card 2 the top destination, card 3 the busiest month, card 4 the travel personality. Every card ends with a "{YEAR} WRAPPED" footer and four dashes (the current card is lit).
  - **BigNumber:** a huge fact in the foreground colour with accent words under it (for example "11 countries", "Japan", "April", "The Slow / Explorer").
  - **Spotlight:** a small label over one very large fact (the fact drops from 320 to 190 px when longer than 6 characters). The personality name drops "The" here. The year and the fact are sized to fit on every platform, and do not overlap at 1×1 (Step I).
  - **Chart:** card 1 a dot count (one big dot per country, small dots per city), card 2 a bar list of days per country, card 3 a 12-month histogram of days away, card 4 three trait tracks (Pace Fast to Slow, Getting around Fly-first to Rail-first, Days out Late starts to Early starts) with a knob. The chart gets a "{year} Wrapped" label, and its highlights are teal on paper (Step I).
  - **Personality:** The Slow Explorer, The City Hopper, The Weekender, The Long Hauler, The Rail Romantic or the fallback The Curious Traveller, with a line of two facts.
  - **Save all 4:** a button that saves the four cards of the current template to Photos in order. Sharing stays per card (one share sheet at a time).
- Three formats: 9:16 (1080 × 1920, for stories), 4:5 (1080 × 1350) and 1:1 (1080 × 1080).
- Four background kinds:
  - **Colour:** teal, night or paper.
  - **Photo:** a photo from the phone's library. Dark text sits on a shade over the photo.
  - **Clear:** a transparent sticker (PNG). A **Dark ink** switch turns the text dark for light photos. The Vyago wordmark is an SVG path with a soft shadow on clear stickers, so it reads on a photo (Step I).
- Stats can be switched on and off. A fifth stat is refused, so there are never more than four. Zero values, and counts of exactly 1 for countries or cities, are never shown.
- The share row, in this order: **Share** · **Copy sticker** · **Instagram Stories** · **Save to Photos** · **Copy link**. The filled (mint) button is Copy sticker on Clear, Instagram Stories on photo and colour, and Share when Instagram is hidden. Copy link is hidden on web and when the flag is off.
- **Share** now sends a public link with the image. The message is "See my trip on Vyago: {link}" for Trip and Map cards, and "See it on Vyago: {link}" for the others. The app waits up to 8 seconds for the link. If the link is not ready in time, or fails, the image is shared alone.
- **Copy link** creates the public link (or reuses it) and copies it. The toast says "Link copied". If the person has made too many links, the toast says "You've made a lot of links. Try again in an hour."
- **Shared links** (Settings › Privacy › Shared links, flag only) lists the person's public links with a thumbnail and title. **Stop sharing** asks first, then revokes the link. The toast says "Link stopped". The list has empty, loading and error states and pulls to refresh.
- **Share** opens the phone's share sheet. **Save to Photos** saves the image to the camera roll.
- **Copy sticker** copies the Clear (transparent PNG) version of the current template to the clipboard, whatever the background. For a photo or colour card the Clear version is drawn offscreen first. The toast says "Sticker copied. Open your Story and paste it on any photo." If the phone can't copy images, the toast says "Your phone can't copy images. Share it instead." and the share sheet opens. Not on web.
- **Instagram Stories** opens Instagram's Story composer. Photo and colour cards go in as the Story background. Clear cards go in as a sticker over a dark green background (top #0E3B35, bottom #0F1A18). The button shows only on a phone when the Meta app id is set, Instagram is installed and the build includes the native module. Not on web.
- If any of the four actions fails, the toast says "Couldn't make the image. Try again." with a Retry link for 5 seconds. Only the tapped button spins.
- A trip with one city gets a "Short trip, fewer stats" notice that suggests adding a photo. A trip without confirmed dates gets a notice and shows a small "Draft" tag on the card.
- The app remembers the last template, format and background, and the stat choices for each trip.

## Public share links
- **Copy link** and **Share** make a public page for the card at `https://vyago.app/c/{shareId}`. The page shows the card image, a title and the person's first name only (or "A Vyago traveller" when there is no name). It has an OG image for link previews, a "Make yours" button and a view count. The button goes through `/c/{shareId}/make`, which counts the click before it redirects.
- One link per person and card design. Making the same card again reuses the link and replaces its image.
- Each link is a random 10-character id. It is not guessable from the trip.
- **Revoke:** the person can stop a link from the Shared links screen. A revoked link returns "gone" (410) and its images are deleted. An unknown id returns 404.
- **Links end when the trip ends.** A link is revoked (and its images deleted) when the trip is archived or deleted (in this app, deleting a trip archives it), when the trip is merged into another, and when the person deletes their account. Archiving a finished trip from the trip-limit sheet also stops its links. Removing a member or leaving a trip also revokes that person's links for the trip and deletes their images.
- **Data export** includes the person's links.
- **Public page:** server-rendered HTML with no script. It is `noindex`, sends `Referrer-Policy: no-referrer` and a strict Content Security Policy. Only an allowlist of fields is sent. No hotel, address, flight, booking or precise place. Stats you have hidden stay off both the public page and the image.
- **OG image:** 1200 × 630 PNG, drawn on the server with Pillow from the card image.
- **Rate limits** are kept in memory, per process. Creating links is limited per person per hour. Public page and image requests are limited per IP per minute. Behind the website Worker, the per-IP limit sees Cloudflare's address, not the visitor's.
- **Known gaps:** browser and CDN caches may keep an image for up to 5 minutes after a link is revoked. The public page is not tested on Cloudflare yet, and the website Worker deploys on a push to `main` (see [Configuration and operations](../configuration-and-operations.md#runbook-website-vyagoapp-on-cloudflare)). Rate limits reset when the API restarts.

## Privacy
- A card shows a trip down to city and country. It never shows a hotel, an address, a flight number, a booking reference, a seat, a time of day or a precise place.
- The screen has a privacy line: "Country and city only. No hotels, addresses or exact places." Tapping it explains what is on the card.
- The server sends only an allowlist of fields. Each field is copied one by one. No database row is passed on.
- The map uses public city centres (rounded to 2 decimals). They are used only to draw the route and are never printed on the card.
- Photos are picked with EXIF turned off, then re-encoded to a fresh JPEG, which writes no metadata. The long edge is capped at 2160 px. So GPS and camera details never reach the card (`photoPrivacy.ts`, Step I).
- Exported file names are generic, such as `vyago-trip-ledger-9x16.jpg`. They never carry the trip title, a city or a date. Wrapped files add the card number: `vyago-wrapped-bignumber-card1-9x16.jpg`.
- Wrapped sends only counts, country names and codes, days per month, a personality and up to four photo ids. No city names, hotels, addresses, flight numbers, times or coordinates. The photo ids are the person's own Memories photos only, never another member's, and the app does not load them as a background by itself: the person picks a photo with the picker.

## How it works
- **Server** (`apps/api/app/services/share_cards.py`): builds the card for one trip. Stops come from the trip's cities in order. Consecutive stops in the same city merge. Nights per city come from the trip's layout over its dates. Country names come from `apps/api/app/data/countries.json` (ISO codes to names). City centres are the mean of the city's airports in the bundled IATA list. Distance is the great-circle length of the route through the stops.
- **Status:** `verified` when the trip has start and end dates. Otherwise `draft`, and the days, nights and distance are 0 until dates are set.
- **Flights** counts the trip's flight bookings that are not cancelled. No flight details are sent.
- **App** (`apps/mobile/features/shareCards/`): the card is drawn with React Native views at the real export size. The preview is the same tree, scaled down. There is no second preview layout.
- **Pure rules** (`logic.ts`): title size steps down with length, number and date formats, the stat rules, the route strip (at most six codes, with a "+N" for the shortest stays), the photo shade, and export file names. No React Native imports, so Node can test them.
- **Export** (`capture.ts`): captures the card at 1080 pixels wide. JPEG at quality 0.92 for photo and colour, PNG with transparency for clear. The file is moved to the cache under its generic name.
- **Save** asks for add-only photo access on iOS. If the person refuses, nothing is saved.
- **Map data:** `GET /api/v1/share-cards/map/{space_id}` gives the cities (name, country code, public centre) and countries. The app then fetches the outlines of those countries from `GET /api/v1/geo/countries` and caches them (memory and AsyncStorage, key prefix `share:geo:v1:`). The world land layer (110m, 76 KB) is bundled in the app.
- **Projection:** `d3-geo` (pure JavaScript) fits the route into the card (`geo/projection.ts`). Framing and callout placement use each country's mainland (polygons at least 5% of its largest part), so far islands such as the Azores or Madeira do not push a one-city map off to the edge. Drawing still uses the full outline.
- **New Country card:** `GET /api/v1/share-cards/new-country/{code}` returns the country, which country number it is for the person (`ordinal`), the month and year of the first visit, the first city, a rarity percent, and the codes of all countries visited. The share screen first asks `GET /api/v1/share-cards/trip/{space_id}/new-countries` which countries this trip unlocked; the **New country** option shows only if there is at least one.
- **What counts as a visit:** a trip with both dates and a start date on or before today, owned or joined (trip member). Drafts and future trips never unlock a country. The person's saved home country is excluded; if none is saved, nothing is excluded. The first-visit date is the city's arrival date when set, otherwise the trip start. The first city is the first stored city of that trip in that country.
- **Rarity:** the share of active travellers who have been to the country, rounded down, at least 1. An active traveller has a dated, started trip with a non-home country in the last 730 days. Below 1,000 active travellers the field is null and the card hides the rarity line, so early numbers are never shown from a tiny sample.
- **Country shapes** (`geo/countryShapes.ts`): outlines come from the same endpoint as Country Fill. Countries with far islands (France, Portugal, the United States, Norway and others) are framed on their mainland with a per-country box and the projection is clipped to it; other countries use the bounds of polygons at least 5% of the largest. The file also holds short names, ordinal suffixes, name fitting, the rarity copy and the Tally layout. Name widths use per-letter widths measured from the Archivo font. `fitName` tries the full name on one line, then two, then the short name, and shrinks the text rather than cutting it off (Step I). Number widths still use a character-width estimate.
- **Badge card:** `GET /api/v1/share-cards/milestone/{kind}` (`kind` is `countries`, `continents` or `daysAbroad`) returns the person's highest earned tier, the value, the next target (null after gold), the month and place it was earned, and the tiers earned so far. The share screen first asks `GET /api/v1/share-cards/trip/{space_id}/milestones` which kinds had their highest tier crossed on this trip; **Badge** shows only if there is at least one. A person with no tier yet for that kind gets 404, not a locked card.
- **Where a tier was crossed:** the server walks the person's counted trips in date order and finds the trip, month and place where the running count first reached the current tier. The place is a country name (countries), a continent name (continents) or a city (days abroad). Never a hotel, address or coordinate. Continents come from a table that maps every code in `countries.json` to one of seven continents.
- **Wrapped card:** `GET /api/v1/share-cards/wrapped/{year}` returns `year`, `countries`, `cities`, `daysAway`, `trips`, `topDestinations` (up to five, each `countryCode`, `countryName`, `days`), `daysPerMonth` (12 numbers), `personality` (`name`, `line`, three `traits` with `label`, `value`, `position` 0 to 1) and `photos` (`totals`, `topDestination`, `busiestMonth`, `personality`; each a Memories photo id or null). It is 404 for the current year before 1 November, for a future year, for a year before 2000 and for a year with no counted trip. Past years are open all year.
- **What counts in Wrapped:** only dated trips that have started; drafts, undated and future trips never count. Days are split by date, so a trip over New Year counts only its days inside the year. Days in the home country are left out (if no home country is saved, nothing is excluded). A day counts once even when trips overlap. Countries and cities are those of the counted days; cities are merged by name and country.
- **Personality rules, in order** (first match wins; `nightsPerCity` is nights per city stay over counted days): Slow Explorer at 3 or more nights per city; City Hopper under 1.8 nights per city with 6 or more cities; Weekender with 3 or more trips of 3 days or less; Long Hauler when the average distance per trip is 8,000 km or more (great-circle length through public city centres, no home leg); Rail Romantic when rail is at least 60% of transport legs (flight, train, bus and ferry bookings that are not cancelled); otherwise Curious Traveller.
- **Trait positions:** Pace maps 1 night per city to 0 and 4 or more to 1. Getting around is the rail share of rail plus flights (0.5 with none). Days out is the share of bookings starting before 10:00 local time (0.5 with none). A value of 0.6 or more reads the high end, 0.4 or less the low end, between is "Steady" or "Mixed".
- **Wrapped photos:** photos come from the person's own Memories on the counted trips. `totals` is the earliest photo of the trip with the most days, `topDestination` the earliest photo taken in the top country, `busiestMonth` the earliest photo in the busiest month, and `personality` the year's latest photo (no view counts exist).
- **Fonts** load only on the share screen (`useCardFonts`), so app start-up does not change.
- **Photo shade (adaptive scrim, spec 7):** `CardFrame` calls `useScrimAlpha(photoUri, { format, zone })` for photo backgrounds and passes the result to `Scrim` (an explicit `scrim` prop still wins). The hook returns 0.68 (`SCRIM_FALLBACK`) at once, then the measured value. Measuring is in `scrimSampler.ts`: the photo is downscaled to 270 pixels wide with expo-image-manipulator, decoded by `@shopify/react-native-skia` (`readPixels`, RGBA) and passed to the pure rules in `logic.ts`. `coverZoneRect` works out the text zone on the downscaled copy with the same cover-crop as `contentFit="cover"`; `brightestInRgba` takes the 95th-percentile pixel by WCAG luminance; `scrimAlpha` picks the smallest alpha, in steps of 0.01, at which the label colour #D5E3DE keeps 4.5:1 and white keeps 3:1 over that pixel, never below the 0.35 floor; `scrimAlphaFromPixels` returns 0.68 on bad input. Results are cached for the session per photo, format and zone (`scrimKey`), with in-flight de-duplication, and recomputed when the photo, format or zone change. Export never waits on the measurement: it captures whatever shade is showing. `scrimSampler.web.ts` is a stub that returns null, so Skia stays out of the web bundle. Skia is loaded lazily inside a guard (the same pattern as `lib/billing.ts`), so a build without the native module keeps the 0.68 fallback and nothing crashes.
- **Route Poster** is not adaptive: it keeps its own photo gradient (0.42 at the top to 0.72 at the bottom of the photo box), as in its design.

## Entry points
All entry points are behind the `SHARE_CARDS` flag. With the flag off, none is shown and every share route redirects to Home.
- **Profile › Share** opens the Share hub at `/share-card`. It lists the trips that can become a card (newest first, up to 8, archived trips left out), the countries for New Country cards, the badges and, from 1 November to 31 December only, the Wrapped years (up to 5). Drafts are marked "Draft". A trip with cities but no destination name is listed too (`has_cities` on the trip response, 2026-12-22).
- **Trip overflow menu › Share trip** opens `/share-card/{id}?entry=trip_menu`. It shows only when the trip has a city stop or a destination.
- **After-trip prompt.** On a trip's After view, "Your {title} card is ready" shows for a trip that ended 1 to 14 days ago. It shows once per trip. Opening it or dismissing it hides it for good. The phone stores this under `share:ended-prompt:{tripId}`.
- **Memories › Make a share card** opens `/share-card/{id}?entry=memories`.
- **Profile › {year} Wrapped** (1 November to 31 December only) opens `/share-card/wrapped/{year}?entry=profile_wrapped`.
- **Hub rows** open `/share-card/country/{code}` (New Country) and `/share-card/badge/{kind}` (Badge) with `entry=profile`.
- The trip Cover's "Share this trip" button still opens Memories.
- Not built: a Share button on the new-country unlock toast, and Profile › Badges › badge › Share. The hub's badge rows stand in for the second.

## States
- **Hub, no trips:** "Your first card is one trip away." Two buttons: **Add a past trip** (`/new-space`) and **Import from email** (`/gmail`).
- **Hub, draft trips:** marked "Draft" with the line "Draft · confirm the dates for a clean card".
- **Hub, locked badges:** greyed and not tappable. Each shows its first target (for example "Locked · 10 countries"). When any badge is locked, a note says the home country doesn't count toward countries.
- **Share screen, draft trip:** a note with a **Confirm trip** button.
- **Share screen, offline:** "You're offline. Your card will be here when you're back." with **Retry** and **Close**.
- Other load failures keep their own text, as before.

## Accessibility
- The card preview is labelled with the same alt text the share links use (`altText.ts`).
- The template carousel is one adjustable control, announced as "Template, {name}, {n} of {total}".
- Colour swatches, formats and backgrounds are radio groups.
- The Dark ink and stats switches announce on or off.
- The main buttons and the prompt's dismiss control are at least 44 pt.
- Text scales with the phone's text size setting. Toasts are announced.
- Reduce Motion is read live. With it on, the card does not scale in and the carousel does not scroll with an animation.
- Known gap: modal sheets still slide, not fade, with Reduce Motion on.

## Analytics
The app queues share events and sends them in batches. A batch goes out 1.5 seconds after the last event, with up to 20 events per request, to `POST /api/v1/share-cards/events`. The client never throws. Nothing is sent when the flag is off or no one is signed in. A failed send is dropped. There is no third-party analytics service. The code is in `features/shareCards/analytics.ts` and `analyticsLogic.ts`, which mirror the server's allowlist.

Events the app sends (signed-in users, flag on):

| Event | Sent when | Properties |
|---|---|---|
| `share_screen_opened` | The builder opens | `object`, `entry_point` |
| `share_template_changed` | A template is picked | `object`, `template` |
| `share_format_changed` | A format is picked | `value` |
| `share_background_changed` | A background is picked | `value` |
| `share_stats_changed` | A stat switch changes | `stats_on` (list) |
| `share_photo_changed` | A photo is picked | `source` |
| `share_action` | A share row button is used | `action`, `object`, `template`, `format`, `background` |

Events the server writes itself: `share_link_created`, `share_link_revoked`, `web_card_viewed` and `web_make_yours_clicked`. Each has only `object`.

Allowed values:
- `object`: `trip`, `map`, `new_country`, `milestone`, `wrapped`.
- `entry_point`: `trip_menu`, `trip_ended`, `memories`, `profile`, `profile_wrapped`, `other`.
- `template`: `ledger`, `routePoster`, `stopline`, `routeLine`, `countryFill`, `compassStamp`, `unlock`, `passportStamp`, `tally`, `medal`, `ladder`, `headline`, `bigNumber`, `spotlight`, `chart`.
- `value` (format): `9x16`, `4x5`, `1x1`. `value` (background): `photo`, `teal`, `night`, `paper`, `clear`.
- `stats_on`: `days`, `countries`, `cities`, `distance`, `flights`, `nights`.
- `source`: `trip`, `library`, `colour`.
- `action`: `share`, `sticker`, `instagram`, `save`, `link`, `save_all`.

Unknown events are rejected. Unknown property values are dropped. Each accepted event becomes one `share_event` log line on the `travel_os` logger. Nothing is stored in a table.

**Never recorded:** trip titles, place names, dates, image URLs and free text. Values are short fixed names, numbers or booleans only. Anything else is dropped before the line is written.

## Screens and components
- `apps/mobile/app/share-card/[id].tsx`: the full-screen route. Redirects to Home when the flag is off or the trip id is missing.
- `apps/mobile/features/shareCards/screen/ShareScreen.tsx`: the builder. Trip / Map / New country / Badge switch (flag only; New country appears only when the trip unlocked a country and Badge only when it crossed a tier; Map mode loads the map data, then the outlines, and on failure offers "Back to trip cards"), template carousel, format, background (colour swatches, photo, clear), Dark ink switch, photo picker, stats sheet, privacy line and explainer, draft and short-trip notices, and the share row (Share, Copy sticker, Instagram Stories, Save to Photos).
- `apps/mobile/features/shareCards/shareActions.ts`: pure rules for the share row (which buttons show, the order, the filled button), the Copy sticker offscreen rule, the Story payload and the toast copy. No React Native imports.
- `apps/mobile/features/shareCards/shareNative.ts`: native clipboard copy (expo-clipboard) and Instagram Stories (react-native-share). Both modules load lazily and guarded, so Expo Go and older builds don't crash. `shareNative.web.ts` is the web stub.
- `apps/mobile/features/shareCards/templates/trip/`: `Ledger.tsx`, `RoutePoster.tsx`, `Stopline.tsx` and `common.tsx` (shared stat and route-strip parts). The list is in `templates/registry.tsx`.
- `apps/mobile/features/shareCards/parts/index.tsx`: slots, logo, kicker, title, meta, stat, shade, the card frame, and `Pill` and `RarityLine` (New Country).
- `apps/mobile/features/shareCards/theme.ts` and `tokens.ts`: colours, sizes, safe areas and font names. Cards use only these values.
- `apps/mobile/features/shareCards/maps.ts`: Mercator projection of the stops and the arc path for Route Poster (and `stopsTransform` for the faded land under it).
- `apps/mobile/features/shareCards/geo/`: `projection.ts` (d3-geo fit and mainland framing), `useMapGeometry.ts` (outline loading and caching), `FadedLand.tsx` (land layer), `countries.ts`, `fixtureCountries.json` (lab outlines) and `land-110m.json`.
- `apps/mobile/features/shareCards/templates/map/`: `RouteLine.tsx`, `CountryFill.tsx`, `CompassStamp.tsx` and `common.tsx`. Registered as `MAP_TEMPLATES` in `templates/registry.tsx`.
- `apps/mobile/features/shareCards/templates/country/`: `Unlock.tsx`, `PassportStamp.tsx`, `Tally.tsx` and `common.tsx`. Registered as `NEW_COUNTRY_TEMPLATES` (`TEMPLATES.newCountry`) in `templates/registry.tsx`.
- `apps/mobile/features/shareCards/templates/milestone/`: `BadgeArt.tsx` (the shared SVG badge), `common.tsx`, `Medal.tsx`, `Ladder.tsx` and `Headline.tsx`. Registered as `MILESTONE_TEMPLATES` (`TEMPLATES.milestone`, object `badge`) in `templates/registry.tsx`.
- `apps/mobile/features/shareCards/milestones.ts` (pure tier logic and copy; no React Native imports) and `milestoneFixtures.ts` (three lab fixtures).
- `apps/mobile/features/shareCards/templates/wrapped/`: `BigNumber.tsx`, `Spotlight.tsx`, `Chart.tsx` and `common.tsx` (footer, dashes). Registered as `WRAPPED_TEMPLATES` (`TEMPLATES.wrapped`) in `templates/registry.tsx`. Templates take an optional `card` (0 to 3) in their props (`WrappedCard`).
- `apps/mobile/features/shareCards/wrapped.ts` (pure: card copy, chart scaling, busiest month, `wrappedYearFor`, `wrappedExportId`, trait end labels; no React Native imports), `wrapped.test.mjs` (10 tests) and `wrappedFixtures.ts` (the spec 19 sample year, 2026).
- `apps/mobile/features/shareCards/linkLogic.ts` (pure link rules: metadata, cache key, share message, toasts) and `links.ts` (the API calls: create, list, revoke, and a session cache).
- `apps/mobile/app/privacy/shared-links.tsx`: the Shared links screen (Settings › Privacy › Shared links). See [Mobile app](../mobile-app.md).
- `apps/mobile/app/share-card/wrapped/[year].tsx`: the Wrapped route. Redirects to Home when the flag is off or the year is not a whole number from 2000 to 2100.
- `apps/mobile/app/(tabs)/profile.tsx`: a flag-gated **{year} Wrapped** row ("Your year in travel") in its own group after "Language, time zone and details". The Subscription group is untouched.
- `apps/mobile/features/shareCards/geo/countryShapes.ts`, `geo/fixtureVisited.json` (25 simplified outlines, about 66 KB, for the lab) and `countryFixtures.ts`: sample New Country data.
- `apps/mobile/features/shareCards/mapFixtures.ts`: sample Map data (Lisbon to Tokyo, and Porto) for the lab.
- `apps/mobile/features/shareCards/fixtures.ts`: three sample trips from the spec (section 19), used by the lab.
- `apps/mobile/app/share-card-lab.tsx`: the dev-only lab at `/share-card-lab`. Has a trip / map / new country / milestone / wrapped toggle (Wrapped shows the 2026 fixture with a Card 1 to Card 4 toggle; New country fixtures: Japan as country 25, and Bosnia as country 41 with a long name, a "+N more" tile and no rarity; milestone fixtures: countries silver, continents silver and days abroad gold) and shows every template of the chosen object in every format for the sample data. Needs no sign-in. Outside dev builds it redirects to the tabs.
- `apps/mobile/app/memories/[id].tsx`: the **Make a share card** button, shown only when the flag is on.
- `apps/mobile/app/_layout.tsx`: the `share-card/[id]` route (full-screen modal, no header) and the lab route inside the signed-out gate. Also `share-card/badge/[kind]` and `share-card/country/[code]` (full-screen modals) and `share-card/index` (titled "Share").
- `apps/mobile/app/share-card/index.tsx`: the Share hub at `/share-card` (Step H). Redirects to Home when the flag is off.
- `apps/mobile/app/share-card/badge/[kind].tsx` and `apps/mobile/app/share-card/country/[code].tsx`: the Badge and New Country routes opened from the hub. Redirect to Home when the flag is off or the parameter is not valid.
- `apps/mobile/features/shareCards/analytics.ts`, `analyticsLogic.ts`: the event queue, batches and allowlist mirror. `altText.ts`: the alt text for the preview. `entryLogic.ts`: entry point rules (trip menu, after-trip prompt, hub lists, badge rows, Wrapped years). `TripEndedPrompt.tsx`: the after-trip prompt.
- `apps/mobile/components/itinerary/TripSpace.tsx`: the **Share trip** menu item and the after-trip prompt. `apps/mobile/app/(tabs)/profile.tsx`: the **Share** row. `apps/mobile/app/memories/[id].tsx`: the Memories entry, now with `entry=memories`.

## API
- `GET /api/v1/share-cards/trip/{space_id}`: the trip card. Any trip member. A stranger and an unknown trip both get 404. Full details in [API reference](../api-reference.md#share-cards).
- `GET /api/v1/share-cards/map/{space_id}`: the map card, same access rules.
- `GET /api/v1/share-cards/new-country/{code}`: the New Country card for one country. Signed-in user; 404 if not visited, the home country, or a malformed code.
- `GET /api/v1/share-cards/trip/{space_id}/new-countries`: country codes first visited on this trip. Any trip member.
- `GET /api/v1/share-cards/milestone/{kind}`: the Badge card for `countries`, `continents` or `daysAbroad`. Signed-in user; 404 for an unknown kind or when no tier is earned yet.
- `GET /api/v1/share-cards/trip/{space_id}/milestones`: the badge kinds whose highest earned tier was crossed on this trip. Any trip member.
- `GET /api/v1/share-cards/wrapped/{year}`: the Travel Wrapped data for one year. Signed-in user; 404 for the current year before 1 November (the same window the app uses), a future year, a year before 2000 or a year with no counted trip.
- `GET /api/v1/geo/countries?codes=`: country outlines for the map and country templates.
- `POST /api/v1/share-links`: make a public link for a card (multipart: `meta` and `image`). Signed-in user. Same card reuses the link. Full details in [API reference](../api-reference.md#share-links).
- `GET /api/v1/share-links`: the person's own links, for the Shared links screen.
- `DELETE /api/v1/share-links/{shareId}`: stop sharing one link (owner only).
- `GET /api/v1/public/share-links/{shareId}` (and `/image`, `/og.png`): public data and images for a link. No sign-in.
- `GET /c/{shareId}` (and `/c/{shareId}/image`, `/c/{shareId}/og.png`) on the API: the public page. The website's `/c/*` Worker forwards these to the API. Not in the OpenAPI schema.
- `GET /api/v1/share-cards/overview`: the Share hub's data, the countries and badges. Signed-in user.
- `POST /api/v1/share-cards/events`: the analytics batch (1 to 20 events, 202). Signed-in user. Rate limited per person per minute. See Analytics above.
- `GET /c/{shareId}/make` on the API: logs `web_make_yours_clicked` and redirects (302) to the "make yours" URL. The website's `/c/*` Worker forwards it. Not in the OpenAPI schema. It needs a website redeploy.

## Settings
- `EXPO_PUBLIC_META_APP_ID`: the Meta app id for Instagram Stories. Optional. Empty hides the Instagram button. Set in the EAS environment. Name only here; see [Configuration and operations](../configuration-and-operations.md#mobile-expo_public-variables).
- `RATE_LIMIT_SHARE_EVENTS_PER_MINUTE` (default 30 batches per signed-in person per minute; `0` turns it off). See [Configuration and operations](../configuration-and-operations.md).
- `RATE_LIMIT_SHARE_LINKS_PER_HOUR` (default 30, per person), `RATE_LIMIT_PUBLIC_SHARE_PER_MINUTE` (default 120, per IP), `PUBLIC_WEB_URL` (default `https://vyago.app`), `SHARE_MAKE_YOURS_URL` (empty means the website's beta section). API settings; see [Configuration and operations](../configuration-and-operations.md#api-settings-appsapiappcoreconfigpy).

## Feature flag
- `SHARE_CARDS` in `apps/mobile/lib/flags.ts`, set from `EXPO_PUBLIC_SHARE_CARDS`.
- Unset: on in development, off in builds.
- In a build, `1`, `true` or `on` turns it on. Any other value is off.
- Off means no entry point is visible anywhere, and the route redirects to Home.
- Setup: [Configuration and operations](../configuration-and-operations.md#mobile-expo_public-variables).

## Data
- One new table for public links: `share_links` (migration `a9d4e7b1c3f6`). It holds the link id, owner, object, card settings, a hash of the card settings, the storage keys of the card and OG images, a view count and the revoke time. Cards themselves are still built on each request and are not stored. Columns: [Data model](../data-model.md#share-links-modelsshare_linkspy).
- Map geography: `apps/api/app/data/geo/countries-50m.geojson` (simplified Natural Earth 1:50m country outlines, public domain, via the `world-atlas` package, ISC licence; a README beside it records how it was built). The app's bundled land layer is the 110m set from the same source. The card is built on each request from the trip, its cities and its flight bookings.
- Fonts: five static files in `apps/mobile/assets/fonts/share/` (Archivo Condensed ExtraBold, Archivo Semi Condensed ExtraBold, Inter Medium, SemiBold and Bold).
- Saved choices on the phone (AsyncStorage): stat choices per trip (Wrapped uses the key `share:toggles:wrapped`), and the last template, format and background for each object (`share:last:trip`, `share:last:map`, and the same for the other objects). Country outlines are cached under `share:geo:v1:`. A trip's stat choices are saved only after its saved ones have been restored, and a trip with none starts from the defaults.

## Tests
- `apps/api/tests/test_share_cards.py` (13 tests in all): the tier table is inclusive at each target and every code in `countries.json` has a continent; the Wrapped card has three tests (personality rules in order; year bounds and the 1 November opening; an allowlist with a forbidden-field check, drafts, home-country and undated trips excluded, and the New Year date split); the Badge cards are allowlisted (a forbidden-field test), report where each tier was crossed, and need sign-in and trip membership. the New Country card is allowlisted (a forbidden-field test), excludes the home country, drafts and future trips, hides rarity under 1,000 active travellers and returns 404 for an unvisited or malformed code; the trip new-countries endpoint is gated by membership. The Map card is allowlisted (a forbidden-field test like the trip one) and gated by membership; the outlines endpoint checks codes (422), the 60-code limit, sign-in and cache headers. The trip tests: the route distance matches the sample fixture; country names and city centres; the card is allowlisted (no hotel, booking, seat, flight number or time values, and no precise coordinates outside the stops); access is by membership, and an undated trip is marked draft.
- `apps/api/tests/test_share_links.py` (13 tests): link creation and reuse, image checks (size, type, unreadable, cut off), rate limit, the public page and JSON allowlist (forbidden-field check), 410 after revoke and 404 for unknown ids, view counts, owner-only revoke, and revoke on trip archive, delete, merge and account deletion. The API suite is 459 tests (453 before Step H).
- `apps/api/tests/test_share_events.py` (5 tests, Step H): the allowlist is clean (no free text, titles or dates); the events endpoint needs sign-in, rejects unknown events and strips bad properties; the rate limit is per person; server events never raise and log only `object`; the overview lists countries and badges.
- `apps/mobile/features/shareCards/altText.test.mjs` (3 tests), `entryLogic.test.mjs` (6 tests) and `analyticsLogic.test.mjs` (5 tests), all new in Step H.
- `apps/mobile/features/shareCards/linkLogic.test.mjs` (8 tests): the link metadata, the cache key, the share message per object, the 429 toast, and the stop-sharing copy.
- `apps/mobile/features/shareCards/shareActions.test.mjs` (7 tests, with the Copy link rule): the share row order and the buttons on a ready phone, Instagram hidden without an app id, on web or when not installed, the app id trim, the filled button per background, the Copy sticker offscreen rule and the Story payload per background. `npm test` in `apps/mobile` now runs 107 tests (93 before Step H), and 114 after Step I (new `photoPrivacy.test.mjs`, more cases in `countryShapes`, `milestones` and `wrapped`).
- `apps/mobile/features/shareCards/logic.test.mjs` (15 tests; the four new ones cover the cover-crop zone, the 95th-percentile pixel, the alpha from pixels with its fallback, and the cache key) and `projection.test.mjs`, `countryShapes.test.mjs` (6 tests: mainland framing, ordinals, name fit, rarity copy, tally layout) and `milestones.test.mjs` (6 tests: inclusive tier targets, number size by digit count, Medal and Ladder copy, greyscale for locked tiers, Headline meta and ladder steps); run by `npm test` in `apps/mobile` with `node --test` (`wrapped.test.mjs` adds 10: busiest month and ties, days in month, the Profile year, bar and histogram scaling, footer dashes, BigNumber and Spotlight copy, chart titles and trait tracks, export file names with no personal data, dot count scale): title fit, date ranges, default stats and meta line, the fifth-stat refusal and swap, one-city trips, route strip codes and the 6-code cap, the photo shade's contrast limits, the 95th-percentile brightest pixel, export file names, and the route map fit.
- Sample shades (spec 7, board 1.3), measured from the design kit's landscape and portrait photos at 9:16 with the Ledger zone and used as test inputs: landscape 95th-percentile pixel luminance about 0.62, shade 0.59; portrait about 0.12, shade 0.35 (the floor). At 4:5 they are 0.58 and 0.35, at 1:1 0.57 and 0.35.
- Golden image comparison: the scripts are run by hand, not in `npm test`. See Testing and QA.

## Testing and QA
Step I (775f7f6) added the golden comparison scripts and the QA results below. Four layers cover the feature: unit tests, the golden comparison, the acceptance checklist (spec section 17) and phone checks.

### Unit tests
`npm test` in `apps/mobile` runs 114 tests. They cover the pure rules only: titles, stats, shade contrast, export names, tiers and photo privacy. The API tests are separate (`apps/api/tests/`).

### Golden comparison
Two scripts in `apps/mobile/scripts/`. They are not part of `npm test`. They need macOS (`sips` reads the JPEG design exports) and Google Chrome.
- `share-card-capture.mjs` drives headless Chrome through the dev lab (`/share-card-lab`) and saves each card as a full-size PNG, named after the design export it matches. It captures only the combinations that exist in the export folder. Options include `--chrome` and `--only`.
- `share-card-golden.mjs` compares each screenshot with the export of the same file name. A pixel counts as different when a colour channel differs by more than 0.1. A card fails when more than 1.5% of its pixels differ. It prints a table, writes diff images with `--diff-out`, and exits 1 if any card fails.

To run, from `apps/mobile`:
1. Start the web server: `npx expo start --web --port 8084`. Restart it before each capture. A server started with `CI=1` does not pick up changes.
2. Capture: `npm run capture:share-cards -- --url http://localhost:8084/share-card-lab --expected <card exports dir> --out <screenshots dir>`
3. Compare: `npm run golden:share-cards -- --actual <screenshots dir> --expected <card exports dir> [--diff-out <diff dir>]`

The card exports are the design folder from the designs zip. It is not in the repo, so use your own local paths.

**Latest result (Step I):** 1 of 75 comparable design exports pass the 1.5% threshold. 54 exports use photo backgrounds or map slots the lab cannot show, so they are not compared. Most of the rest differ by 2% to 8%.

Main causes:
- **Spotlight** follows the spec (year in the background, centred). The design exports do not.
- **Ladder and Headline** sample wording differs from the designs.
- **Japan outline** is coarser than the design's.
- **Ledger on clear** lacks the rule lines between airport codes.
- **Passport Stamp** names fit slightly smaller than in the design.

### Acceptance checklist (spec section 17)
| Check | Result | Note |
|---|---|---|
| All 15 templates render | PASS | Lab, web |
| Golden match | FAIL | 1 of 75 (see above) |
| Long title fits | PASS | Web |
| Contrast | PASS | Unit test |
| Export types | PARTIAL | Needs a phone check |
| No private data | PASS | API tests |
| EXIF stripped | PASS | `photoPrivacy.test.mjs` |
| Max four stats | PASS | Unit tests |
| Instagram Stories, Copy sticker, Save to Photos, link previews | NEED A PHONE | See phone checks |
| Stop sharing gives 410 | PARTIAL | The public page caches for 60 s and images for 5 minutes. Check on the deployed site |
| One-city, new-user and draft cases | PARTIAL | Not fully checked. See phone checks |
| Logo at most 8% of card width | FAIL as written | The lockup is about 18% of card width, in ours and in the designs. Spec wording question |
| Flag off hides entry points | PASS by code reading | Check in a production build |

### Phone checks
Run these on a development build, on an iPhone and on Android 10 or later:
- Instagram Stories: photo and colour cards go in as the background, Clear cards as a sticker. The button is hidden when Instagram is not installed.
- Copy sticker pastes a transparent image.
- Save to Photos: the permission prompt appears, and the saved file has the expected type and size, with no GPS.
- Copy link: the link opens when signed out. After Stop sharing, the link shows "not shared any more" after about a minute.
- Link previews in iMessage, WhatsApp and Slack.
- Spotlight at 9:16: the text fits.
- Zero-trip and one-city accounts.
- Production build with `EXPO_PUBLIC_SHARE_CARDS` unset: no share entry points.

## Known differences from the designs
Checked in the web lab against the design exports:
- Route Line's stats row has no dot separators.
- City label positions are approximate. A merged Kyoto, Osaka and Nara dot is labelled "Kyoto" and overlaps the dot slightly.
- Country Fill's leader line direction is chosen by a rule, not placed by hand.
- Compass Stamp's rim separators are dots, where the design uses small marks; rim font and spacing are approximate.
- Native rendering of the rim text (`TextPath`) has not been checked on a phone.

- New Country, Tally tile outline: white at about 60% on dark and stone on paper; the design shows light mint.
- New Country, "+N more" tile is placed first so the new country stays last.
- Native rendering of the New Country cards has not been checked on a phone.

- Badge, locked tiers: react-native-svg has no CSS filter, so locked badges use computed greyscale metals at 0.32 opacity.
- Badge, Ladder: the meta line is the unlocked line, where the design lists continents (the list is not in the card data).
- Badge, Headline: the meta line is "Gold · April 2026" with "Day 500 was in Kyoto.", where the design says "Across 25 countries since 2019..." (the country count and first year are not in the card data).
- Native rendering of the Badge cards has not been checked on a phone.
- Copy sticker: the PNG is not cropped to the content box plus 40 px (spec 10.2).
- Instagram Stories: 4:5 and 1:1 cards go to Instagram as they are.
- Share actions (Copy sticker, Instagram Stories) have not been tried on a phone.
- Wrapped, trait value: Pace "Slow" at 0.25 sits nearer the Fast end of the track. The fixture is kept verbatim from the spec.
- Wrapped, traits card: the design export has no end labels; the spec has them, so they were added.
- Wrapped, Spotlight: the design shows "Slow Explorer" without "The" (kept) and a top-right "2026 WRAPPED", dropped in favour of the spec footer.
- Wrapped, BigNumber and Spotlight sizes for 4:5 and 1:1 are interpolated, because the spec gives only 9:16.
- Wrapped, Chart: the histogram's label row has a minimum height of 100 px so "April · 14 days" fits at 1:1.
- Native rendering of the Wrapped cards has not been checked on a phone.

## Known gaps (Step H)
- Modal sheets still slide, not fade, with Reduce Motion on.
- No Share button on the new-country unlock toast yet.
- No Profile › Badges › badge › Share. The hub's badge rows stand in.
- The trip Cover's "Share this trip" button still opens Memories.
- The new screens, states and share actions have not been tried on a phone.
- Analytics calls fail quietly until the API with the events route is deployed.

## Decisions
- **Wrapped days and exclusions:** days are split by date across New Year; home-country days, drafts and undated trips are excluded.
- **Wrapped personality:** decided in spec order (see How it works); Long Hauler uses the average distance between public city centres with no home leg; Rail Romantic needs rail at 60% or more of transport legs. Names carry "The".
- **Wrapped personality photo:** the latest photo, because there are no view counts.
- **Wrapped photo ids** come from the person's own Memories only and are not auto-loaded as backgrounds.
- **Save all 4, not Export all:** one button saves the four cards of the current template to Photos in order. Sharing stays per card, because four share sheets in a row is poor to use.
- **Entry point:** a Profile row, shown from 1 November to 31 December for that year's Wrapped (changed 2026-12-22 from an all-year row; the spec said "from 1 Dec").
- **Wrapped path:** `wrapped/{year}`, as in the spec 5.2.
- **Badge path and 404:** the endpoint is `milestone/{kind}`, as in the spec 5.2, not `badge/{kind}`. A kind with no tier earned returns 404, not a locked card.
- **Tier counting:** continents include the home continent; days abroad counts each calendar day once, up to today, skipping the home country. Both are code (`TIERS` in `services/share_cards.py`), not settings.
- **One badge per card:** with several milestones on one trip the entry uses the first kind (countries, continents, days abroad). A picker is not built.
- **Rarity threshold (New Country):** rarity is shown only when at least 1,000 active travellers exist (`RARITY_MIN_TRAVELLERS`); below that the API sends null and the app hides the rarity line. Active means a dated, started trip with a non-home country in the last 730 days (`ACTIVE_DAYS`). Both are code constants, not settings.
- **Path:** the endpoint is `new-country`, as in the spec.
- **Home country, drafts and future trips are excluded**, so a card never celebrates a place the person lives in or has not yet been to.
- **One country per card:** when a trip unlocks several countries, the entry uses the first. A picker is not built.
- `TemplateDef` and `TemplateProps` are generic over the data type (`TemplateDef<D>`), so Trip and Map templates share one registry, carousel and export path. `TEMPLATES` is keyed by object (`trip`, `map`).
- Land is bundled in the app; country outlines are fetched per trip and cached, not bundled (the 50m set is too large).
- **Adaptive scrim measures in the app, on a downscaled copy.** It uses Skia because the app has no other way to read pixels. It measures the photo as picked (already cleaned by the share screen), not cropped first. Route Poster keeps its fixed gradient. No settings, endpoints or migrations.
- No new setting and no new native package: `d3-geo` is plain JavaScript and `react-native-svg` is already in the build.

## Not built yet
Remaining work is listed for the next agent in [docs/HANDOFF-share-cards.md](../../HANDOFF-share-cards.md), section "Left to do":
- A country picker when one trip unlocks several countries.
- A picker for when one trip crosses several milestones (the Badge entry uses the first).
- Share button on the new-country unlock toast, and Profile › Badges › badge › Share (the hub's badge rows stand in).
- Golden comparison in CI (the scripts exist and are run by hand).
- Turning the flag on for builds.

## History
- 775f7f6 (2026-12-21), Step I: golden comparison scripts and QA results; rendering fixes (country names, Vyago wordmark, Stopline, Chart, Route Poster stats, Medal progress, meta colour, Spotlight fit); `photoPrivacy.ts` for photos. `npm test` 114. No new native build.
- bf3f2ab (2026-12-21), Step H: entry points (Profile Share hub, trip menu Share trip, after-trip prompt, hub rows), states (no trips, draft, locked badges, offline), accessibility, analytics batches and the events endpoint, the overview endpoint, the `/make` redirect, the events rate limit. Needs a website redeploy for `/make`.
- 33023bf (2026-12-21), Share links (step G): `share_links` table and migration `a9d4e7b1c3f6`; the share, copy-link and stop endpoints; the public page `/c/{shareId}` with OG image; Worker in `workers/site/` for `/c/*`; Copy link in the share row; the Shared links screen; account and trip revoke rules; export. Needs a website deploy (the `/c/*` Worker). No new native build.
- fd77284 (2026-12-21), Share actions: Copy sticker (expo-clipboard) and Instagram Stories (react-native-share ^12.3.1); `shareActions.ts`, `shareNative.ts`, `shareNative.web.ts`; `plugins/withInstagramQueries.js`; iOS URL schemes and the Android package query. Needs a new development build.
- 222f32f (2026-12-21), Adaptive scrim: per-photo shade from the 95th-percentile luminance of the text zone, `@shopify/react-native-skia` 2.14.0 (needs a new development build), `scrimSampler`, `useScrimAlpha`, session cache.
- 093eed1 (2026-12-21), Travel Wrapped: BigNumber, Spotlight and Chart (four cards each), one endpoint, the Wrapped route, a flag-gated Profile row, Card 1 to 4 control and Save all 4.
- 2f5810c (2026-12-21), Milestones and badge art: Medal, Ladder and Headline, `BadgeArt`, two endpoints, tier rules, the flag-gated Badge option on the share screen.
- db5a977 (2026-12-21), New Country: Unlock, Passport Stamp and Tally, two endpoints, rarity, the flag-gated option on the share screen, `Pill` and `RarityLine`.
- 2889c6b (2026-12-21), Maps and Map Sticker: Route Line, Country Fill and Compass Stamp, the Trip / Map switch, faded land under Route Poster, the two new endpoints.
- d1cc6d9 (2026-12-21): first build. Trip card: Ledger, Route Poster and Stopline; the share screen; the API endpoint; the dev lab.

## Related
[Memories](memories.md), [Map](map.md), [Bookings](bookings.md), [Trip cities](trip-cities.md), [Trip members and roles](trip-members-and-roles.md), [Privacy and data](privacy-and-data.md)

*Last reviewed: 2026-12-22, PENDING · links revoked on leave or removal, 5 minute image cache, hidden stats kept off the public page, cut-off uploads refused. Previously 2026-12-22, 18b3dab · Wrapped shown in the app from 1 November to 31 December (`wrappedAvailable`); the API window now opens 1 November too. Previously 2026-12-21, 775f7f6 (Step I) · Golden comparison scripts and QA results, rendering fixes (country names, Vyago wordmark, Stopline, Chart, Route Poster stats, Medal progress, meta colour, Spotlight fit), photo privacy (`photoPrivacy.ts`). Previously bf3f2ab (Step H) · Share card entry points, states, accessibility and analytics built (Step H). Previously 33023bf (share links) · Share links built (step G): public links, Copy link, Shared links screen, `/c/{shareId}` page and OG image, `share_links` table. Previously fd77284 (share actions) · Share actions built (Copy sticker, Instagram Stories). Previously 222f32f: Adaptive scrim built (Skia, per-photo shade). Previously 093eed1: Travel Wrapped object built (three templates, one endpoint, Profile entry). Previously 2f5810c: Badge object built (Medal, Ladder, Headline, two endpoints, tier rules). Previously db5a977: New Country object built (three templates, two endpoints, rarity rule). Previously 2889c6b: Map object built. Previously d1cc6d9: first build, Trip card only.*
