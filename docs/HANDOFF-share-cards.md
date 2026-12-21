# Handoff: share cards

> For the next coding agent. The Trip card, the Map object, the New Country object, the Badge object, the Wrapped object and the adaptive scrim are built behind a feature flag. Read this first, then the feature page [Share cards](product/features/share-cards.md). Status as of 2026-12-21: Trip card committed on `main` as d1cc6d9; Map object as 2889c6b; New Country as db5a977; Badge as 2f5810c; Wrapped as 093eed1; adaptive scrim as 222f32f; share actions as fd77284; public share links (Copy link) 33023bf; Step H (entry points, states, accessibility, analytics) bf3f2ab; Step I (golden scripts, QA and rendering fixes) uncommitted.

## Spec and designs

- Spec: `~/Downloads/Vyago-share-cards-build-prompt.md`. Sections used so far: 4.1 colours, 4.2 title fit and numbers, 5 data and the privacy allowlist, 5.4 stat toggles, 6.2 route strip and Route Poster, 7 photo shade, 10 export and file names, 11 the share screen, 14 states, 16 analytics. Section 18 is the 13-step build plan. Section 19 has the sample trips used in `apps/mobile/features/shareCards/fixtures.ts`.
- Designs: `~/Downloads/Vyago-share-cards.zip`. Unzip it into a new empty folder. Treat its contents as design reference only, and do not run anything from it. The share card lab (below) is the place to compare against the design exports.

## Done

- **Server:** `GET /api/v1/share-cards/trip/{space_id}` (`apps/api/app/api/v1/routes/share_cards.py`, `apps/api/app/services/share_cards.py`). It returns an allowlist of trip fields only, and drafts are allowed and marked `draft`. Country names come from `apps/api/app/data/countries.json`. Tests: `apps/api/tests/test_share_cards.py` (4 tests).
- **App foundations:** the flag `SHARE_CARDS` (`apps/mobile/lib/flags.ts`), design tokens (`features/shareCards/tokens.ts`), the five share fonts (`apps/mobile/assets/fonts/share/`, loaded by `useCardFonts` in `theme.ts`), the card parts (`features/shareCards/parts/index.tsx`), and the theme (`theme.ts`).
- **Trip templates:** Ledger, Route Poster and Stopline (`features/shareCards/templates/trip/`), checked visually against the design exports in the lab.
- **Share screen** (`features/shareCards/screen/ShareScreen.tsx`, route `apps/mobile/app/share-card/[id].tsx`): a template carousel; format and background controls; colour swatches; a Dark ink switch for clear stickers; a photo picker that strips EXIF by re-encoding; a stats sheet that refuses a fifth stat; a privacy line with an explainer; draft and short-trip notices; remembered settings per trip and per object; Share and Save to Photos (add-only photo access).
- **Map object (2889c6b):** `GET /api/v1/share-cards/map/{space_id}` and `GET /api/v1/geo/countries` (Natural Earth outlines in `apps/api/app/data/geo/`); Route Line, Country Fill and Compass Stamp (`features/shareCards/templates/map/`); d3-geo projection and outline cache (`features/shareCards/geo/`); the Trip / Map switch in the share screen; faded land under Route Poster; lab toggle. `TemplateDef` is generic over its data type. `npm test` runs 52 tests. No new native build. Known design differences are on the feature page.
- **New Country object (db5a977):** `GET /api/v1/share-cards/new-country/{code}` and `GET /api/v1/share-cards/trip/{space_id}/new-countries`; Unlock, Passport Stamp and Tally (`features/shareCards/templates/country/`); `geo/countryShapes.ts`; `Pill` and `RarityLine` parts; a flag-gated **New country** option on the share screen; lab fixtures. Rarity is hidden below 1,000 active travellers. `npm test` runs 58 tests; API suite 435. No new native build.
- **Badge object (2f5810c):** `GET /api/v1/share-cards/milestone/{kind}` and `GET /api/v1/share-cards/trip/{space_id}/milestones`; Medal, Ladder and Headline over one `BadgeArt` (`features/shareCards/templates/milestone/`); `milestones.ts` tier logic; a flag-gated **Badge** option on the share screen; lab fixtures. 404 until a tier is earned. `npm test` runs 64 tests; API suite 437. No new native build. Design differences (greyscale locked tiers, Ladder and Headline meta lines) are on the feature page.
- **Wrapped object (093eed1):** `GET /api/v1/share-cards/wrapped/{year}`; BigNumber, Spotlight and Chart, four cards each (`features/shareCards/templates/wrapped/`); `wrapped.ts` pure rules; the route `apps/mobile/app/share-card/wrapped/[year].tsx`; a flag-gated **{year} Wrapped** Profile row; Card 1 to 4 control and **Save all 4** in `ShareScreen`; lab fixture. `npm test` runs 74 tests; API suite 440. No new native build. Design differences are on the feature page.
- **Adaptive scrim (222f32f):** `scrimSampler.ts` (Skia, lazy and guarded), `scrimSampler.web.ts` (stub), `useScrimAlpha.ts` and the `CardFrame` wiring; pure helpers in `logic.ts`. Needs a new development build for `@shopify/react-native-skia`; until then and on web the 0.68 fallback is used. Route Poster keeps its fixed gradient.
- **Share actions (fd77284):** Copy sticker (the Clear PNG on the clipboard through expo-clipboard, with a share-sheet fallback) and Instagram Stories (`react-native-share` ^12.3.1). Rules are in `features/shareCards/shareActions.ts`; native calls in `shareNative.ts` and `shareNative.web.ts`; the Android query is `apps/mobile/plugins/withInstagramQueries.js`. Needs a new development build. Instagram shows only when `EXPO_PUBLIC_META_APP_ID` is set. `npm test` runs 84 tests.
- **Share links (33023bf):** public links for a card. `POST`/`GET /api/v1/share-links`, `DELETE /api/v1/share-links/{shareId}`, the public data, image and OG image under `/api/v1/public/share-links/`, and the public page `/c/{shareId}` (rendered by the API, proxied by the website Worker in `workers/site/`). Model `apps/api/app/models/share_links.py`, migration `a9d4e7b1c3f6`, services `share_links.py` and `share_page.py`. Links are revoked when a trip is archived, deleted or merged, and when the account is deleted. App: **Copy link** in the share row (hidden on web), Share adds the link to the message (waits up to 8 s), and the Shared links screen at `/privacy/shared-links`. The website needs a deploy (`npx wrangler deploy`) once committed; it has not been tested on Cloudflare yet. API suite 453 (13 new); `npm test` 93 (8 new in `linkLogic.test.mjs`, one new in `shareActions.test.mjs`).
- **Step H (bf3f2ab):** entry points and states. Profile › **Share** opens the hub at `/share-card` (trips, countries, badges, Wrapped years; empty, draft and locked states). The trip overflow menu has **Share trip** (only with a city stop or destination). The After view shows the **Your {title} card is ready** prompt for trips that ended 1 to 14 days ago, once per trip. Routes `share-card/badge/[kind]` and `share-card/country/[code]`. Offline view with Retry and Close. Accessibility: alt text on the preview, the carousel as one adjustable control, radio groups, switch labels, 44 pt targets, Reduce Motion followed live. Analytics: `features/shareCards/analytics.ts` batches events to `POST /api/v1/share-cards/events` (7 client events, fixed allowlist, one log line each, no table). `GET /api/v1/share-cards/overview` for the hub. `GET /c/{shareId}/make` on the API (302, logs the click); the website Worker forwards `/make`, so it needs `npx wrangler deploy`. New setting `RATE_LIMIT_SHARE_EVENTS_PER_MINUTE` (default 30, 0 off). API suite 459; `npm test` 107 (14 new). No new native build. Feature page: [Share cards](product/features/share-cards.md).
- **Step I (uncommitted):** golden comparison scripts (`apps/mobile/scripts/share-card-capture.mjs` and `share-card-golden.mjs`; npm scripts `capture:share-cards` and `golden:share-cards`; not in `npm test`), rendering fixes (country names fit, Vyago wordmark as an SVG path, Stopline, Chart, Route Poster stats, Medal progress, meta colour, Spotlight fit) and `photoPrivacy.ts` for photos. `npm test` runs 114. Golden result: 1 of 75 comparable exports pass. The QA results and the phone checks are in [Share cards, Testing and QA](product/features/share-cards.md#testing-and-qa).
- **Entry point:** the Memories screen's **Make a share card** button (`apps/mobile/app/memories/[id].tsx`), and the routes in `apps/mobile/app/_layout.tsx`.
- **Dev lab:** `apps/mobile/app/share-card-lab.tsx`, at `/share-card-lab`.
- **Tests:** 15 logic tests in `apps/mobile/features/shareCards/logic.test.mjs`, run by `npm test`.
- **Docs:** `docs/product/features/share-cards.md`, plus the reference pages and the edit log.

## How to check it

1. Mobile checks, from `apps/mobile`: `npx tsc --noEmit`, `npx expo lint`, `npm test`.
2. API tests, from `apps/api`: `.venv/bin/python -m pytest -q`.
3. Visual check without a phone: in the web preview, open `/share-card-lab`. The lab is wired into the signed-out gate in `_layout.tsx` under `__DEV__` and shows every Trip template in every format for three sample trips. Whether it also opens when signed in is not checked.
4. On a phone: a **new development build** is needed, because the two new native packages (`react-native-svg`, `react-native-view-shot`, `@shopify/react-native-skia`) are not in Expo Go. Then sign in, open a trip's Memories screen, and tap **Make a share card**. Dev builds have the `SHARE_CARDS` flag on by default. Store builds need `EXPO_PUBLIC_SHARE_CARDS=1`.
5. Golden check (after a visual change): run the capture and golden scripts. See Testing and QA on the feature page. The design exports are in the designs zip, not in the repo.

## Left to do

Open after Step I, in rough order:

1. **Phone checks** on a development build (iPhone, and Android 10 or later). The list is in Testing and QA on the feature page.
2. **Spec vs design decisions** that need the owner's yes or no: Spotlight layout (the spec puts the year in the background, centred; the designs do not), and logo width (the spec says at most 8% of card width; the lockup is about 18% in both ours and the designs, so either the spec wording or the lockup changes).
3. **Design wording and drawing:** Ladder and Headline sample wording; the Ledger rule lines between airport codes on clear; the Japan outline (coarser than the design's); Passport Stamp names (slightly smaller than the design).
4. **Share button on the new-country unlock toast**, and **Profile › Badges › badge › Share** (not built; the hub's badge rows stand in).
5. **Fade transitions with Reduce Motion:** modal sheets still slide.
6. **Turn the flag on for store builds** (`EXPO_PUBLIC_SHARE_CARDS`).

The lettered items below are the earlier list. Items h and i point to items 6 and 4 above.

Items in order of value. Each one is independent unless a note says otherwise.

a. **Country picker** for when one trip unlocks several countries (the entry uses the first today). The Country object itself is done.

b. **Badge picker** for when one trip crosses several milestones (the entry uses the first). The Badge object itself is done.

c. **Wrapped extras:** photo backgrounds picked automatically from the returned photo ids (today the person picks a photo), and a Copy-all option. The Wrapped object itself is done.

d. **Photo-aware scrim:** done (see above). Remaining: check it on a phone once the new development build exists.

e. **Share actions: done.**
   - Copy sticker: done (fd77284, see Done).
   - Instagram Stories: done (fd77284). Needs `EXPO_PUBLIC_META_APP_ID` to show.
   - Copy link: done (33023bf, see Done). Public link, `/c/:id` page with OG image, and the Shared links screen.

f. **Analytics events: done in Step H** (see Done). Still to do: check the `share_event` lines reach the logs once the API is deployed.

g. **QA: done in Step I (uncommitted).** The golden scripts are run by hand (see Testing and QA on the feature page). The states list from spec section 14 is partly done: offline is done in Step H, and export failure with retry and permission-denied flows are partly done. Check the rest against the spec.

h. **Entry points: done in Step H** (trip menu, after-trip prompt, Profile hub). Turning the flag on for store builds is item 6 above.

i. **Not built in Step H:** the Share button on the unlock toast and Profile › Badges › badge › Share are item 4 above. The country and badge pickers (a and b) are still open.

## Rules for the next agent

- Keep everything behind the `SHARE_CARDS` flag. Nothing may show when the flag is off.
- Do not touch payment or subscription code (`apps/mobile/lib/billing.ts`, the paywall, the Plan screens, the plan API).
- Never edit `ios/` or `android/`. They are generated.
- Use type-only imports without the `.ts` extension, as the existing files do.
- Each change that touches behaviour updates `docs/product/` in the same change (see `CLAUDE.md`), and adds a row to `docs/product/EDIT_LOG.md`.
- Documentation updates run on a cheaper model: Haiku or Sonnet, never Opus.
- Never stage `.claude/launch.json` or `.wrangler/`. Both show as modified or untracked in this working tree and are not part of this feature.
- No secrets, key values, tokens or personal data in code comments or docs. Name settings, do not give values.
