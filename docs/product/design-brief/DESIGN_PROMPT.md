# Vyago: design brief for the itinerary and the AI companion

Paste this whole file into the design AI, and attach the screenshots in `screens/` (named below). Last reviewed 2026-12-16.

---

## 0. What I want from you

Redesign two things and show them as wireframes (mobile, 390 x 844, dark theme first, light theme second):

1. **The itinerary** inside a trip (the day-by-day list). It works, but it does not look good: rows are heavy, the status model (planned, confirmed, booked) is hard to read at a glance, and the night cards, flights, hotels and empty slots all look like different widgets.
2. **The AI companion**, turned from a plain question box into a real **conversation with an assistant that visibly makes changes**. It should feel friendly, quick to react, and clearly informed about me. Whatever it recommends can be picked inside the chat and pushed into the itinerary, and I can tap anything in the itinerary and ask the AI about it. The two must feel like one thing.

Deliver: (a) a screen list with wireframes for every screen in section 6, (b) the states in section 7, (c) the motion spec in section 8, (d) one short user flow showing a full back-and-forth (section 9). Do not change what the buttons do (section 4); change how they look, where they sit and how they animate. If a change needs a new button or API, mark it **NEW** so I can pass it to engineering.

## 1. The product in one paragraph

Vyago (app code name Travel OS) is a trip organiser. A person has **trips** (called travel spaces). A trip has dates, **cities** (nights per city), **bookings** (stays, flights, activities, imported from email or added by hand), and an **itinerary** of dated items. **Discover** searches stays, flights, activities and food from providers. **Decisions** let trip members vote on options. The **companion** is an AI chat that answers from the person's saved data and can propose changes that they confirm.

## 2. Screenshots (current state, taken from the running app)

| File | What it shows |
|---|---|
| `screens/01-home.jpg` | Home: the trip card, a nudge "1 booking is not on your itinerary", nights, bookings and packing tiles. |
| `screens/02-trip-header.jpg` | Top of a trip: title, dates, city strip, quick actions. |
| `screens/03-itinerary-booked.jpg` | **The itinerary.** Tue 29 Dec: a booked flight (green outline, "Booked" pill, "Details ›"), an "Overnight travel" card. Wed 30 Dec: a booked hotel check-in at 15:00, then a "Staying at…" night card. Thu 31 Dec starts with another night card and a dashed empty slot. |
| `screens/04-booked-tile.jpg` | A booked item opened: the place's full tile (photo area, name, notes) with a green "Booked · 15:00" bar, a "Your booking · Booking.com" card (type, date, reference, "Booking details ›") and "Show on map". This page is the new behaviour: a booked row opens the place page, not the bare booking page. |
| `screens/05-discover-empty.jpg` | Discover with no live results (the dev machine has no provider keys). Filters row: Stays, Flights, Activities, Food, Coworking, Gyms, Trains & buses. In production this is a list of listing cards with photos and prices. |
| `screens/06-companion-empty.jpg` | The companion before anything is said: title, three suggestion chips, an empty card, a text box and a Send button. |
| `screens/07-companion-reply.jpg` | The companion after "Draft a whole itinerary for me": plain bubbles, no animation, no actions. |

Note for the screenshots: photos are dark squares in these captures because the dev machine has no image provider. In production the tile has a photo carousel, rooms, reviews and amenities. Design for real photos.

## 3. How the app is built (so your wireframes match what exists)

Stack: Expo (React Native) with Expo Router for screens, a FastAPI backend. The app is dark-first with light support, theme tokens in `components/theme`. Reusable pieces you can assume exist: `PressableScale` (press shrink), `Sheet` (bottom sheet), `Appear` (fade-and-rise on mount), `Button` (primary, secondary, quiet), chips, cards.

### 3.1 Screens and routes

| Screen | Route | Notes |
|---|---|---|
| Home | `/` (tab) | Trip card, nudges, tiles. |
| Discover | `/discover` (tab) | Search by city, dates, guests; tabs per category; results are tiles. |
| Companion | `/companion` (centre button of the tab bar) | The AI chat. |
| Spaces | `/spaces` (tab) | List of trips. |
| Trip hub | `/spaces/[id]` | Header, city strip, **itinerary**, bookings, members. |
| Listing tile | `/discover/listing?id&plan` | Full place page: photos, rooms, reviews, price, actions. |
| Flight tile | `/discover/flight?id&plan` | Flight page. |
| Booking | `/bookings/[id]` | The imported or manual booking record. |
| Decision | `/decision/[id]`, `/decision/new` | Vote on options, or push a thing to be decided. |
| Plan with AI | inside the trip hub | Drafts a whole itinerary. |

### 3.2 The itinerary data model (what a row really is)

An itinerary item has: `id`, `title`, `kind` (accommodation, flight, activity, place, other), `starts_at` (time, shown in the place's time zone), `status` (`planned`, `confirmed`, `completed`), an optional `booking_id` (this is what "booked" means), an optional `journey_id` (flights), an optional `listing` (the saved Discover tile: provider, name, price, rating, photos, coordinates), `latitude`, `longitude`, `location_label`, and `slot_id` (when it came from a decision).

So three independent facts describe a row:
- **Planned vs confirmed**: has the person decided to do it. Toggle.
- **Booked**: does a real booking record back it. Set by attaching a booking.
- **Time**: when. Defaults are given for AI drafts (e.g. stay 15:00, dinner 19:30).

Current visual language: planned = dashed outline in clay, confirmed = solid moss-green soft fill, booked = solid moss outline plus a "Booked" pill, completed = dimmed. The left rail has a dot per row; the line is **dotted until the day is confirmed, then solid green**.

### 3.3 Day structure (top to bottom inside each day card)

1. Day header: weekday, date; below it the city line ("In Munich" / "Hong Kong → Munich" on travel days) and "Next: Stuttgart from Mon 4".
2. A chip "No travel to Stuttgart yet · Sort out ›" when a city change has no flight/train.
3. The item rows (time on the left, rail with a dot, the card on the right).
4. **Night cards** ("Staying at MEININGER… · night 1 of 5") when the person is staying somewhere that night. Tapping opens the place.
5. **Suggested by a member** cards ("Anna has pushed a thing to be decided: …"), which open the decision.
6. A dashed **Open slot** card for empty time, which lets you add something.

### 3.4 Where things come from (connections)

- Itinerary rows are created by: Discover "Push to itinerary" (direct, no vote), a decision that gets decided, the AI draft push, a manual add, or booking import. Rows from a vote keep `slot_id`.
- The row's tile: a row opens `/discover/listing` with the row's saved `listing`. If none, one is built from the title and coordinates. The `plan` parameter tells the tile which row it came from, so the tile shows plan actions instead of "Push to itinerary".
- Photos: for stays on the hotel provider, `GET /stays/{hotelId}` returns photos, rooms with refund terms, reviews and booking links. For places with coordinates, `GET /places/photos?name&lat&lng` returns Google photos (monthly cap). A row without coordinates or a provider id shows a plain header until one is attached. (Design the empty photo state well; it is common.)
- Bookings: `GET /bookings/{id}` is shown inside the tile as "Your booking".
- The companion reads the same trip data server-side (itinerary, bookings, saved places, profile, spend), so it already "knows" what is on the itinerary. It currently does **not** remember earlier turns of a conversation (each question is answered alone) and chat history is lost when the app closes. Both are known gaps to design for (see section 7).

## 4. What every control does today (do not change behaviour)

### 4.1 Itinerary (trip hub)
- **Tap a row** opens the place tile with photos, rooms and reviews. Booked or not does not matter: the booking sits underneath the tile in a "Your booking" card. Exception: a booked **flight** opens its booking page; an unbooked flight opens a small item sheet.
- **Tap a night card** opens the stay it belongs to.
- **Open slot** opens add-to-itinerary. **Suggested by a member** opens the decision to vote.
- **Sort out ›** on the no-travel chip opens the trip alerts sheet.
- **Edit** next to the city strip edits the cities and nights.

### 4.2 The tile when opened from a row (`PlanActions`)
- **Confirm** (planned) sets the status to confirmed. It is a toggle: tapping again returns to planned. A confirmed, unbooked row shows a soft green state.
- **Time** is editable from here; saving updates the row's time.
- **Attach your booking** (sheet) lists the person's bookings that match the row; choosing one sets `booking_id` and the row becomes **Booked** with a green bar "Booked · 15:00".
- When booked, the tile shows **Your booking · {provider}** with type, date, reference, and **Booking details ›** which opens the booking page. The "Book on {provider}" link is hidden once booked.
- **Show on map** opens the map at the item.
- **Remove from itinerary** deletes the row (not the booking).
- Without a row (a Discover result opened from the list) the footer instead shows **Push to itinerary** (direct) and **Make a decision** (starts a vote), plus **Book on {provider}** (opens the provider's site; Vyago does not take payment).

### 4.3 Companion (today)
- Trip chips choose which trip it talks about (44 pt tall, selected state).
- Three suggestion chips fill the box: "What's planned tomorrow?", "Which nights are open?", "Draft a whole itinerary for me". The person still has to press Send.
- **Send** posts to `/ai/chat` with the message, the trip and the conversation id. The reply is one text bubble.
- Some replies carry a **proposal card** titled "Confirm action": add a stay, add a plan item, save a place, or **draft a whole itinerary**. A draft lists picks as tickable chips ("✓ 12-30 15:00 Stay: …"); turning one off excludes it. **Yes, go ahead** pushes the ticked picks to the itinerary as planned, unbooked items (nothing is booked); **Cancel** drops the card. Typing "yes / okay / go ahead" does the same.
- It answers only from saved data and says so when it does not know (weather, live prices, availability, flight status). It never invents bookings or prices.

## 5. The problems to solve

1. The itinerary row is one big bordered card whatever its state. Booked, confirmed, planned and open all compete visually; the day card inside a bigger card inside the page is boxes in boxes.
2. Flights, hotel check-ins, night cards and activities use different layouts.
3. The status model is learned, not seen. There is no quick overview of how much of the trip is booked.
4. The companion is a form, not a conversation: bubbles are flat, there is no sense of work happening, recommendations cannot be picked in the reply, and it cannot be asked about a specific item without typing the item's name.
5. Pushing something from the AI to the itinerary is a different mental step from pushing from Discover, and there is no visible result on the itinerary afterwards.

## 6. Screens to wireframe

1. **Itinerary, redesigned** (full trip, scrolling): a clearer day layout, a distinct but related look for flight, stay, activity, meal and night; a compact status system; a trip summary strip at the top (for example "12 items · 9 booked · 2 to decide · 3 open slots") that filters the list when tapped. Show planned, confirmed, booked, completed and open-slot rows side by side.
2. **Itinerary row, expanded/peek**: a quick sheet or inline expansion that shows the photo, time, status controls and an **Ask AI about this** button, so the person does not always have to leave the list.
3. **Place tile** (booked and unbooked variants): hero photo carousel, title, status bar, "Your booking" block underneath for booked items, rooms and reviews for stays, a persistent footer with the right actions per state, and an **Ask AI** entry.
4. **Companion conversation, empty state**: personal greeting that shows it knows the trip and the person (see section 10), contextual suggestions (not fixed chips), trip switcher.
5. **Companion conversation, active**: the full chat described in section 8 and 9.
6. **Companion with a pick set** (recommendations with choosable options, see below).
7. **Item-scoped chat**: opened from a row or tile, with the item pinned at the top as context.
8. **Push confirmation and result**: how an AI pick lands on the itinerary, and how the itinerary shows it as new.

## 7. States you must cover

- Loading (the model is thinking), streaming text, tool-working steps ("Checking your nights…", "Looking at stays in Munich…", "Placing 6 picks…").
- Empty (no itinerary yet), partial (some days empty), full.
- Error: the companion could not answer; a push partly failed ("4 placed, 2 were already there or outside your dates").
- No AI available (AI switched off in settings, or limit reached: free plan has daily and monthly caps). Show how the chat degrades to saved-data answers gracefully.
- No photos available.
- Long titles, long conversations, keyboard open.
- Dark and light.

## 8. Companion: the experience I want

### 8.1 Tone
Warm, brief, a little playful, never cute at the cost of clarity. It speaks like a well-travelled friend who has read my whole trip. It uses my name, my dates and my cities, remembers what I said earlier, and says "I don't know" plainly (no weather, live prices or availability). It never books or pays; it places things on the itinerary as **planned** and says exactly what changed.

### 8.2 Conversation mechanics (design these as components)
- **Bubbles**: user right, assistant left with a small avatar. Grouped, with timestamps on tap. The assistant message can contain text, **option cards**, **change receipts**, **follow-up chips** and **source tags** ("from your Booking.com reservation").
- **Option cards** (the key part): when the AI recommends things, each recommendation is a compact card inside the reply (photo, name, why-it-fits in one line, time, price hint, source). Each card has **Add to itinerary** (single tap, picks the suggested day/time, editable), **Details** (opens the place tile), **Ask more** (continues the chat about this card), and **Not for me** (feeds back into what it learns). A set of options can be multi-selected, with a sticky **Add 4 to itinerary** bar and a day/time picker per pick. The draft-itinerary proposal is the same pattern at day-by-day scale.
- **Change receipts**: after any change, an inline receipt ("Added: Dinner at Hofbräu, Thu 31 Dec 19:30 · planned") with **Undo** and **View on itinerary**. Undo is time-limited.
- **Follow-up chips** after each reply, specific to what was just said ("Cheaper options", "Something indoors", "Move it to Friday").
- **Pin an item as context**: a chip at the top ("Talking about: MEININGER Hotel, Wed 30 Dec") that can be dismissed.
- **Memory**: a small "What I know about you" sheet showing what the assistant is using (travel profile: language, budget, interests, food, stays, accessibility; this trip; recent choices). The person can see, edit and delete each fact. Make it obvious this is private.

### 8.3 Motion (spec each as trigger, duration, easing, reduced-motion fallback)
- Assistant avatar breathes while thinking; three-dot typing, then **text streams in** word by word.
- **Working steps**: a live checklist of what it is doing (reading itinerary, checking nights, searching), each tick animating to done, collapsing into the answer.
- Option cards rise and stagger in; selecting a card gives a small spring and a green check.
- **Push-to-itinerary transition**: the picked card visibly **flies/morphs** into a day on the itinerary (shared-element feel), the receipt appears, the trip summary strip counters tick up, and the new row on the itinerary pulses once and carries a small "New from Vyago" marker that fades after a few seconds.
- **Going the other way**: from an itinerary row, "Ask AI" opens the chat with the row's card sliding into the context chip; answers can change the row (move time, swap) with the row updating live behind the chat when it is a split/sheet view.
- Undo reverses the animation.
- Keep it fast (150 to 350 ms for most, longer only for the push morph), no motion that blocks input, and honour Reduce Motion with fades.

## 9. One flow to storyboard end to end

1. The person opens the companion from the tab bar on the Germany trip. Greeting: "Hi Andre, Munich is sorted till Mon 4, but Thu 31 and Fri 1 are open. Want ideas?" with contextual chips.
2. They say "something not touristy for New Year's Eve, we like food." It shows working steps, then **four option cards** (with photos and one-line reasons that cite their profile and trip) and follow-up chips.
3. They tap **Ask more** on one card ("Is that walkable from my hotel?"). The assistant answers using the hotel's location from the itinerary.
4. They select two cards and tap **Add 2 to itinerary**; a day/time picker defaults to Thu 31, 21:00, they accept. The cards fly into the itinerary, the receipt shows, and the strip counts up.
5. They switch to the itinerary, see the pulsing new rows (status **planned**), open one, tap **Confirm**, then **Ask AI about this**: "Do I need to book ahead?" The assistant answers in the item-scoped chat, offers "Remind me to book" (NEW) and "Find similar".
6. Back in the chat they say "Actually move dinner to Friday." The assistant changes the row and shows a receipt with Undo.

## 10. How accurate and personal the assistant must look

Wireframes must show evidence of understanding, not just claim it:
- Reasons on every recommendation that reference real facts ("You like street food; 8 min walk from your hotel; open until 23:00").
- It reuses facts the person already gave: travel profile, past choices, the bookings it can see, trip dates, nights per city.
- It surfaces gaps proactively (open nights, a city change with no transport, a booking not on the itinerary) as gentle suggestions in the empty state, never as nagging.
- It asks one short clarifying question when the request is ambiguous, instead of guessing.
- Honest uncertainty labels ("Not verified as bookable", "Prices from Plan, seen 16 Dec") remain visible.

## 11. Constraints (keep these)

- Mobile first, one hand, 44 pt minimum tap targets, readable at large text sizes.
- Existing tokens: a dark surface, a card surface, a muted surface, a moss-green accent for confirmed and booked, a clay/orange accent for planned and the centre companion button. You may refine the palette but keep the green = booked, dashed = not yet meaning, and keep the centre companion button in the tab bar.
- No payment inside the app. "Book on {provider}" always leaves the app.
- Anything the AI changes must be explicit, confirmable or undoable, and say what changed. Nothing is booked by the AI.
- All AI pushes land as **planned**, not confirmed.
- Accessible: every control has a text label, status is not conveyed by colour alone (use icon plus word), contrast checked in both themes.

## 12. Hand-off format

For each screen: the wireframe, the component list, which existing component it reuses (Sheet, PressableScale, Appear, chip, card), states, and the motion note. Mark every **NEW** control or API (for example: undo for AI changes, item-scoped chat, "What I know about you", remembering conversation history across sessions, per-card Add).

## Appendix: real endpoints behind the screens (for the engineer reading your hand-off)

| Purpose | Call |
|---|---|
| Read itinerary | `GET /itinerary?travel_space_id=` |
| Add direct from Discover or AI | `POST /itinerary/plans` |
| Confirm / unconfirm / time / listing | `PATCH /itinerary/plans/{id}` |
| Attach a booking | `POST /itinerary/plans/{id}/booking` |
| Remove | `DELETE /itinerary/plans/{id}` |
| Place photos | `GET /places/photos?name&lat&lng` |
| Stay details | `GET /stays/{hotelId}` |
| Booking | `GET /bookings/{id}` |
| Companion chat | `POST /ai/chat` (message, travel_space_id, conversation_id) returns reply and an optional proposal |
| Push an AI draft | `POST /travel-spaces/{id}/planner/push` |
| AI usage | `GET /ai/usage` |
