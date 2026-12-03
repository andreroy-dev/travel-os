# AI agent, revenue and pricing plan

Written 4 December 2026. Model prices below come from web searches of third-party trackers (sources at the end) and **must be checked on each vendor's pricing page before you rely on them**. Usage figures are my own assumptions, labelled as such. This is a planning document, not financial or legal advice.

## 1. What the agent does

The agent is the planner on top of the trip space. The user types or speaks ("10 days in Portugal in May, relaxed, two couples, mid budget"). It then:

1. **Understands**: turns the request plus the user's saved preferences into a structured brief (destinations, dates, group, budget, interests, pace).
2. **Plans**: drafts a day-by-day skeleton (cities, days, slot types such as stay, activity, meal, transfer).
3. **Fetches**: our code, not the model, calls the provider adapters (Viator, LiteAPI, Google Places, Aviasales, link providers) and ranks real listings with our own scoring.
4. **Proposes**: the result is saved to the trip space as **proposed** items with real provider cards. Nothing is booked or confirmed by the AI.
5. **Iterates**: the user or group says "swap the Tuesday museum for something outdoors". The agent changes only the proposal.
6. **Hands over**: when someone books on a provider's site, the confirmation comes back (forwarding, Gmail, upload) and the proposed item becomes **booked** automatically.

Principle from the PRD, kept: **AI proposes, code calculates, humans confirm.** The model never states a price, an availability or a distance it did not get from a tool result.

### Tools the agent may call (allow-list)

Read-only: `get_preferences`, `get_trip`, `list_itinerary`, `search_stays`, `search_activities`, `search_flights`, `search_places`, `get_weather`, `get_open_nights`.
Write, always as proposals needing a human tap: `propose_itinerary_item`, `propose_decision_option`, `propose_edit`.
Nothing in the tool list can delete data, move money, send messages, change roles or read documents.

### Where the model is allowed to work

| Task | Model class | Why |
|---|---|---|
| Classify intent, extract dates and entities, short chat replies, summaries | Small, cheap model | High volume, low difficulty |
| Build or revise a full itinerary, reconcile conflicts, explain trade-offs | Mid-tier model | Quality matters, low volume |
| Speech to text | Provider STT or the phone's own dictation | Start with on-device dictation (free) |

Route by task, not by user, so costs stay predictable.

## 2. The "firewall": what the AI can and cannot see

Treat the model vendor as an outside party and the model's output as untrusted.

**Never sent to the model**
- Wallet documents, passport and ID numbers, anything from `doc_crypto` (the existing protection stays absolute).
- Payment details, card data, bank details, tokens and keys.
- Other members' private data: per-person ledger balances, private expenses, notes marked private.
- Full raw emails. Only parsed fields (provider, dates, place) go in, as the Gmail review decision already says.
- Exact home address, phone number, email.

**Sent only as needed (minimised)**: first name or nickname, home country and city, budget band, interests, group size, trip dates and places. Never a user id or email.

**Controls**
1. **Server-side only.** The app never holds a model key and never calls a model directly. Everything goes through the API with the user's session.
2. **Per-user and per-trip permissions apply to tools.** A tool call runs as the user, through the same permission checks as the app (viewers cannot propose; non-members get 404).
3. **Prompt-injection defence.** Provider descriptions, reviews, email text and user-pasted content are wrapped as untrusted data. The model cannot call write tools directly from text found in them; writes are proposals the user sees and confirms.
4. **Quotas and rate limits.** Daily and monthly caps per user and plan (a limit of 30 a day exists today), a hard monthly spend cap per account, and a global kill switch.
5. **Audit.** Every tool call and proposal is logged with who, what and when (reuse the audit log). Prompts are not kept longer than needed; store the structured brief and result, not raw chat, unless the user opts in.
6. **Vendor terms.** Use API terms that say your data is not used for training, and set data retention to the shortest available. Disclose AI use and data handling in the privacy policy.
7. **Output checks in code.** Validate dates, currencies and totals deterministically; reject any itinerary item with no source listing or tool result behind it.
8. **Model gateway.** One internal interface (`complete(task, messages, tools)`) selects the vendor and model. Swapping vendors, adding a fallback, or moving a task to a self-hosted model becomes a config change.

## 3. Host your own model or use an API?

| | Hosted API (Anthropic, OpenAI, Bedrock and similar) | Self-host an open-weight model |
|---|---|---|
| Launch cost | Pay per use, near zero at low volume | A rented GPU bills the same busy or idle (reported about $1.50 to $4 an hour for an H100, over $1,000 a month always on; unverified) |
| Quality | Best models available, improve without work | Good open models, usually a step behind the newest closed ones |
| Operations | None | You run serving, scaling, upgrades, monitoring |
| Scaling spikes | Handled by the vendor | You must over-provision or queue |
| Data | Sent to a vendor (with retention controls) | Stays on your infrastructure |
| Lock-in | Low if you use a gateway | Low, but you own the work |

Sources broadly agree that self-hosting rarely wins on cost until usage is very high and steady (often cited at billions of tokens a month) and you have people to run it. It is more often a control or privacy choice.

**Amazon's new open-weight model, Ergo** (announced 1 December at re:Invent, so a few days ago rather than today): it is aimed at coding and agentic work, can be downloaded under a commercial licence (service providers earning over $20 million a year need a separate deal), and is offered on Bedrock at a reported $1 per million input and $3 per million output tokens (Amazon's own claim). One report says 1.1 trillion parameters; that is unverified. It does not fit this project: a model that size needs a multi-GPU cluster to self-host, it targets code rather than trip planning, and its Bedrock price is well above the small models below. Revisit it only if Amazon's pricing or a smaller variant changes the picture.

**Recommendation**
1. **Launch on APIs** behind the gateway. Cost scales with real use and you carry no idle GPU.
2. Use a small model for most calls and a mid-tier model only for full itinerary builds.
3. Use prompt caching (the user's preferences and system prompt repeat on every call) and batch pricing for background jobs such as nightly re-ranking.
4. **Revisit self-hosting** only if monthly model spend is a large share of revenue, you have steady load, and a data-residency or customer-contract reason appears. Even then, move only narrow tasks (classification, embeddings, speech) to small open models first.
5. Keep two vendors configured as a fallback for outages and price changes.

## 4. Unit economics (assumptions, not measurements)

Prices used (per million tokens, from the searches below; verify): small model about $0.10 input and $0.50 output; mid-tier about $2 input and $10 output. Cached input is far cheaper than these rates.

Assumed monthly use of one **heavy** subscriber: 4 full itinerary builds (about 30,000 input and 6,000 output tokens each) plus 100 chat turns (about 8,000 input and 500 output each).

| Setup | Model cost per heavy user per month |
|---|---|
| Everything on the mid-tier model, no caching | about $2.60 |
| Everything on the small model | about $0.13 |
| Routed: small for chat, mid-tier for builds, with caching | roughly $0.50 to $1.00 |

An average user will use far less. Model cost is therefore small next to other costs, so the real margin drivers are:

- **App store fees:** Apple and Google take a share of subscription revenue (historically 15% under their small-business or second-year programs and 30% otherwise; I could not confirm current terms, so check both).
- **Other API costs:** Google Places is billed per call beyond free caps; maps, speech-to-text, push, email, hosting (Render, Supabase) and error tracking.
- **Support and refunds.**
- **Free users:** the biggest hidden cost. Give free users a small AI allowance (for example 3 itineraries a month) and cap it.

### Pricing reference points

Competitor paid plans found: Wanderlog Pro about $40 a year, Layla about $49 a year, Stardrift about $9.99 a month or $99.99 a year. A premium tier priced at **$6.99 to $9.99 a month, or $49 to $79 a year**, sits in the market range.

Worked margin at $7.99 a month, a heavy user, after a 15% store fee and about $1 of model cost and $0.50 of other variable cost: $7.99 − $1.20 − $1.00 − $0.50 ≈ **$5.30, about 66%**. At a 30% store fee it is about 55%. Both stay healthy even if model cost doubled, so **do not self-host to save money at launch**; spend that effort on the product.

Run a real cost log from the first test users (tokens per feature, per user) and replace these assumptions within the first month.

## 5. How the app makes money

1. **Premium subscription** (main early revenue): unlimited or high-cap AI planning, more saved trips and members, offline itineraries and exports, price alerts, priority features. Free tier stays useful: the trip space, itinerary, decisions, ledger, wallet and a small AI allowance.
2. **Affiliate commissions** on booked trips (Travelpayouts, Viator, LiteAPI, Indian networks). Real but modest and unpredictable: some Indian hotel payouts are reported as a fixed few hundred rupees per sale, and Booking.com cut small affiliates in 2025. Treat it as a bonus, not the base.
3. **Partner and live-booking margin** once you hold partner status (LiteAPI, Viator Full, Duffel and others): commission or markup per booking. Later, and with the seller-of-record questions settled first.
4. **Sponsored listings** (clearly labelled), promoted places and tourism-board partnerships, once there is audience.
5. **B2B**: group and corporate trip tools, travel-planner accounts, white-label for agencies. Later.

Metrics to track from day one: activation (finished onboarding, first trip created), invited members per trip, AI plans per user, listings suggested into trips, confirmations imported back (the booking loop), free to paid conversion, model cost per active user, affiliate revenue per booked trip.

## 6. Build order for the agent

1. Model gateway with usage logging and spend caps (no agent yet).
2. Structured brief from onboarding preferences; deterministic itinerary skeleton from listings (works with no AI).
3. Agent that fills and revises the skeleton with the tool allow-list; proposals only.
4. Chat and voice entry; free allowance and paywall.
5. Cost dashboard and routing tuned from real logs.

## Sources

- [Claude Haiku 5.5 pricing, TechEnclave](https://techenclave.com/news/items/claude-haiku-5-5-launches-with-0-10-input-pricing-for-shorter-prompts), [Claude Sonnet 5.5 pricing, eesel](https://www.eesel.ai/blog/claude-sonnet-5-5-pricing), [Anthropic pricing page](https://platform.claude.com/docs/en/about-claude/pricing). Reported rates change above 100,000 tokens per request and the sources disagree on Sonnet cache-read cost.
- [OpenAI pricing](https://developers.openai.com/api/docs/pricing) (small-model prices conflicting across sources).
- Self-hosting break-even: [OpenRouter](https://openrouter.ai/blog/insights/self-hosted-llm-vs-api/), [FindStack](https://findstack.com/resources/self-hosted-llm-vs-api-cost), [arXiv 2509.18101](https://arxiv.org/html/2509.18101v3).
- Amazon Ergo: [TechCrunch](https://techcrunch.com/2026/12/01/amazon-releases-its-first-open-weight-model-ergo-to-protect-enterprise-exhaust/), [GeekWire](https://www.geekwire.com/2026/amazon-shifts-ai-strategy-with-new-open-weights-ergo-model-and-faster-trainium3sr-system/), [Amazon](https://www.aboutamazon.com/amazon-ergo).
- Competitor pricing: [Layla](https://layla.ai/blog/destinations/ai-trip-planners-tier-list).
