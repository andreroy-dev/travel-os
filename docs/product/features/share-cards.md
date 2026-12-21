# Share cards
> Make a 1080-pixel image of a trip to post: a Ledger, Route Poster or Stopline card, with up to four stats. Behind a feature flag; first build (Trip card only).

## What it does (for users)
- From a trip's Memories screen, **Make a share card** opens a full-screen builder.
- The card shows the trip's title, dates and up to four stats: days, countries, cities, distance travelled, flights and nights.
- Three templates, all for a trip:
  - **Ledger:** logo and kicker at the top; title, meta line, route strip and stats stacked at the bottom. Works for any trip.
  - **Route Poster:** photo or colour at the top with the title; a paper panel below with a map of the stops joined by arcs, and the stats. Needs two or more stops with known places.
  - **Stopline:** a big day count on the left and a vertical list of stops on the right. Needs two or more stops.
- Three formats: 9:16 (1080 × 1920, for stories), 4:5 (1080 × 1350) and 1:1 (1080 × 1080).
- Four background kinds:
  - **Colour:** teal, night or paper.
  - **Photo:** a photo from the phone's library. Dark text sits on a shade over the photo.
  - **Clear:** a transparent sticker (PNG). A **Dark ink** switch turns the text dark for light photos.
- Stats can be switched on and off. A fifth stat is refused, so there are never more than four. Zero values, and counts of exactly 1 for countries or cities, are never shown.
- **Share** opens the phone's share sheet. **Save to Photos** saves the image to the camera roll.
- A trip with one city gets a "Short trip, fewer stats" notice that suggests adding a photo. A trip without confirmed dates gets a notice and shows a small "Draft" tag on the card.
- The app remembers the last template, format and background, and the stat choices for each trip.

## Privacy
- A card shows a trip down to city and country. It never shows a hotel, an address, a flight number, a booking reference, a seat, a time of day or a precise place.
- The screen has a privacy line: "Country and city only. No hotels, addresses or exact places." Tapping it explains what is on the card.
- The server sends only an allowlist of fields. Each field is copied one by one. No database row is passed on.
- The map uses public city centres (rounded to 2 decimals). They are used only to draw the route and are never printed on the card.
- Photos are re-encoded before use. The new file has no EXIF data, so GPS and camera details never reach the card.
- Exported file names are generic, such as `vyago-trip-ledger-9x16.jpg`. They never carry the trip title, a city or a date.

## How it works
- **Server** (`apps/api/app/services/share_cards.py`): builds the card for one trip. Stops come from the trip's cities in order. Consecutive stops in the same city merge. Nights per city come from the trip's layout over its dates. Country names come from `apps/api/app/data/countries.json` (ISO codes to names). City centres are the mean of the city's airports in the bundled IATA list. Distance is the great-circle length of the route through the stops.
- **Status:** `verified` when the trip has start and end dates. Otherwise `draft`, and the days, nights and distance are 0 until dates are set.
- **Flights** counts the trip's flight bookings that are not cancelled. No flight details are sent.
- **App** (`apps/mobile/features/shareCards/`): the card is drawn with React Native views at the real export size. The preview is the same tree, scaled down. There is no second preview layout.
- **Pure rules** (`logic.ts`): title size steps down with length, number and date formats, the stat rules, the route strip (at most six codes, with a "+N" for the shortest stays), the photo shade, and export file names. No React Native imports, so Node can test them.
- **Export** (`capture.ts`): captures the card at 1080 pixels wide. JPEG at quality 0.92 for photo and colour, PNG with transparency for clear. The file is moved to the cache under its generic name.
- **Save** asks for add-only photo access on iOS. If the person refuses, nothing is saved.
- **Fonts** load only on the share screen (`useCardFonts`), so app start-up does not change.
- **Photo shade:** today every photo uses a fixed shade of 0.68. The per-photo shade is not built yet (see Not built yet).

## Screens and components
- `apps/mobile/app/share-card/[id].tsx`: the full-screen route. Redirects to Home when the flag is off or the trip id is missing.
- `apps/mobile/features/shareCards/screen/ShareScreen.tsx`: the builder. Template carousel, format, background (colour swatches, photo, clear), Dark ink switch, photo picker, stats sheet, privacy line and explainer, draft and short-trip notices, and the Share and Save to Photos row.
- `apps/mobile/features/shareCards/templates/trip/`: `Ledger.tsx`, `RoutePoster.tsx`, `Stopline.tsx` and `common.tsx` (shared stat and route-strip parts). The list is in `templates/registry.tsx`.
- `apps/mobile/features/shareCards/parts/index.tsx`: slots, logo, kicker, title, meta, stat, shade and the card frame.
- `apps/mobile/features/shareCards/theme.ts` and `tokens.ts`: colours, sizes, safe areas and font names. Cards use only these values.
- `apps/mobile/features/shareCards/maps.ts`: Mercator projection of the stops and the arc path for Route Poster.
- `apps/mobile/features/shareCards/fixtures.ts`: three sample trips from the spec (section 19), used by the lab.
- `apps/mobile/app/share-card-lab.tsx`: the dev-only lab at `/share-card-lab`. Shows every Trip template in every format for the sample trips. Needs no sign-in. Outside dev builds it redirects to the tabs.
- `apps/mobile/app/memories/[id].tsx`: the **Make a share card** button, shown only when the flag is on.
- `apps/mobile/app/_layout.tsx`: the `share-card/[id]` route (full-screen modal, no header) and the lab route inside the signed-out gate.

## API
- `GET /api/v1/share-cards/trip/{space_id}`: the trip card. Any trip member. A stranger and an unknown trip both get 404. Full details in [API reference](../api-reference.md#share-cards).

## Feature flag
- `SHARE_CARDS` in `apps/mobile/lib/flags.ts`, set from `EXPO_PUBLIC_SHARE_CARDS`.
- Unset: on in development, off in builds.
- In a build, `1`, `true` or `on` turns it on. Any other value is off.
- Off means no entry point is visible anywhere, and the route redirects to Home.
- Setup: [Configuration and operations](../configuration-and-operations.md#mobile-expo_public-variables).

## Data
- No new tables and no migrations. Nothing is stored. The card is built on each request from the trip, its cities and its flight bookings.
- Fonts: five static files in `apps/mobile/assets/fonts/share/` (Archivo Condensed ExtraBold, Archivo Semi Condensed ExtraBold, Inter Medium, SemiBold and Bold).
- Saved choices on the phone (AsyncStorage): stat choices per trip, and the last template, format and background.

## Tests
- `apps/api/tests/test_share_cards.py` (4 tests): the route distance matches the sample fixture; country names and city centres; the card is allowlisted (no hotel, booking, seat, flight number or time values, and no precise coordinates outside the stops); access is by membership, and an undated trip is marked draft.
- `apps/mobile/features/shareCards/logic.test.mjs` (11 tests, run by `npm test` in `apps/mobile` with `node --test`): title fit, date ranges, default stats and meta line, the fifth-stat refusal and swap, one-city trips, route strip codes and the 6-code cap, the photo shade's contrast limits, the 95th-percentile brightest pixel, export file names, and the route map fit.
- Not built: image (golden) tests of the rendered cards.

## Not built yet
Remaining work is listed for the next agent in [docs/HANDOFF-share-cards.md](../../HANDOFF-share-cards.md), section "Left to do":
- Map land shapes behind Route Poster, and the Map templates (RouteLine, CountryFill, CompassStamp).
- The Country object (Unlock, PassportStamp, Tally).
- The Badge object (Medal, Ladder, Headline).
- The Wrapped object (BigNumber, Spotlight, Chart).
- A per-photo shade (sampled from the photo's text area). Every photo uses 0.68 today.
- Copy sticker, Instagram Stories, and Copy link with shared-link pages and a Shared links screen in Settings.
- Analytics events (no analytics client exists in the app yet).
- Golden image tests and the full states list from spec section 14.
- Entry points beyond Memories, and turning the flag on for builds.

## History
- Uncommitted (2026-12-21): first build. Trip card: Ledger, Route Poster and Stopline; the share screen; the API endpoint; the dev lab.

## Related
[Memories](memories.md), [Map](map.md), [Bookings](bookings.md), [Trip cities](trip-cities.md), [Trip members and roles](trip-members-and-roles.md), [Privacy and data](privacy-and-data.md)

*Last reviewed: 2026-12-21 (uncommitted) · first build of share cards (Trip card only).*
