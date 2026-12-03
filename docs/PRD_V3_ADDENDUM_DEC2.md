# Travel OS PRD v3, addendum for the 2 December 2026 changes

These specs were built on 2 December 2026 and are not in PRD v3 or its addendum. Paste each into the PRD at the section named. Items the PRD already covers are listed at the end.

## A. Decisions synced with live listings (PRD section 8, section 6)

A decision option can be a live listing (stay, activity or restaurant) rather than free text.

- An option may carry: provider, external listing id, link, image, rating, price and currency, and the date the data was fetched.
- Options come from provider adapters behind the provider bridge (section 6). Researched sources are in `docs/PROVIDER_APIS.md`; first candidates are LiteAPI (stays), Viator (activities) and Google Places (restaurants and places).
- Travel OS never books. Choosing an option opens the provider's own page (PRD 2.3). Once booked, the confirmation is imported and the decision is linked to the booking and marked Booked.
- Prices are indicative and show their fetched date. Provider terms on caching and attribution apply per provider.
- Status: specified; free-text options exist today, live listings are not built.

## B. Personal, single-use invite links (section 7, section 14)

- Every invite link is created for one person and works once. A used, revoked or expired link is refused.
- Even a general link carries no permission. Everyone who joins starts as **viewer**.
- The owner then promotes the person to editor or contributor. Viewers can look but their votes are not counted.
- Joining, role changes and revocations are written to the audit log.

## C. Gmail sync sanity rules (section 5)

- A new trip takes its status from its dates: past is completed, today is active, future is upcoming. Upcoming and active trips advance by themselves when the home screen or trip list loads. Planning, paused, completed and archived stay as the traveller set them.
- A booking claiming more than 45 nights has its end date ignored when building or growing a trip. Auto-grouping stops once a trip would pass 60 days.
- Every pending booking carries plain-language questions about anything suspicious (no date, end before start, unusually long span, date in the past), shown before the traveller adds it.
- AI never silently changes data. A later AI step may only turn the open questions into one short message the traveller answers with a tap. It sends only provider, dates, place and question, never the full email. Build it if the rule-based questions prove too blunt or users leave many pending bookings unanswered.
- Existing trips with bad dates are not rewritten automatically.

## D. Expense splits and visibility (section 9)

The four split types are already in the PRD. Add:

- Percent splits total 100 within 0.01; exact amounts must add up to the total; people with no value are left out; at most 30 people per expense. Rounding cents go to named people, never lost.
- An expense added by someone else that does not include you still appears in the activity and expense lists, greyed out, with a note that you are not part of it. It does not change your balance, and you cannot see its split.

## E. Usernames and the profile screen (section 3, section 14)

- Each user has a unique username, used to find and add people. Rules: see `docs/PROFILE_WIREFRAME.md`.
- The profile screen is a header card, then grouped sections: Travel profile, Settings, Connections, Tools, Your data. (To be slimmed further once onboarding collects the preferences.)

## F. Home screen during a trip (section 3, adaptive dashboard)

- While a trip is active, the home headline reads "Day N in <place>", where the place is taken from the itinerary entry covering today (exact current location), not the trip name. If nothing covers today, fall back to the trip name.

## Already in PRD v3, no change needed

- Four split types (equal, exact, percent, shares) and splits summing to the total.
- Invite links as a feature (Phase 5); only the single-use and viewer rules above are new.
- Provider bridge and capability matrix (section 6); only the decision link in A is new.
