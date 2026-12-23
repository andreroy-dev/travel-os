# Waitlist
> A "Join the waitlist" popup on vyago.app that collects an email address into Vyago's own self-hosted Listmonk. Live on vyago.app.

## Status

- Live on vyago.app since commit `f14a106` (Cloudflare Workers Builds deploys on push to `main`). The `LISTMONK_TOKEN` Worker secret is set, and the API user `vyago-waitlist` has the restricted roles "Waitlist signup" and "Vyago waitlist only".
- Tested live on 2026-12-23: a signup with a made-up address reached only list 3 "Vyago waitlist", signing up again returned OK with no duplicate, and the test entry was then deleted. `/api/waitlist` returns 405 for GET and 400 for a bad email.
- Nightly backups are on (approved by the owner, 2026-12-23): root's crontab on the Contabo server runs `/opt/vyago/backup.sh` daily at 03:00 server time (CET) and 14 days are kept. A run under cron's environment and a restore into a temporary database both worked; the first scheduled 03:00 run has not happened yet. The backups are on the same server as the database, and the Mac off-server backup does not cover `/opt/vyago` (see [Backup and restore](../configuration-and-operations.md#runbook-turn-on-the-waitlist)).
- Still not done: no email can be sent to the list yet, because `vyago.app` is not verified in Amazon SES and no from address is set (see [the runbook](../configuration-and-operations.md#runbook-turn-on-the-waitlist)).

## What it does (for users)
- **Join the waitlist** replaces "Join the beta" on the website. It is in the header of the site's pages and on the Home hero and bottom call to action.
- It opens a popup with one email field, a link to the privacy policy, and a close button. Escape, the close button or a click on the backdrop closes it.
- On success it says "You're on the list" and names the address. Joining twice also succeeds. Someone who left the waitlist can join again.
- It shows a message for an invalid email, for too many tries, and for any other failure (try again, or write to `support@vyago.app`).
- Someone whose address is blocklisted in Listmonk is asked to write to `support@vyago.app`.
- Without JavaScript, or in a browser without the dialog element, the links keep their normal target: the waitlist section of the Home page, whose button is an email link to support.

## How it works
- `apps/web/assets/waitlist.js` builds the popup on first use. Any link with `data-waitlist` opens it. It posts `{email, website}` as JSON to `/api/waitlist` on the same site.
- The site Worker (`workers/site/src/index.js`) runs first for `/api/waitlist` and calls `workers/site/src/waitlist.js`. The FastAPI API is not involved and nothing is written to the app's database.
- Checks, in order: POST only (405); the `Origin` header must match the site (403); JSON content type (415); at most 5 tries a minute per address through the `WAITLIST_LIMIT` rate limit binding (429); body up to 2,000 characters (413); valid JSON and email (400). The email is trimmed and lowercased.
- `website` is a hidden field people do not see. If it is filled in, the answer is success and nothing is sent to Listmonk.
- If any of the four Listmonk settings is missing the answer is 503. The Worker creates a subscriber on the one waitlist list, with the attribute `source: "vyago.app waitlist"`.
- If Listmonk says the address exists (409), the Worker searches the waitlist list. Found and unsubscribed: it is added back. Found otherwise: success. Not found, or blocklisted: the answer is 409 `manual`.
- Listmonk errors and timeouts (10 seconds) answer 502. Email addresses are not logged.

**Decision (2026-12-23).** Vyago has its own second Listmonk on the Contabo server. This replaces the earlier decision, made the same day, to add a list inside the existing Listmonk at `mail.simplelyftai.com`. Reason: the owner decided Vyago must be fully separate from the SimpleLyft content mail. The waitlist still has its own list, "Vyago waitlist" (single opt-in), and its own restricted API user, `vyago-waitlist`. The existing SimpleLyft containers, config files and Listmonk are unchanged.

Listmonk is a self-hosted, open-source mail tool (v6.2.0). Vyago's copy is at `mail.vyago.app`, with its own database. People belong to lists and campaigns are sent to lists, so to email the waitlist, make a campaign in the Vyago Listmonk and pick "Vyago waitlist". Sending needs setup first (see the runbook).

**Limitation.** A blocklisted address cannot be added back automatically. The popup asks the person to write to `support@vyago.app`. The same would happen to an address that is only on another list, if other lists are added later. Today this Listmonk is meant to hold only Vyago people.

## Screens and components
- `apps/web/assets/waitlist.js` (popup), styles in `apps/web/assets/style.css` ("Waitlist popup"). The website pages load the script.

## API
`POST /api/waitlist` on the site Worker. See [API reference](../api-reference.md#website-worker-waitlist).

## Data
- No table or migration. The email address, the list membership and the `source` attribute are stored in the Vyago Listmonk database on the Contabo server.
- The privacy policy (`apps/web/privacy`, effective 23 December 2026, published) covers the waitlist email, Contabo and Amazon Web Services (sending), and removal through `privacy@vyago.app` or the unsubscribe link.

## Settings
- `LISTMONK_URL`, `LISTMONK_USER`, `LISTMONK_LIST_ID` (Worker variables) and `LISTMONK_TOKEN` (Worker secret). See [Configuration and operations](../configuration-and-operations.md#website-worker-settings-waitlist).

## Tests
- `workers/site/test/waitlist.test.mjs` (6 waitlist tests; all 9 site tests pass, with a stand-in for Listmonk): run `node --test workers/site/test/*.test.mjs`.
- Checked in a local browser: desktop dark, mobile light, invalid email, success, joining twice, the "write to support" message, the close button and Escape.
- Checked live (2026-12-23): a new signup, signing up twice, 405 for GET and 400 for a bad email, against the real Listmonk and deployed Worker.
- Not tested live: adding back someone who unsubscribed, a blocklisted address and the rate limit.

## History
- `f14a106` (2026-12-23): popup, `/api/waitlist`, privacy policy update.

## Related
- [Privacy and Data](privacy-and-data.md), [Architecture](../architecture.md), [Configuration and operations](../configuration-and-operations.md)

Last reviewed: 2026-12-23, bf40e29 · nightly Listmonk backups scheduled on the server
