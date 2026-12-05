# UI/UX plan: foundation and whole-app pass

> Built on 2026-12-06 (phases 1 to 5, commit d27a666). It sets one design system that every screen and every future feature uses, redesigns trip expenses and splits, simplifies navigation, and lists the changes screen by screen. What shipped is recorded in `EDIT_LOG.md` and the feature pages.

*Written 2026-12-06 against commit 975486b. Status: built 2026-12-06 in d27a666.*

## 1. Where the ideas come from

The plan draws on three research passes: the Eleken article, a study of the apps below, and an audit of every screen in `apps/mobile`. The ideas that shape it:

| App | What it does well | What we take |
|---|---|---|
| Splitwise | Paid-by and split summary, green and red balances, a scrolling row of small action pills (2019 and 2021 redesigns) | Summary line for payer and split; small pills for secondary actions; balance colours |
| Tricount | Payer defaults to you, maths in the amount field, "My total" and "Trip total" pinned, settle a suggested repayment in place | Defaults, arithmetic, pinned totals, one-tap "Mark paid" |
| Settle Up | Tap a member's circle to start an expense they paid; default weights per member; long-press to duplicate | Member avatar row as a shortcut; per-member weights; duplicate |
| Revolut, Monzo | Split starts from a payment that already exists | "Split" on a booking instead of retyping its price |
| Cash App | Opens straight onto a number keypad | Add expense opens on the amount |
| Venmo | Mark paid outside the app; fewest transfers; (warning) Pay and Request looked alike | One primary add button only |
| Apple Pay, HIG | Check mark, sound and two haptic taps on one beat; haptics only for their meaning; user can turn them off | Haptics map and setting (section 3.4) |
| Monzo | Delight only for emotional moments ("if everything is a highlight, nothing is") | Celebrate settle-up and trip created, not every save |
| Airbnb | Browse before sign-in; living day-by-day itinerary; card-to-detail shared transitions; total price first | Itinerary spine, hero transitions, all-in price |
| TripIt | Import with no typing; visible Unfiled queue; leave-by reminders | Keep and polish import and review; "next up" card |
| Wanderlog | One + in the centre; map pins coloured by day matching the list; budget inside the trip | Day colours shared by list and map; money inside the trip |
| Google Maps | 5 tabs cut to 3; a draggable non-modal sheet over the map | Fewer top-level places; snap-height sheets |
| Hopper | Price alerts that sometimes say "wait"; (warning) FTC settlement in 2026 over hidden fees | Honest alerts; all-in price most prominent |
| Uber | Next-up surface ranked: time, then identity, then progress | "Next up" card on Home and in the trip |

Anti-patterns to avoid: blocking pop-ups for optional fields, hidden date controls, removing swipe actions, two lookalike primary buttons, stacked sheets, long lists with no search.

## 2. What is wrong today (audit summary)

Counts from the audit of about 50 route files:

- **Buttons:** one size only, a full-width 52pt pill. Screens stack them: four above the trip list, three per Discover result, three inside an itinerary gap prompt, sixteen on the living screen, one "Choose X" per decision option.
- **Press feedback:** about 70 chips, segments and tabs are plain `Pressable` with no visual press state and no haptic.
- **Haptics:** only `tap()` and `success()` exist, and `success()` is never called after saving in expenses, ledger, living, decisions, new booking, tools, Discover or people. Nothing for errors, deletes or warnings.
- **Visual drift:** 21 font sizes and no type scale; 7 places under 12pt (tab labels, stat labels, memories at 10pt); 21 corner radii (both 99 and 999 for pills); about 60 hard-coded colours outside the theme (`#fff` alone 144 times, nine one-off SpaceHub tile tints, a second red `#b3402a` in the ledger).
- **States:** four different loading patterns and none at all on ledger, decisions, activity, notifications and expenses. Errors from a sheet appear on the screen behind it (expenses, living). Empty states flash before data arrives (trips, ledger).
- **Gestures:** no swipe actions anywhere; a trash or Delete button is always visible on every money row. Sheets have a decorative handle but cannot be dragged and have no heights. Pull-to-refresh exists on two screens.
- **Money:**
  - Three screens write the same expense table: `expenses.tsx` (split by free-text names), `ledger/[id].tsx` (payer and share chips) and the living Money tab (always category "other").
  - Expenses cannot be edited, only deleted.
  - The category list is copied three times.
  - There are no trip categories: "Food" is stored as groceries, "Stay" as rent, "Activities" as entertainment.
  - Restaurant spend from the return loop lands under Activities.
  - Three budget surfaces: tools, living and expenses.
- **Navigation:**
  - SpaceHub has 11 tiles plus a "More tools" toggle, including adjacent "Expenses" and "Trip expenses" tiles.
  - The "Documents" tile opens the global wallet, not the trip's documents.
  - Profile is the only way into tools, plan, settings, notification settings and onboarding.
  - "Plan and usage" sits next to "Planner" and "Plan with AI".
  - Leave trip has three entry points, Gmail five and delete account two.
  - `add-stay` drops the trip context when it opens Discover.
  - "Archive a Space" on Trips does nothing.
  - AI entry points show even with AI off (Home banner, "Open slot").

## 3. Foundation: the design system

Everything new or changed uses these. They live in `components/ui.tsx`, `components/motion.tsx`, `lib/haptics.ts` and new files under `components/`.

### 3.1 Tokens

- **Type scale** (iOS sizes), exported as `type`:

  | Token | Size | Weight |
  |---|---|---|
  | display | 34 | 800 |
  | title1 | 28 | 800 |
  | title2 | 22 | 700 |
  | title3 | 20 | 700 |
  | headline | 17 | 600 |
  | body | 17 | 400 |
  | callout | 16 | 400 |
  | subhead | 15 | 400 |
  | footnote | 13 | 400 |
  | caption | 12 | 600 |

  Nothing below 12. The current Title (32/800) maps to display.
- **Spacing:** 4, 8, 12, 16, 20, 24, 32.
- **Radii:** 8 (inputs, small chips), 14 (rows, compact cards), 22 (cards), 999 (pills).
- **Colours:** keep paper, ink, moss, clay and danger. Add:
  - `surface` (replaces `#fff`) and `surfaceMuted`
  - `positive` and `negative` for money owed to you and money you owe
  - `warning`
  - eight category tints, from one set, used everywhere categories appear (rows, chips, charts, SpaceHub tiles)

  Every hard-coded hex moves to a token.
- **Elevation:** two shadow levels only, card and floating (FAB, sheet).

### 3.2 Components

| Component | What it is | Replaces |
|---|---|---|
| `Button` with `size` lg / md / sm and `variant` primary / secondary / quiet / danger | lg 52 (one per screen), md 44, sm 36 with a 44pt hit area | The single full-width 52pt pill. Width becomes `full` or `auto` |
| `IconButton` | 44pt round, icon only, accessibility label required | Ad-hoc back and ••• buttons, trash buttons |
| `ActionPills` | Horizontal scrolling row of sm pills for secondary actions | Stacks of full-width secondary buttons |
| `BottomBar` | Sticky footer that holds the screen's one primary action, above the home indicator and the keyboard | CTAs at the bottom of the scroll |
| `Fab` | Floating + for "add" on list screens (Money, Bookings, Memories) | Add buttons inside lists |
| `Chip` and `Segmented` | Press scale, selection haptic, selected state, 36pt tall | About 70 plain `Pressable` chips and tabs |
| `ListRow` | Leading icon or avatar, title, subtitle, trailing value or chevron; 56pt min; optional swipe actions | Hand-built rows and `MoneyRow` |
| `SwipeRow` | Swipe left to delete (red, with undo toast), swipe right for the main secondary action (edit, mark paid); full swipe commits with a medium haptic | Always-visible trash buttons |
| `Sheet` v2 | Drag to dismiss, medium and large heights, grabber plus a visible close X, errors shown inside the sheet, keyboard aware, never stacked | Current `Sheet` |
| `ScreenState` | One component for loading (skeleton shaped like the content, shown only after 300 ms), empty (icon, one line, one action) and error (message plus Retry) | The four loading patterns and missing states |
| `RefreshableScreen` | `Screen` with pull-to-refresh wired to the screen's loader | Two screens with refresh |
| `Avatar` and `AvatarStack` | Initials or photo with a stable colour per member | Plain names |
| `Money` | Formats with the currency symbol and locale ("€12.00", "-€4.50" in `negative`), tabular digits | "EUR 12.00" strings |
| `AmountInput` | Big centred amount, own keypad, accepts `12.5+8`, currency switch beside it | Text fields with decimal-pad |
| `CategoryIcon` | SF Symbol on the category tint | None today |
| `Toast` with action | Adds an Undo button; 250 ms in, 200 ms out, 4 s | Current toast |

### 3.3 Motion

Tokens in `motion.tsx`. Every animation respects Reduce Motion (fade or nothing).

| Interaction | Spec |
|---|---|
| Press | scale 0.97 in 100 ms; spring back, damping ratio 1, 250 ms |
| Chip or toggle select | stiff spring (stiffness 1400, damping ratio about 0.9) |
| Save or heart pop | 1 → 1.2 → 1, 350 ms, damping ratio 0.6 |
| Cards and hero | 450 to 500 ms, no bounce |
| Sheet | gesture-driven spring that keeps release velocity, damping ratio 0.9 to 1 |
| List insert and remove | `LinearTransition.springify()`, fade in 200 ms, fade out 150 ms |
| Loading | nothing under 300 ms, skeleton after; buttons show inline "Saving…" |
| Celebration | under 800 ms, skippable, only for settle-up all square, trip created and first import |
| Card to detail | shared title transition (exists) plus image hero where there is a photo |

Optimistic updates for toggles, deletes, mark paid and packing ticks. On failure the change rolls back, with an error haptic and a toast.

### 3.4 Haptics

One helper, `lib/haptics.ts`. It maps meaning to platform calls: iOS `expo-haptics`; Android `performAndroidHapticsAsync` constants (Confirm, Reject, Toggle On or Off, Segment Tick, Long Press, Gesture Start or End).

| Function | When | Never |
|---|---|---|
| `select()` | Chip, segment, picker step, keypad digit | Plain navigation taps, tab switches, scrolling |
| `light()` | Save or heart, pull-to-refresh threshold | Native switches and pickers (they have their own) |
| `medium()` | Long-press pickup, swipe passing its commit point | |
| `success()` | Server-confirmed outcomes: expense saved, settled up, trip created, booking imported, invite accepted | Routine button presses |
| `warning()` | Price alert, change queued offline, shares do not add up yet | |
| `error()` | Validation failure, save failed, rollback | |

A **Haptics** switch in Settings, stored on the device and on by default. Meaning is never carried by haptics alone, because iOS turns them off in Low Power Mode and while dictating.

### 3.5 Install

- `react-native-gesture-handler`, via `npx expo install` after checking the Expo v58 docs. It is used for swipe rows and the draggable sheet.
- Nothing else. Blur, Lottie and Live Activities are out of scope (section 8).

## 4. Trip money: expenses and splits redesign

### 4.1 One place per job

- **Trip Money** (`ledger/[id]`, renamed "Money" in the UI) is the only place to add, split and settle a trip's spending. The two SpaceHub tiles "Expenses" and "Trip expenses" become one "Money" tile.
- **Spending** (`expenses.tsx`) becomes a read-mostly overview across trips and months: totals, by category, budget pace. Its + opens the same add sheet with the trip preselected. The free-text "Split with" field goes away.
- **Living Money tab** uses the same add sheet and the same rows, with a category picker. No more hard-coded "other" and "rent".
- **Budget:** one budget per trip, set and shown on Trip Money. The tools screen links to it instead of holding its own. Living keeps its monthly budget, which is a separate concept.

### 4.2 Trip Money layout (top to bottom)

1. **Balance header:** "You're owed €84.20" in `positive`, or "You owe €12.00" in `negative`, or "All square". Underneath, "My total €310 · Trip total €1,240".
2. **Settle-up suggestions:** each one is avatar → arrow → avatar with the amount and a sm "Mark paid" button. It uses fewest transfers by default, with a "Direct debts only" toggle. "+2 more" expands in place. Marking paid is optimistic, then a success haptic, a toast with Undo, and a short celebration when the last debt clears.
3. **ActionPills:** Balances, By category, Budget, Currencies. Each opens a sheet.
4. **Member row:** avatars with their net balance underneath. Tapping one starts an expense with that person as payer (from Settle Up).
5. **Search field** (appears once there are more than 10 expenses) and a filter chip row: All, Mine, by category.
6. **List** grouped by day with sticky day headers. Each row shows:
   - leading: category icon on its tint
   - title
   - subtitle: "Ana paid €60 · 4 people"
   - trailing: your share ("you lent €45" in `positive`, "you owe €15" in `negative`, "not involved" in muted)
   - a small "Settled" mark on settlement rows

   Swipe left deletes, with an Undo toast. Swipe right opens edit. Tap opens a detail sheet. Long-press duplicates.
7. **Activity** stays as a second segment (Expenses | Activity).
8. **Fab +** at the bottom right. There are no add buttons in the list.

### 4.3 Add or edit expense sheet

- Opens at the medium height with the **amount focused** on the `AmountInput` keypad. The currency defaults to the trip's.
- Below the amount:
  - **What for:** an optional title, with category chips under it. Picking a category fills the title if it is empty.
  - **One summary line:** "Paid by **you** · split **equally** between **4**". Tapping "you" opens the payer avatars inline. Tapping "equally" opens split modes (Equal, Exact, Percent, Shares) with each member's row and a live "€3.20 left to assign" counter. The counter turns `warning` and plays the warning haptic until the shares add up. Save stays disabled with the reason shown, never a pop-up.
  - **Date chip:** "Today", tap to change. Visible, not hidden in a corner.
  - **Receipt:** optional photo, stored as now.
- Members can carry a default weight (for example 2 for a couple), and people who left can be excluded from new expenses.
- **Save:** the button shows "Saving…", then the sheet closes, the row slides into the list, and you get a success haptic. Errors show inside the sheet.
- **Edit:** the same sheet, filled in. This needs a new `PATCH` endpoint for ledger expenses; today there is only delete.
- **Split from a booking:** bookings with a price get a "Split this" action that opens the sheet with the amount, currency, title and category filled in.

### 4.4 Categories

- **API:** extend `CostCategory` (`apps/api/app/models/living.py`) with the trip values eating_out, accommodation, activities, flights, local_transport, shopping and fees, keeping the existing living values.
  - Add a migration and keep old rows valid.
  - Point the return-loop restaurant mapping at eating_out.
  - Add tests.
- **Mobile:** one source, `lib/categories.ts`, holding id, label, SF Symbol and tint, plus which categories apply to trips and which to living. It replaces the three copies.
- **Fix the relabels:** "Food" (groceries) and "Eating out" become separate categories. Stay is accommodation, not rent.

## 5. Navigation and information architecture

- **Tab bar:** keep Home, Discover, AI centre, Trips, Profile. Tab labels go from 11pt to 12pt. The AI tab stays hidden when AI is off, and every other AI entry point is gated the same way (Home banner, "Open slot", "Plan with AI").
- **Inside a trip (SpaceHub):**
  - Six primary tiles: Itinerary, Bookings, Money, Places, Documents, People. People appears only on group trips.
  - The rest go in a "More" sheet: Packing, Clocks and converter, Decisions, Planner, Memories, Activity, Calendar export.
  - Tiles use the category tint set.
  - "Documents" shows this trip's documents and links to the full wallet.
  - Packing and clocks move from the global tools screen into the trip.
- **Leave trip:** only in the trip's ••• menu. Remove it from the bottom of the trip screen and from People.
- **Profile becomes grouped list rows:**
  - Account
  - Travel preferences
  - Connections: Gmail, forwarding and import in one place, replacing five scattered Gmail entry points
  - Notifications
  - Haptics and motion
  - Privacy and data, with the single delete-account path
  - Subscription: the screen now called "Plan and usage" is renamed to remove the clash with Planner
  - Help
- **Trips tab:**
  - Only "+ New trip" stays as a primary button. "Connect Gmail", "Join invite" and "See Premium" become one dismissible suggestion card.
  - "Archive a Space" goes away, because archiving lives in each trip's ••• menu.
  - The empty state waits for loading to finish.
  - Trip summaries load in one request instead of one per trip (needs a small API change).
- **Headers:** every pushed screen gets a real title. Register `planner/[id]` and `document/share/[id]` in the stack.
- **Context:** `add-stay`'s "find a place" pushes Discover with the trip preselected instead of replacing the screen. Fix the dead "Archive a Space" button (removed above).

## 6. Screen by screen

Each screen also gets the foundation changes: tokens, `Chip` and `Segmented`, `ScreenState`, pull-to-refresh where it lists server data, haptics from the map, and no stacked full-width buttons.

| Screen | Changes |
|---|---|
| Home | Error state with Retry. A "Next up" card at the top: the next flight, check-in or plan item with time-to-go, tappable. Plan rows become tappable. AI banner gated. Ticket labels 12pt. Pull-to-refresh. |
| Trips | As in section 5. Filters become `Segmented` with select haptic. Trip cards show dates, a member avatar stack and your balance. |
| Discover | Each result is one card with the price as the main number (all-in where known) and a sm "Save" heart (light haptic, pop) plus a ••• for "Send to trip" and "Open". Category chips get feedback. "Save a link" moves to the header. |
| AI companion | Composer pinned above the keyboard. Chips get feedback. Proposal cards get Confirm (sm primary, success haptic) and Dismiss (quiet). |
| Profile | Grouped rows (section 5). Delete account asks once, in Privacy and data. |
| Trip (spaces/[id]) | SpaceHub with 6 tiles plus More. Day chips with select haptic. Gap and move prompts become one compact card with ActionPills. Item sheet uses Sheet v2 with Delete as a danger sm button. "Open slot" gated on AI. |
| Trip Money (ledger) | Section 4. |
| Spending (expenses) | Overview of totals, by category and budget pace; Fab opens the shared add sheet; skeleton loading. |
| Living | Section tabs become `Segmented`. The Money section uses the shared add sheet and rows. Each section has one primary action and the rest as pills. Errors inside the sheet. |
| Bookings list and detail | Swipe rows; "Split this"; Delete as a danger button with confirmation; status as a chip. |
| New booking | Type first as a segmented control, then only that type's fields. From and to use place pickers, not free text. Success haptic and toast. |
| New trip | One flow, the wizard. Pills become `Chip`. The invite step has one primary action and a quiet "Skip". Success celebration when created. |
| Add stay, add journey | Steppers get select haptics. Journey from and to use the place picker. "Find a place" keeps the trip. |
| Decisions, compare | Each option is a row with rating and price; a sm "Choose" on the row, success haptic. Rating out of 10 becomes a 1 to 10 segmented control. Loading state. |
| Planner | Registered header, AI gate kept, loading state. |
| Memories | 10pt and 11pt text raised to 12pt. Viewer controls become `IconButton`. Colours tokenised. |
| Wallet | One unlock button. Documents filter by the current trip when opened from a trip. |
| Tools | Budget links to Trip Money. Packing items get swipe to delete and optimistic ticks with select haptic. |
| Notifications | Empty and error states. "Mark all read" in the header. Swipe a row to mark read. |
| Notification settings | Quiet hours use a time picker, not "HH:MM" text. |
| Settings, username, plan | `ScreenState` instead of "Loading…" text. Plan renamed Subscription. |
| Privacy pages | Destructive actions use the danger variant. Typed confirmation stays for delete account and delete all documents. |
| Sign-in, invite, join | Resend as a sm quiet button. Join accepts a pasted link or a scanned QR. Invite has one primary action. |
| Import confirmation, sync, merge | One primary action each. `sync` uses `confirmAction` like the rest. Merge cards get press feedback. |
| Map | Pins and list use day colours; the bottom sheet snaps to two heights over the map. |
| Onboarding | Section 7. |

## 7. Onboarding and permissions

- **Shorter first run:** keep the six questions that change what the app shows on day one:
  1. home city and airport
  2. passport
  3. who you travel with
  4. budget level
  5. currency
  6. interests

  The other ten move to a "Finish your profile" card on Profile and to contextual asks. For example, flight preferences are asked the first time you search flights.
- **Progress bar and Back on every step**, with resume, as now.
- **Notification permission** is asked after the first trip is created or the first booking imported, with a priming screen first ("Get leave-by reminders and price drops"). Never at launch.
- **Gmail connect** is offered after the first trip, with what it reads and what it never does.
- **Browse before sign-in** (Airbnb pattern) is noted but not in this plan, because the app's data is all per-user. It is a separate decision.

## 8. Not in this plan

- Live Activities, Wallet passes and home-screen widgets: they need native modules and a dev build.
- Lottie or animated 3D icons.
- Dark mode: the tokens make it possible later.
- Receipt text reading (OCR).
- Browse before sign-in.

## 9. Order of work

Each phase is a separate commit with its docs updated.

1. **Foundation:**
   - tokens
   - Button sizes, IconButton, ActionPills, BottomBar, Fab
   - Chip and Segmented
   - haptics helper and setting
   - motion tokens
   - ScreenState
   - Money
   - install gesture-handler; SwipeRow; Sheet v2
   - Toast with undo
2. **Money:** categories (API, migration, tests and `lib/categories.ts`), the expense PATCH endpoint, Trip Money, the add and edit sheet, AmountInput, Spending overview, the living Money tab, and Split this on bookings.
3. **Navigation:** SpaceHub tiles and More sheet, Profile groups, the Trips tab, headers, single leave, AI gating, context fixes.
4. **Screen pass:** every row in section 6 not already covered. Colours and font sizes tokenised, checked by a grep with no remaining hex literals or sizes under 12 outside `ui.tsx`.
5. **Onboarding and permissions** (section 7).

## 10. How each phase is checked

- `npx expo lint` and `npx tsc --noEmit` in `apps/mobile`, and the API tests for any API change.
- The web preview for every changed screen, with screenshots of before and after for the key screens (Home, Trip, Trip Money, add sheet, Trips, Profile).
- Haptics and gestures checked on a device through Expo Go, because the web preview has neither.
- Docs: feature pages, `mobile-app.md`, `api-reference.md` and `data-model.md` where they change; an EDIT_LOG row per commit.

## 11. Decisions for the owner

| Decision | Default in this plan |
|---|---|
| Extend the expense category enum (API and migration) | Yes, add the seven trip categories |
| Merge "Expenses" and "Trip expenses" into one trip Money screen | Yes |
| Cut onboarding from 16 steps to 6 | Yes, the rest move to a profile card |
| Install `react-native-gesture-handler` | Yes |
| Haptics on by default with a switch in Settings | Yes |
