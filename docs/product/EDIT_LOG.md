# Edit log

> Every meaningful change to Travel OS, newest first. Each entry says what changed, why it matters, the commit, and which documentation pages were updated.

**How to keep this current:** after any commit that changes behaviour, add a row at the top of the right date (or a new date section) and update the feature pages it touches. See [README.md](README.md#keeping-the-docs-current).

**Logged through commit:** `662e5b6` (2026-12-02)

**Pending (uncommitted):** Phase 3b document protection, and a refresh of the status column in docs/NEXT_PHASE_PLAN.md section 10 (phases 2 to 7 were already built).

Entries before 2026-12-02 were reconstructed from git history. Their "Docs updated" column reads *initial docs set* because the whole documentation set was first written on 2026-12-02.

## 2026-12-03

| Commit | What changed | Docs updated |
|---|---|---|
| uncommitted | Phase 3b (complete): wallet files and numbers encrypted at rest with per-user keys, masked numbers with an audited reveal, per-document grants for trip companions, owner-only delete, audit entries, account export decrypts numbers. Mobile viewer shows a masked number with a Show button. Also: expired-document retention setting (migration b5d8f2a1c3e7, GET/PUT /wallet/retention, picker in the wallet), Face ID/passcode lock on the document viewer, and a People screen for sharing (GET /wallet/companions). Biometric flow not yet tried on a device. | features/wallet-and-documents.md, api-reference.md, data-model.md, configuration-and-operations.md |

## 2026-12-02

| Commit | What changed | Docs updated |
|---|---|---|
| (uncommitted) | Added the full product documentation set: feature pages, reference pages, index and docs rule | all pages in docs/product |
| `662e5b6` | Fix the 2 December test findings: sync sanity checks, expense splits, place on home, usernames and a cleaner profile. | initial docs set |
| `d6f6ada` | Make invite links personal and single-use, and have everyone join as a viewer until the owner sets their role. | initial docs set |
| `84bbeea` | Add travel profile settings: language, time zone override, budget, interests, food, stays and accessibility. | initial docs set |
| `ad955c2` | Merge pull request #1 from andreroy-dev/timezones-sync-reviews-forwarding | initial docs set |
| `0237405` | Add a test sheet for time zones, the nightly sync, cancellation reviews and forwarding. | initial docs set |
| `d1fc5f1` | Run the nightly sync from a free GitHub Actions schedule instead of a paid Render cron. | initial docs set |
| `92e6f04` | Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks. | initial docs set |

## 2026-11-29

| Commit | What changed | Docs updated |
|---|---|---|
| `62c3d66` | Add group vs solo trips and a Splitwise-style Trip expenses screen with per-currency balances, partial settle-up, per-person views and a payments log. Share invite links that open in Expo Go. | initial docs set |
| `0ff1e27` | Fix the trip members migration on sqlite: convert space and user ids to UUIDs when backfilling owners. | initial docs set |
| `ca2fab3` | Add the shared expense ledger: one trip currency, rate fixed at entry, splits linked to members, balances, suggested settle-up transfers and payments, with a mobile Split costs screen. | initial docs set |
| `10a3593` | Make creating a trip effortless: name-only form, modal dates with approximate month, and Gmail-based trip suggestions. | initial docs set |
| `8a04f3a` | Let users re-open their travel profile questions from Profile. | initial docs set |
| `95d589e` | Add mobile screens for people, invite sharing and joining, shared decisions with voting, and the activity feed, with hub tiles and notification routes. | initial docs set |
| `598ab65` | Add trip invites and shared decisions: invite links, options, one-vote-per-person voting, owner close/reopen/book, and owner reminders for ties and unbooked decisions. | initial docs set |
| `a4d9000` | Record who changed what: audit log for bookings and trip members, with a per-trip activity feed. | initial docs set |
| `6a4372d` | Send push notifications for new booking notes, register phones for push, and add a notification inbox. | initial docs set |
| `2219076` | Catch missed booking emails and let users add unfiled bookings to the itinerary in one tap. | initial docs set |

## 2026-11-28

| Commit | What changed | Docs updated |
|---|---|---|
| `ddc7ca4` | Trim stray spaces and line breaks from settings so a pasted Google client ID still works. | initial docs set |
| `4694dea` | Keep the sign-in token fresh and stop a crash when first requests race to create the user. | initial docs set |
| `735bd6a` | Fix Google sign-in in Expo Go, keep the keyboard off the sign-in fields, add EAS updates. | initial docs set |
| `9a48369` | Refuse unsafe production settings and point the app at the Render API. | initial docs set |
| `8161cca` | Add trip members and roles, booking identity fields and onboarding profile. | initial docs set |

## 2026-11-25

| Commit | What changed | Docs updated |
|---|---|---|
| `9482baa` | Connect several Gmail inboxes, fix gallery photos in Memories, use the traveller's local date. | initial docs set |

## 2026-11-24

| Commit | What changed | Docs updated |
|---|---|---|
| `d719058` | Fix bugs found in a full sanity pass and add an end-to-end test of every module. | initial docs set |
| `fca77a7` | Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos. | initial docs set |

## 2026-11-23

| Commit | What changed | Docs updated |
|---|---|---|
| `3daa776` | Prepare Travel OS for a hosted launch with real sign-in and trip coverage. | initial docs set |

## 2026-11-12

| Commit | What changed | Docs updated |
|---|---|---|
| `a354592` | Use the Expo dev host for the API so the phone follows the current Wi-Fi. | initial docs set |

## 2026-11-10

| Commit | What changed | Docs updated |
|---|---|---|
| `0e99b1b` | Add Travel OS with Gmail booking import and typed booking details. | initial docs set |
