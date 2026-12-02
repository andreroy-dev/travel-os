# Test sheet: time zones, nightly sync, cancellation reviews, forwarding, travel profile

What shipped in this round, and what to check. Section 5 covers Phase 2 C1 (profile fields).
Staging API: https://travel-os-mh5v.onrender.com. Use Expo Go against staging unless a row says "local".

Tick each box. Write anything odd in the Notes column.

## 0. Before you start

| # | Do this | Expect | ✓ | Notes |
|---|---|---|---|---|
| 0.1 | Open https://travel-os-mh5v.onrender.com/api/v1/health | `ok` (first load may take ~1 min while it wakes) | ☐ | |
| 0.2 | Run the time zone backfill once against staging (see "Backfill" below), first with `--dry-run` | The dry run lists your old imported bookings with their zone and new time; the real run says "Updated N bookings" | ☐ | |
| 0.3 | Reload the app in Expo Go on each phone | It opens, signs in, trips load | ☐ | |

**Backfill.** Old imported bookings stored the email's clock time as if it were UTC. The backfill re-reads them in the place's own zone. It only touches bookings without a zone, so running it twice is harmless. Render's free plan has no shell, so run it from your Mac with the staging database URL (from Render → travel-os → Environment, or Supabase). Don't paste it anywhere else.

```bash
cd apps/api && DATABASE_URL='<staging database url>' uv run python -m app.jobs.backfill_timezones --dry-run
```

```bash
cd apps/api && DATABASE_URL='<staging database url>' uv run python -m app.jobs.backfill_timezones
```

## 1. Times in the place's local time

| # | Do this | Expect | ✓ | Notes |
|---|---|---|---|---|
| 1.1 | Open a trip with a flight between zones (e.g. Dubai → London) | Departure shows Dubai time, arrival shows London time. Both match the airline email | ☐ | |
| 1.2 | Open that flight's booking page | "Starts" and "Ends" match the email exactly, not shifted by your phone's zone | ☐ | |
| 1.3 | A hotel abroad: check-in / check-out times | Match the hotel email (e.g. 15:00 / 12:00) | ☐ | |
| 1.4 | Change the phone's time zone in Settings, reopen the app | Booking times stay the same (they're tied to the place, not the phone) | ☐ | |
| 1.5 | Overnight flight that lands the next day | The trip day list shows the arrival on the right date | ☐ | |
| 1.6 | Today tab / living view during a trip | "Now" and "Next" pick the right item for the local time | ☐ | |
| 1.7 | Profile → Time zone, then travel (or change the phone's zone) and reopen | Shows the phone's current zone while "Follow my phone's time zone" is on (see 5.2) | ☐ | |

## 2. Nightly Gmail sync and morning summary

Runs every 15 minutes from GitHub Actions (Actions tab → "Daily sync"). Each inbox syncs once after its owner's local midnight. The summary push waits until 08:00 local time.

| # | Do this | Expect | ✓ | Notes |
|---|---|---|---|---|
| 2.1 | GitHub → Actions → Daily sync → Run workflow | Run goes green and prints `{"status":"started"}`; Render logs show `POST /api/v1/jobs/daily-sync` → `202 Accepted` | ☐ | |
| 2.2 | Leave the schedule running for an hour | A green run every ~15 min (GitHub can delay scheduled runs by a few minutes) | ☐ | |
| 2.3 | Get a new booking email into Gmail during the day, don't tap "Sync now" | After your local midnight it's imported; next morning at 08:00 one push says e.g. "1 new booking" | ☐ | |
| 2.4 | A night with no new booking emails | No push at all | ☐ | |
| 2.5 | Tap "Sync now" around midnight | No duplicate bookings; no error | ☐ | |
| 2.6 | Read the summary in the app before 08:00 | The 08:00 push is skipped | ☐ | |
| 2.7 | Gmail token expired (Google testing mode expires them after 7 days) | A "Reconnect Gmail" item appears in notifications; reconnecting fixes the next run | ☐ | |

## 3. Cancellation and change reviews

Test with **Profile → Import a PDF or pasted confirmation** (or Trip → Import): paste a real cancellation or change email for a booking you already have. Nothing changes until you decide.

| # | Do this | Expect | ✓ | Notes |
|---|---|---|---|---|
| 3.1 | Paste a cancellation email for an existing booking | A review card shows on the Today tab, the trip and the booking page. The booking is not changed yet | ☐ | |
| 3.2 | Tap "Mark as cancelled" | Booking shows a red "Cancelled" banner, stays in the trip for your records | ☐ | |
| 3.3 | Cancelled booking that has a shared cost | You're asked: "Mark refund pending", "Remove the cost" or "Leave costs as they are". Each does what it says in Trip expenses | ☐ | |
| 3.4 | Paste a change email (new date or time) | Card shows old vs new in the place's local time | ☐ | |
| 3.5 | Tap "Update the booking" | Booking and trip days show the new time | ☐ | |
| 3.6 | Repeat and tap "Keep it as it is" | Card goes away, booking unchanged | ☐ | |
| 3.7 | Paste a cancellation that doesn't name the booking clearly | Card says "We could not tell which booking this is about" → "Choose the booking" lists your bookings; "Ignore this email" dismisses it | ☐ | |
| 3.8 | Group trip: someone else's email cancels a shared booking | Both people see the card ("Waiting for … or the trip owner to decide"); either one can decide, once | ☐ | |
| 3.9 | Paste the same cancellation twice | Only one card | ☐ | |

## 4. Forwarding address with sender checks (local only for now)

Staging has no inbound mail domain yet, so the Profile card is hidden there (check 4.1). The rest runs locally: start the API with the `api-forwarding` preview config and the app with `mobile-web-local`.

| # | Do this | Expect | ✓ | Notes |
|---|---|---|---|---|
| 4.1 | Staging: Profile | No "Forward confirmations" card (correct until a mail domain exists) | ☐ | |
| 4.2 | Local: Profile | Card shows `trips+…@in.travelos.test`, "Copy or share" works | ☐ | |
| 4.3 | Forward from your sign-in email (local: POST to `/api/v1/emails/inbound` with header `X-Inbound-Secret: preview-secret`) | Imported straight away; sign-in email is listed as allowed | ☐ | |
| 4.4 | Forward from an unknown inbox | Held. Card asks "Is … yours?" with how many emails are waiting | ☐ | |
| 4.5 | "Yes, that's me" | Held emails import; inbox moves to the allowed list | ☐ | |
| 4.6 | "Not me" on another unknown inbox | Its held mail is dropped; it shows as Blocked; "Unblock" removes the block | ☐ | |
| 4.7 | Mail whose sender fails SPF/DKIM/DMARC (a forged From) | Refused, not offered for confirmation; you get a notice that it was refused | ☐ | |
| 4.8 | "New address" | Old address stops working at once; new one works | ☐ | |
| 4.9 | Gmail's forwarding confirmation email | Shows up in notifications with the code | ☐ | |

## 5. Travel profile (Profile → Travel preferences)

Each change saves on its own. To check one stuck, leave the Profile tab and come back. On staging only after this branch is merged and deployed.

| # | Do this | Expect | ✓ | Notes |
|---|---|---|---|---|
| 5.1 | Language → pick another, e.g. Español | Saved. Ask the assistant something: it answers in Spanish | ☐ | |
| 5.2 | Turn "Follow my phone's time zone" off, then pick a zone under Time zone | Says "Fixed to …". Changing the phone's zone and reopening keeps your pick | ☐ | |
| 5.3 | Turn the switch back on | Says "Now …" with the phone's current zone straight away | ☐ | |
| 5.4 | Budget: tap Comfort, then tap it again | Selected, then cleared | ☐ | |
| 5.5 | Interests, Food, Places to stay: tap a few chips | Each one highlights and stays after leaving and returning | ☐ | |
| 5.6 | Type your own tag (e.g. "Street food") and press Done | New chip appears, selected; typing an existing tag in other casing adds nothing | ☐ | |
| 5.7 | Accessibility needs: type a note, tap elsewhere | Saved; clearing the field and tapping elsewhere removes it | ☐ | |
| 5.8 | Set Vegetarian + an accessibility note, ask the assistant for a dinner and a route | Suggestions respect both | ☐ | |
| 5.9 | Airplane mode, then tap a chip | Shows an error and the chip goes back | ☐ | |

## 6. Regression spot-checks

| # | Do this | Expect | ✓ | Notes |
|---|---|---|---|---|
| 6.1 | Create a trip (name only), add dates later | Works as before | ☐ | |
| 6.2 | Add a manual booking with a time | Shows the time you entered | ☐ | |
| 6.3 | Trip expenses: add a cost, settle up | Balances as before | ☐ | |
| 6.4 | Invite link on a second phone | Opens in Expo Go and joins the trip | ☐ | |
| 6.5 | Gmail trip suggestions | Still appear and create a trip | ☐ | |

## 7. Fixes from 2 December

| # | Do this | Expect | ✓ | Notes |
|---|---|---|---|---|
| 7.1 | Owner sends a personal invite to Sam; Sam opens it, then a third person opens the same link | Sam joins as a viewer; the third person is told the link is used | ☐ | |
| 7.2 | Owner changes Sam's role to Editor in Members | Sam can now add bookings | ☐ | |
| 7.3 | Sync Gmail with an old (past) booking | It shows a red question "in the past. Is it a trip you already took?"; a trip built from it is Completed, not Upcoming | ☐ | |
| 7.4 | A booking whose end date was misread (months long) | Red question about the length; the trip is not stretched past it | ☐ | |
| 7.5 | Add an expense split by %: 50 / 30 / 20 | Shares match; saving with totals ≠ 100% is refused | ☐ | |
| 7.6 | Split by exact amounts, then by shares (2:1:1) | Amounts add up to the total | ☐ | |
| 7.7 | Another member adds an expense you are not in | It shows in activity greyed out, "You're not part of this expense." | ☐ | |
| 7.8 | During a trip with tonight's hotel in Lisbon | Home says "Day N in Lisbon" | ☐ | |
| 7.9 | Profile → Edit → username | Suggestion from your name, "is free"/"taken" as you type; saved handle shows as @name | ☐ | |
| 7.10 | Open a trip member's page | Shows their @username under the name | ☐ | |
