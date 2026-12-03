# Premium and costs
> Two plans, free and premium, with limits the server enforces, a Plan and usage screen, and an owner-only cost view.

## What it does (for users)
- **Profile > Plan and usage** shows your plan, today's and this month's AI use, shared photo storage and active trips, each against its limit, and what Premium adds.
- **Free:** 30 AI requests a day, 600 a month, 2 GB of shared photos, up to 5 active (not archived) trips. **Premium:** 150 a day, 3,000 a month, 50 GB, no trip limit.
- Hitting a limit never hides saved data: AI says the limit is reached; photo sharing stops; creating a sixth trip on the free plan is refused (402) with "Archive one or upgrade". Existing trips are never removed or locked.
- **Premium screens (wireframes I1-I6):** Plan and usage shows an AI allowance banner (free) or a Subscription card (Premium) with Redeem a code and Open App Store settings; "Raise my limits" opens the paywall (`/premium`: perks, monthly/yearly toggle with placeholder prices $59 a year, $7.99 a month, Continue); "Free or Premium" (`/premium/compare`) compares the real server limits; `/premium/welcome` shows when Premium is active; the Trips tab shows a "Free plan limit reached" card with See Premium and Archive a Space when active trips reach the cap.
- Paid plans are **not open yet**: the screen says so until a payment provider is connected (`billing_enabled`).

## How it works
- `apps/api/app/services/plans.py` is the single answer to "what may this person do": `limits(session, user_id)` returns AI daily, monthly and spend caps, the photo quota and the trip cap. `is_premium` is true only when `users.plan = 'premium'` and `plan_until` is empty or in the future, so Premium lapses by itself.
- The model gateway (`gateway.check_quota`, `usage_summary`), the photo quota in `routes/memories.py` and trip creation in `routes/travel.py` all read these limits; the app never decides.
- **Granting Premium:** `POST /plan/webhook` with `Authorization: Bearer <PLAN_WEBHOOK_SECRET>` and `{user_id or email, plan, until, source}`. A payment provider (for example RevenueCat, connected to Apple and Google billing) calls it after a purchase, renewal or expiry. Off (404) until the secret is set; wrong secret is 401 (constant-time compare).
- **Cost view:** `GET /admin/costs`, same secret. Returns this month's model spend, calls and active AI users, cost per active user (the PRD KPI), per-task spend, stored photo bytes and an estimated storage cost, user and premium counts.

Known gaps:
- Continue on the paywall does not purchase: it says paid plans are not open. Switch to monthly and billing history are not built (need a provider). Price is a placeholder.
- No in-app purchase flow, receipts or provider account: needs App Store / Google Play products and a billing provider chosen by the owner. Price and trial are undecided.
- Free-trip retention, per-plan export limits and offline entitlements are not built.
- The cost view is an API only; there is no screen for it.

## Screens and components
- `apps/mobile/app/premium/index.tsx`, `compare.tsx`, `welcome.tsx`; `apps/mobile/lib/plan.ts` (shared `PlanInfo`, `loadPlan`, placeholder `prices`); limit card in `app/(tabs)/trips.tsx`.
- `apps/mobile/app/plan.tsx` (route `/plan`), linked from a "Plan" group on the Profile tab.

## Tests
- `apps/api/tests/test_plans.py`: free defaults, trip cap on creation only, webhook off/401/grant/lapse, cost view guarded.

*Last reviewed: 2026-12-04 against commit 7541f48 + uncommitted.*
