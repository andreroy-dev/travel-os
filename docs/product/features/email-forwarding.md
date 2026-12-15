# Email forwarding

> Forward a booking email to your personal Travel OS address and it is filed for you, no Gmail connection needed.

> **2026-12-08:** the forwarding address now has a **Copy** button beside it (`expo-clipboard`) and a separate Share button. The Gmail and forwarding cards live on the Connections page (`/connections`), opened from the profile.

## What it does (for users)
- Profile shows your own forwarding address. Forward any booking confirmation to it.
- Mail from your own sign-in email or a linked Gmail inbox is imported straight away.
- Mail from anyone else is held, and the app asks "Is <email> yours?". Confirm to import it, or reject to block that sender.
- You can generate a new address; the old one stops working.
- If Gmail auto-forwarding sends a confirmation code, the app tells you to confirm it.

## How it works
- The address is `<12-character token>@<INBOUND_EMAIL_DOMAIN>`, created on first use and stored on the user. `+tags` on the address are ignored. The feature is off (404, and the card is hidden) unless the domain and secret are set.
- An email service posts each message to `POST /emails/inbound` with an `X-Inbound-Secret` header (compared in constant time; mismatch gives 401). The body is either `raw` base64 MIME (a bad value gives 422) or parsed fields (to, from, subject, text, html, headers, message id, spf, dkim, dmarc, attachments). An unknown recipient gives 404.
- Sender proof: a message is imported only if authentication results prove who sent it. The check reads `X-Forwarded-For` first, then `From`, using DMARC, DKIM or SPF alignment taken from the topmost `Authentication-Results` header (or the one naming `INBOUND_AUTHSERV_ID`), or the provider's own fields. Without proof the mail is refused and one "A forwarded email was refused" notification is created.
- Own addresses are the sign-in email and linked Gmail inboxes (Gmail dots and `+tags` ignored). Other senders: a verified sender imports, a blocked one is ignored, and an unknown one is held as pending with a notification.
- Held mail keeps text only: at most 5 parts, 60,000 characters each, kept 7 days (purged by the nightly job).
- Confirming a sender imports the held mail; rejecting blocks it; deleting removes the sender entry.
- Parsing: at most 6 parts, attachments up to 10 MB. PDF, text, .ics and .eml attachments are read, and forwarded messages inside messages are unwrapped. The body prefers plain text. Bold markers (`*text*`) that forwarding leaves in plain text are removed before reading, and a bus operator printed as "<name> Ticket Number: …" is taken as the operator.
- Imports use source forward and external id `forward:<hash>`, and then follow the ingest steps in [Gmail inbox sync](gmail-inbox-sync.md).
- Mail from Google's forwarding-confirmation sender creates a "Confirm Gmail forwarding" notification. The code is looked for in the subject (`(#123456789)`), after "Confirmation code" and after "code" in the body, and the Google confirmation link is included too, so the person can type the code into Gmail's box or just open the link. Nothing needs to be typed into Travel OS.
- Known gaps:
- Inbound provider: Cloudflare Email Routing on `in.vyago.app` sends every message (catch-all rule) to the Email Worker `vyago-inbound-mail` (`workers/inbound-mail/src/index.js`). The Worker rejects messages over 14 MB, base64-encodes the raw message and POSTs `{to, from, raw}` to `API_URL` with the `X-Inbound-Secret` header. It retries network errors, 5xx and "forwarding is not set up" 404s five times (2, 5, 10, 20 and 30 s apart, each attempt up to 60 s) so a sleeping Render service has time to wake. A 404 for an unregistered address bounces the mail; 401 and 422 are not retried. If the API never accepts it, the message goes to `FALLBACK_ADDRESS` when set, otherwise the Worker throws.
- Known gaps:
  - The Worker has no automated test in CI; it was checked with a mocked API (retry, unknown address, 401, give-up, base64 round trip, fallback).

## Screens and components
`apps/mobile/components/ForwardingCard.tsx` in Profile: address, rotate (with confirmation), sender list with confirm and reject, and a "how" toggle. Sender labels: "Your sign-in email", "Connected Gmail".

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | /users/me/forwarding | Address, availability, senders | Signed-in user |
| POST | /users/me/forwarding/rotate | New address | Signed-in user |
| POST | /users/me/forwarding/senders/{sender_id}/confirm | Verify sender, import held mail | Signed-in user |
| POST | /users/me/forwarding/senders/{sender_id}/reject | Block sender | Signed-in user |
| DELETE | /users/me/forwarding/senders/{sender_id} | Remove sender (204) | Signed-in user |
| POST | /emails/inbound | Webhook for incoming mail | The inbound email service, with the shared secret |

Under `/api/v1`, in `routes/forwarding.py` and `routes/inbox.py`.

## Data
`users.forward_token`, `forward_senders` (status pending, verified or blocked; held text). Migration `d8b4f1c6e3a7_forwarding_senders`.

## Settings
`INBOUND_EMAIL_DOMAIN`, `INBOUND_EMAIL_SECRET`, `INBOUND_AUTHSERV_ID`.

## Tests
`test_forwarding.py`, `test_travel_types.py`, `test_v1_connections.py` in `apps/api/tests`.

## History
- 2026-12-08 Gmail confirmation notification now carries the code (also read from the subject) and the confirmation link.
- 84bbf30 2026-12-07 Forwarded mail uses the same travel-type detection as Gmail (bus, train, ferry, overnight dates, invoice guard); see [Gmail inbox sync](gmail-inbox-sync.md#how-it-works).
- 2026-12-07 Added the Cloudflare Email Worker for `in.vyago.app` (`workers/inbound-mail`).
- 92e6f04 2026-12-02 Add place time zones, the nightly Gmail sync, the cancellation review flow and a forwarding address with sender checks.

## Related
[Gmail inbox sync](gmail-inbox-sync.md), [Nightly sync and morning summary](nightly-sync-and-morning-summary.md), [Notifications and push](notifications-and-push.md), [Pending bookings](pending-bookings.md)

*Last reviewed: : 2026-12-08 against commit 4433f1c (plus uncommitted changes)*
