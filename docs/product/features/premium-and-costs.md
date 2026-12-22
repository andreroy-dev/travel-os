# Premium and costs
> Two plans, free and premium, with limits the server enforces, a Plan and usage screen, and an owner-only cost view.

## What it does (for users)
- **Profile > Plan and usage** (`/plan`) shows your plan badge and "Paid until" date ("No end date" when a plan has none), animated meters for AI today and this month, drafts, shared photo storage and active trips (each against its limit), your active Trip Passes, and Change plan, Restore purchases and Manage subscription.
- **Free:** 8 AI requests a day, 40 a month, 3 model-written itinerary drafts a month, 1 GB of shared photos, up to 5 active (not archived) trips. **Premium:** 150 a day, 3,000 a month, unlimited drafts, 50 GB, no trip limit.
- **Cost target for a free person: $0.0335 a month at most, in the worst case.** That is a $0.015 monthly AI spend cap (`AI_MONTHLY_SPEND_CAP_USD`) plus 1 GB of originals on Cloudflare R2. R2 storage is $0.015 per GB-month today and rises to $0.0185 for new accounts from 2027-01-01 (existing accounts keep $0.015 until 2027-03-15), so the target is set for the higher rate: $0.015 + $0.0185. Free AI uses Claude Haiku 5.5 when `ANTHROPIC_API_KEY` is set, otherwise a cheap open-weights model through a hosted provider (`FREE_AI_*` settings, see ai-companion.md); free people never reach the paid OpenAI route. The cap covers many answers. Premium uses the same first route, then the main vendor. The cost view (`GET /plan/costs`, owner only) now includes `ai.free_plan`: spend, active free people and cost per active free person against the cost target. A free video size limit (planned 100 MB) is not enforced yet because video upload is not built.
- Hitting a limit never hides saved data: AI says the limit is reached; photo sharing stops; creating a sixth trip on the free plan is refused (402) with "Archive one or upgrade". Existing trips are never removed or locked.
- **Premium screens (wireframes A-F, rebuilt 2026-12-21 in d67e6c1):** `/premium` (A) is the one paywall. It opens with the reason you came: the heading and chip follow the limit that sent you there (AI daily or monthly, drafts, trips, storage, video, film, after a trip, or plan). It has Memory Keeper and Premium cards with a monthly/yearly toggle and, only when opened for a trip, Trip Pass tiers Weekend, Week and Month. It rises in with a short transition. `/premium/compare` (B) shows the real server limits side by side; picking a plan there returns to the paywall with that plan chosen. `/premium/welcome` (C) shows after a purchase, then carries on with the action that was blocked (`openPaywallThen`).
- Paid plans are **not open yet** for most builds: Continue says so until the app has a RevenueCat key and is a development or store build (Expo Go cannot buy). With a key, Continue starts the store purchase, then the app reloads the plan from the server (it looks a few times, since the webhook can lag) and opens the welcome screen.

## Limit moments, nudges and the resting state (2026-12-21, d67e6c1)

Each limit has one moment in the app, built in `components/paywall/moments.tsx`. A moment is a sheet or an inline card. It animates out and hands off to the paywall with its trigger set, so the paywall explains the block it came from. None of them hides saved data.

| Moment | Where | What you can do |
|---|---|---|
| AI limit card (D1) | Companion chat and planner (`AiLimitCard`) | Get Premium, or OK, which collapses it to a "Messages back tomorrow" bar. |
| Draft limit sheet (D2) | Planner (`DraftLimitSheet`) | Edit by hand, or Get Premium and retry the draft. |
| Trip limit sheet (D3) | Trips tab and new-trip wizard (`TripLimitSheet`) | Archive a finished trip inline and retry, or Get Premium. |
| Storage full sheet (D4) | Trip story, while sharing photos (`StorageFullSheet`) | A Trip Pass for this trip, or Memory Keeper. The photos that did not fit wait and resume after the purchase. |
| Video too large sheet (D5) | Trip story (`VideoTooLargeSheet`) | Compares the video's size with the free 100 MB limit and the plans that fit; see options, or pick a shorter video. |
| Trip film unlock bar (D6) | Trip film (`UnlockFilmBar`) | Unlock with a Week pass for this trip or with Memory Keeper. The film's watermark sits bottom-right at 60% with a "Preview" tag. |

Nudges before a limit is reached (E):
- **Planner:** a "1 free draft left this month" chip, or "No free drafts left this month" at zero.
- **Companion header:** "N left today" on Free, once 5 of the 8 daily messages are used.
- **Memories:** a shared-storage bar that opens Plan. It turns amber ("Getting full") from 80% and red ("Almost full") from 95%.
- **Memories, after a trip:** on Free, two or more days after a trip ends, when the trip has shared photos, an after-trip card offers Memory Keeper to keep them. It can be dismissed, and the dismissal is remembered per trip on the phone.

Resting state (G): when the service pauses AI (the day or month ceiling, or `use.ai.enabled` is false in `GET /plan`), the companion and planner show a calm card with no upgrade button. The planner keeps Edit by hand. See the 429 `ai_ceiling` note under Guardrails.

Motion: every animation respects Reduce Motion (static fades instead), and limit moments give a haptic warning.

## Guardrails on spend and abuse
- **Global AI ceiling:** besides the per-person caps, model spend across everyone is capped per day (`AI_GLOBAL_DAILY_SPEND_CAP_USD`, default $5) and per month (`AI_GLOBAL_MONTHLY_SPEND_CAP_USD`, default $15; city-guide calls count here too). At the ceiling every AI call returns 429 ("AI is resting for today...", `code: ai_ceiling`) and the app falls back to saved records, until the day or month rolls over. Only successful calls count. `AI_KILL_SWITCH` still stops everything at once. Checked in `services/gateway.py` (`check_global_ceiling`).
- **Rate limiting:** `core/ratelimit.py` limits requests per minute per address, per signed-in token, and tighter for routes that call paid services (see `RATE_LIMIT_*` in configuration-and-operations.md). Photo and file routes (memories photos, wallet document files, place photos) get one per-token window instead of the address and token windows (`RATE_LIMIT_MEDIA_PER_MINUTE`, default 600). Health checks, the payment webhooks and CORS preflights are not limited. In memory per process: a restart clears the counts and a second server instance would count separately.
- Tests: `tests/test_rate_limit_and_ceiling.py`.

## Plans after the memory-engine build
- **Free**: 1 GB per person (a group trip's photos count to whoever uploaded them), AI on the open-model route, 5 active trips, a 20-second watermarked trip film teaser.
- **Memory Keeper** (`plan = keeper`, $2.99 a month or $24.99 a year): 75 GB, the full trip film with no mark, "My trip" cuts per person, free-plan AI and trip limits. Granted by the same plan webhook.
- **Premium** (`plan = premium`, $5.99 a month or $39.99 a year): everything in Memory Keeper, 100 GB, the planner and the stronger AI, unlimited trips.
- **Trip Pass** ($3.99 weekend, $7.99 week, $12.99 month): bought once for a trip, so everyone on it benefits: a pooled trip storage of 8, 18 or 30 GB, the full film and per-person cuts while it lasts (10, 21 or 45 days). `POST /plan/trip-pass` (same secret) grants it; it is one row per trip in `trip_passes`. A member whose own quota is full can keep uploading to the trip while the pass pool has room.
- `services/plans.py`: `effective_plan(user)` (premium, keeper or free), `limits_for(name)`, `active_pass`, `grant_trip_pass`, `full_memories(session, space_id, user)`. Premium AI spend cap `PREMIUM_AI_MONTHLY_SPEND_CAP_USD` now defaults to $1.50.
- **RevenueCat:** `POST /plan/revenuecat` (same bearer secret) maps RevenueCat events to plans. The app signs in to RevenueCat with the Travel OS user id as `app_user_id`. Product ids contain `keeper`, `premium`, or `trip` plus `weekend`, `week` or `month`. Purchase, renewal, uncancel, product change set the plan until `expiration_at_ms`; `EXPIRATION` ends it only if it is the plan the person is on (an old Keeper expiring never drops a running Premium). A Trip Pass purchase carries the trip in the `travel_space_id` subscriber attribute. Unknown users, products or missing trips are answered 200 with `ignored` so RevenueCat does not retry.
- **Store events that arrive late or out of order (2026-12-22).** A grant whose period is already over changes nothing while a plan is running. An older period of the same plan is ignored. While Premium is running, a Keeper event counts only when it was bought at or after the end of the Premium period (a downgrade at renewal), never as a `PRODUCT_CHANGE`. `PRODUCT_CHANGE` reads `new_product_id`. `EXPIRATION` frees the person only if the plan has not been renewed past that period, or the store says customer support or the developer ended it.
- **Transfers (2026-12-22).** A `TRANSFER` event moves a store-bought plan from the old account to the new one when the new one has a lower plan. The old account becomes free only if someone took the plan.
- **Trip Pass expiry (2026-12-22).** The pass length is counted from the purchase time, so a resent event adds no time. A later purchase never shortens a running pass or gives it less storage.
- **Paywall** (`/premium`) now shows Memory Keeper and Premium with monthly and yearly list prices ($2.99 / $24.99, $5.99 / $39.99) and the Trip Pass tiers; the purchase buttons start RevenueCat purchases when billing is ready (see below).
- Prices above are product decisions; the store products and RevenueCat are not set up yet.
- **Purchase flow (mobile, `lib/billing.ts`):** `react-native-purchases` is loaded lazily and only when a public key is set and the app is not Expo Go, so Expo Go and web keep working with list prices. `identify(userId)` runs from the session provider: it configures RevenueCat with the Travel OS user id as `appUserID` (and `logIn` or `logOut` when the account changes), so the webhook's `app_user_id` is always our user. Packages come from the RevenueCat offerings: `default` has `keeper_monthly`, `keeper_annual`, `premium_monthly`, `premium_annual`; `trip_pass` has `weekend`, `week`, `month`. The paywall shows the store's localized price when it has one. A Trip Pass first sets the `travel_space_id` subscriber attribute to the trip, so the paywall must be opened with the trip (`/premium?trip=<id>`; the trip story, storage, video and film moments pass it); the Buy buttons only show then. Restore purchases (an App Store requirement) is on the paywall. The server stays the source of truth: the app never sets a plan itself.
- **Safe buying (2026-12-22).** `lib/billingIdentity.ts` runs the RevenueCat sign-in calls one at a time, and a purchase only starts after the SDK has confirmed it is signed in as our user. The paywall loads the plan first and does not buy if it cannot ("We couldn't load your plan. Check your connection and try again. Nothing was charged."). It does not buy when billing is off or the person is already on Premium, and a Keeper who picks Keeper again is switched to Premium with "You already have Memory Keeper. Nothing was charged.". Compare shows its Choose buttons only when billing is on.
- **Confirming state (2026-12-22).** If the server has not received the store event when the purchase ends, the welcome screen says the purchase went through and is still being confirmed, shows the benefits as "Unlocking", and does not run the blocked action.
- **Restore (2026-12-22).** `restorePurchases` answers restored, none or error, and the screen says which. "Restored" means an active subscription was found.

## How it works
- `apps/api/app/services/plans.py` is the single answer to "what may this person do": `limits(session, user_id)` returns AI daily, monthly and spend caps, the photo quota and the trip cap. `is_premium` is true only when `users.plan = 'premium'` and `plan_until` is empty or in the future, so Premium lapses by itself.
- The model gateway (`gateway.check_quota`, `usage_summary`), the photo quota in `routes/memories.py` and trip creation in `routes/travel.py` all read these limits; the app never decides.
- **Granting Premium:** `POST /plan/webhook` with `Authorization: Bearer <PLAN_WEBHOOK_SECRET>` and `{user_id or email, plan, until, source}`. A payment provider (for example RevenueCat, connected to Apple and Google billing) calls it after a purchase, renewal or expiry. Off (404) until the secret is set; wrong secret is 401 (constant-time compare).
- **Cost view:** `GET /admin/costs`, same secret. Returns this month's model spend, calls and active AI users, cost per active user (the PRD KPI), per-task spend, stored photo bytes and an estimated storage cost, user and premium counts.

Known gaps:
- The purchase flow has only been type-checked: it needs a development build and RevenueCat products to try (Test Store works without an Apple account). Switch to monthly and billing history are not built.
- No App Store / Google Play products yet (needs the Apple Developer Program and a Play Console account). Trial is undecided. The Trip Pass is only offered from a trip screen that passes the trip id; the Trips tab does not yet.
- Free-trip retention, per-plan export limits and offline entitlements are not built.
- The cost view is an API only; there is no screen for it.

## Screens and components
- `apps/mobile/app/premium/index.tsx` (paywall), `compare.tsx`, `welcome.tsx`; `apps/mobile/lib/billing.ts` and `lib/billingIdentity.ts` (purchases); `apps/mobile/lib/plan.ts` (shared `PlanInfo`, `TripPassInfo`, `loadPlan`, `storePrices`, placeholder list prices).
- `apps/mobile/lib/paywall.ts`: the trigger map (`paywallContext`), `openPaywall`, `openPaywallThen` and `takeContinuation` (the action to run after a purchase), `limitFromError` (reads the API `code`), Trip Pass tiers, `formatBytes`, and the plan choice passed from compare back to the paywall.
- `apps/mobile/components/paywall/parts.tsx` (paywall pieces: rise-in, segmented toggle, choice cards, CTA, usage meters) and `moments.tsx` (the limit moments and nudges above).
- `apps/mobile/app/plan.tsx` (route `/plan`), linked from a "Plan" group on the Profile tab.

## Tests
- `apps/api/tests/test_memory_engine.py`: RevenueCat webhook (auth, anonymous ids, Keeper, Premium, expiry ordering, Trip Pass with and without a trip), Keeper and Premium quotas, Trip Pass grant and pooled storage, film teaser versus full.
- `apps/api/tests/test_plans.py`: free defaults, trip cap on creation only (with code `trip_limit`), webhook off/401/grant/lapse, cost view guarded, `video_limits` and `trip_passes` on `GET /plan` (`test_plan_lists_active_trip_passes`).
- `apps/mobile/lib/billingIdentity.test.mjs` covers the RevenueCat sign-in order and retries (`npm test` in `apps/mobile`).
- No automated tests for the paywall screens or limit moments yet; they are type-checked only.

## Video size limits, free trips and the download window

- **Free trips:** 5 active trips (`FREE_MAX_SPACES`); archive one or upgrade for more.
- **Largest single video:** free 100 MB, Trip Pass 1 GB, Memory Keeper 2 GB, Premium 5 GB. A Trip Pass on the trip lifts everyone on it. Through the old multipart route the server takes at most 250 MB per request (`VIDEO_SERVER_CEILING_BYTES`). The direct-to-R2 route (`/memories/photos/upload-url` and `/complete`) skips that ceiling, so the full 1, 2 and 5 GB plan sizes apply there. The app's video upload code uses the direct route (photos stay on the multipart route). When a video is over the limit, the trip story shows the video-too-large sheet (D5, above).
- **Download window:** when a Trip Pass ends, members keep full access for 30 days. After that, the removal job deletes each person's newest files on that trip until they fit their own plan's storage. Memory Keeper and Premium people lose nothing they have room for. The trip storage screen shows `download_until`.

*Last reviewed: 2026-12-22, PENDING · safe buying, confirming state, restore results, late and transferred store events, Trip Pass expiry. Previously 2026-12-21 (8352888) · photo and file routes' own rate window. Previously 2026-12-21 (d67e6c1) · paywall and Plan screens rebuilt from the wireframes, limit moments and nudges, plan limit codes (`code` on 402/413/429), `GET /plan` `video_limits` and `trip_passes`. Previously 2026-12-21 · 0bfd87b: free 40 AI messages a month, 3 drafts a month, global monthly ceiling $15, Anthropic route. Earlier: 912adf5 plus uncommitted changes.*
