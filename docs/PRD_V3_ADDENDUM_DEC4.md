# Travel OS PRD v3, addendum for 4 December 2026

Paste each item into the PRD at the section named. These are product decisions, not built features, unless stated.

## A. Revise PRD 2.3: staged booking policy

Replace "Travel OS never books" with:

- **Now:** the traveller is handed to the provider to book and pay. The confirmation returns to the app and links to the decision and itinerary item.
- **Later, optional:** embedded booking where the provider remains merchant of record, enabled per provider by a `bookable_in_app` flag. Not required for launch and not relied on.
- **Not planned early:** Travel OS acting as seller.
- The product must be fully usable for planning without leaving the app. Leaving is only to pay.

Detail: `docs/PROVIDER_INTEGRATION_PLAN.md` sections 4a and 4b.

## B. Discover and provider system (section 6, section 8)

- Discover lists stays, flights, and activities, tours and guides, filtered by destination and the user's home region, sortable by price, rating, closeness or best match (user-editable default).
- Anyone can view. A contributor or above can "Suggest to a trip", creating a decision option showing provider, photo, price with date seen, rating and a link out. The group votes; the owner decides.
- Providers are tiered: live data (LiteAPI, Viator, Google Places, Aviasales data), pre-filled link (Booking.com, Agoda and others) and closed. Global providers first, India next (Booking.com, Agoda, then MakeMyTrip family).
- Itinerary item and decision option status: proposed, voted, confirmed, booked.
- Prices are indicative and show when they were seen. Sorting by price applies only to live-data providers.

## C. Onboarding collects planning inputs (section 3)

Onboarding is a short animated flow of single-question screens, each skippable, writing to preferences: home city and nearest airport, travelling party and group size, trip length and date flexibility, budget level and nightly spend, stay type, must-haves and stay priority, flight preferences, interests, pace, climate, food and accessibility needs, provider region priority. The profile screen shows a compact summary with "Edit".

## D. AI planning agent (new section, Release 3)

- The user types or speaks a trip request; the agent builds a structured brief and a day-by-day draft, code fetches and ranks real listings, and results land in the space as **proposed** items.
- Principle kept: AI proposes, code calculates, humans confirm. The model never states prices, availability or distances not returned by a tool.
- The agent has a fixed tool allow-list; writes are proposals only. It cannot delete, move money, message people, change roles or read documents.
- Never sent to a model: wallet documents, identity numbers, payment data, other members' private ledger data, raw emails. Others are minimised.
- All model calls go through one internal gateway with per-user quotas, a spend cap, a kill switch and audit logging, so vendors and models can be swapped.
- Hosting: hosted API at launch with a small model for routine calls and a mid-tier model for full builds; self-hosting is revisited only at sustained high volume or for a data-residency requirement.
- Voice is the phone's speech-to-text feeding the same input.

Detail and cost model: `docs/AI_AGENT_AND_BUSINESS_PLAN.md`.

## E. Monetisation (Release 7)

- Premium subscription (main early revenue), with a useful free tier and a capped free AI allowance. Working price range to test: $6.99 to $9.99 a month or $49 to $79 a year.
- Affiliate commissions as a bonus, partner margin once partner status exists, labelled sponsored listings and B2B later.
- Track: activation, members invited per trip, AI plans per user, suggestions into trips, confirmations imported, free to paid conversion, model cost per active user.
- Pricing figures are assumptions from third-party sources and must be checked before launch.
