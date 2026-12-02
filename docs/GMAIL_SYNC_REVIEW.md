# Gmail sync: checks and review questions

Decided 2 December 2026, after testing on 1 December.

## What went wrong

- A trip built from bookings dated 16 October still showed as **upcoming** two months later.
  Trips were always created as upcoming, and their status never moved as the dates passed.
  The home screen then treated that past trip as the current one and showed "Day 48".
- A trip showed **166 nights** with nothing in it. Auto-filing chained bookings that were
  within 14 days of each other, and trusted end dates that were misread from the email,
  so one bad date stretched the whole trip.

## What changed (deterministic checks, now)

- A new trip takes its status from its dates: past dates make it completed, today makes it
  active, future dates make it upcoming.
- Upcoming and active trips move on by themselves when the home screen or trip list loads.
  Planning, paused, completed and archived trips are the traveller's choice and stay put.
- A booking that claims to run more than **45 nights** has its end date ignored when building
  or growing a trip.
- Auto-grouping stops once a trip would run past **60 days**.
- Every pending booking now carries `questions`: plain questions about anything that looks off
  (no date, end before start, an unusually long span, a date in the past). The app shows them
  in red under the booking, before the traveller adds it to a trip.

Existing trips with bad dates are **not** rewritten. Fix them by editing the trip dates once.

## Decision: AI review, later and narrow

We do not hand the sync over to an AI. Parsing stays rule-based so it is predictable, cheap
and testable. An AI step comes in later only to **ask questions**, never to change data
silently:

1. After a sync, collect the bookings whose `questions` are non-empty, plus trip suggestions
   that mix far-apart places or dates.
2. Send only those (provider, dates, place, the question, never the full email) to the
   assistant, which writes one short message such as "Two bookings from October look like a
   past trip to Lisbon. File them as a past trip, or ignore?"
3. The traveller answers with a tap. The answer is applied through the same endpoints the app
   already uses (add to trip, dismiss, edit dates).

Triggers to build step 2: the deterministic questions prove too blunt in testing, or users
leave many pending bookings unanswered.
