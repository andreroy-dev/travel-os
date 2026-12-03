# Design brief for Claude Design: the screens still needed

Written 4 December 2026. Paste the prompt in section 3 into Claude Design, with the existing 14 wireframes attached as the style reference.

## 1. What your 14 wireframes already cover

Travel Companion chat with an action confirmation, Compare & book (link-out cards), Discover (categories, curated, near you), Place detail, Expenses (personal budget), Home (active trip), Long-stay home, Map, Memories, Welcome (travel mode), Profile (utilities), Trip detail (itinerary), Trips list, Travel Wallet.

Style I will keep: deep teal and coral on warm cream, large rounded cards, pill filters, coral centre AI button in a five-item tab bar (Home, Discover, AI, Trips, Profile), small caps status tags. Two things to settle: the app name is still "[APP NAME]", and the profile is currently a utilities grid, while the product now needs usernames and a preferences summary.

## 2. What is missing, in priority order

**A. Onboarding (build first).** Only the first Welcome screen exists. Needed: a sequence of single-question screens with progress, skip and back, and a final "you're set" screen. Questions: home city and nearest airport; who you travel with and usual group size; trip length and date flexibility; budget level and typical nightly spend; stay type and must-haves; what matters most for stays (price, rating, closeness); flight preferences (direct only, time of day, cheapest versus fastest); interests; pace; climate; food and dietary needs; accessibility; provider region priority; notifications. Also sign in and sign up, and the profile summary that replaces the cluttered preferences page.

**B. Discover as a marketplace.** Flights, stays and activities results: card with photo carousel, provider badge, price with basis ("per night, seen 4 Dec"), rating with review count, distance; sort sheet (cheapest, best rated, closest, best match); filters; stay detail with room types and rates; flight card with stops, duration, times; activity card with duration and what's included; provider link card for link-only providers with the affiliate disclosure; empty, loading and error states; offline.

**C. Suggest to a trip and shared decisions.** "Suggest to a trip" sheet (pick space, pick or start a decision, short note); decision list; decision screen with option cards (photo, provider, price, rating, "Suggested by Maya", "View on provider"), voting, viewer state (votes not counted), tie state, owner's final call, decided and booked states.

**D. Booking comes back.** After a hand-off: "Did you book?" prompt; forwarded or imported confirmation arriving as a pending booking; one-tap "this is the booking for [option]"; item turning to Booked; pending-booking questions (missing date, too long, in the past).

**E. AI planner.** Speak or type entry; brief confirmation (destination, dates, group, budget); generating state; draft itinerary of proposed items per day with swap, remove, keep; "proposed" versus "confirmed" styling; usage limit reached and upgrade prompt.

**F. Group and trust.** Members and roles (owner, editor, contributor, viewer); invite flow (personal single-use link); join screen for an invited person (they join as viewer); role change; removed or revoked states.

**G. Money in groups.** Add expense with four split types (equal, exact, percent, shares); settle up; expense by someone else that excludes you, greyed with a note; multi-currency.

**H. Privacy and data.** Document vault states (locked, biometric prompt, masked ID number, grant access to a person, retention setting); connected accounts (Gmail, forwarding address); AI and data permissions screen; data export and delete.

**I. Business screens.** Premium paywall (free versus premium, monthly and yearly); AI allowance meter; subscription management.

**J. System.** Notifications inbox, create-trip flow, settings, empty states for every list, skeleton loading, error and no-connection states, app icon and name lockup.

**K. Design system and motion.** One sheet of colour tokens, type scale, spacing, radii, shadows, components (button, chip, card, sheet, tag, list row, tab bar, empty state) and a motion spec (durations, easing, onboarding transitions, sheet and card animations, list reordering, vote feedback, success states).

## 3. The prompt to paste into Claude Design

```text
I'm designing a travel app for global use, in the same visual style as the 14 attached wireframes (deep teal and coral on warm cream, rounded cards, pill filters, centre AI button, five-item tab bar). Keep that style exactly. Design the screens listed below as mobile screens (390 wide), light mode first, with realistic content (use Bali, Lisbon, Tokyo and Mumbai examples, prices in local currency where sensible). For every screen show the default state, and add loading, empty and error variants where marked.

The product: a trip space where friends plan together. Anyone can browse flights, stays and activities in Discover. A member can suggest a listing into a trip as a decision, the group votes, the owner decides, then the traveller leaves to the provider's site only to book and pay, and the confirmation comes back into the app. An AI planner turns a spoken or typed request into a day-by-day draft of proposed items that the group confirms. Roles: owner, editor, contributor, viewer. People who join by invite start as viewers. The AI never books or confirms anything; it proposes and a human confirms. Make "proposed", "voted", "confirmed" and "booked" four clearly different visual states.

Please design, in this order:

A. Onboarding: sign in and sign up; a flow of single-question screens, each with progress, back and skip: home city and nearest airport; who you travel with and group size; trip length and date flexibility; budget level and nightly spend; stay type and must-haves (kitchen, workspace, pool, quiet, pet-friendly); what matters most for stays (price, rating, closeness); flight preferences (direct only, time of day, cheapest versus fastest); interests; pace; climate; food and dietary needs; accessibility; provider region priority; notifications; a final "you're set" screen. Make it feel sleek and animated: describe the transition between questions and what animates on selection.
B. Discover marketplace: results for stays (photo carousel, provider badge, price per night with "seen 4 Dec", rating and review count, distance), flights (times, stops, duration, price, "recent price, check live"), and activities (duration, what's included, rating, price); a sort sheet (cheapest, best rated, closest, best match); a filter sheet; stay detail with room types and rates; a link-only provider card with the affiliate note; loading, empty, error and offline variants.
C. Suggest to a trip: the bottom sheet (choose trip, choose or start a decision, short note); decision list; decision screen with option cards (photo, provider, price, rating, "Suggested by Maya", "View on provider"), voting, a viewer's view where votes are not counted, a tie state, the owner's final decision, decided and booked states.
D. Booking comes back: the "Did you book?" prompt after returning from a provider; a pending booking from a forwarded email with the one-tap "this is the booking for [option]"; the item becoming Booked; pending-booking questions (missing date, suspiciously long, in the past).
E. AI planner: speak or type entry; a brief confirmation card (destination, dates, group, budget); the generating state; the draft itinerary by day with proposed items showing swap, remove and keep; a "limit reached, upgrade" state.
F. Group: members and roles screen; the invite sheet (personal single-use link); the screen an invited person sees on joining (as viewer); role change sheet; revoked and removed states.
G. Group money: add expense with four split types (equal, exact, percent, shares) and validation errors; settle up; an expense by someone else that excludes me, greyed out with a note; multi-currency balances.
H. Privacy: document vault locked with a biometric prompt; a document with masked ID number; granting a person access; retention setting; connected accounts (Gmail, forwarding address); AI and data permissions; export and delete my data.
I. Premium: paywall with free versus premium, monthly and yearly; AI allowance meter; manage subscription.
J. System: profile with username and a compact preferences summary with "Edit" (replaces the cluttered preferences page); notifications inbox; create-trip flow; settings; empty states for trips, decisions, expenses and wallet; skeleton loading; no-connection state.
K. Finish with a design-system sheet (colour tokens, type scale, spacing, radii, shadows, components) and a motion spec (durations, easing, transitions between screens, sheet and card animations, vote feedback, success states), plus an app icon and name lockup using the placeholder name until I choose one.

Rules: one primary action per screen; at least 44 pt tap targets; text readable at large font sizes; never imply a price is live unless the provider says so; label sponsored or affiliate links clearly; give every list an empty state.
```

## 4. What to send back

The frames (or exports) per group A to K, plus the colour and type tokens as text if Claude Design produces them. Send A first: I can build onboarding from A alone, while B to E unlock the provider and AI work. If you have a preferred app name, include it.
