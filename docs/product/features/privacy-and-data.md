# Privacy and Data
> One place to switch AI off, see who opened or shared your documents, manage connected accounts, set retention, and export or delete everything.

## What it does (for users)
- **Privacy and data** (Profile) lists the controls below.
- **Use AI features** switch: off stops the assistant, planner and any other model call; on restores them. A fixed "What AI can never see" list names passport numbers, document files, card numbers and wallet contents.
- **Document retention:** delete documents 30, 90, 180 days or 1 year after expiry, or keep them; plus **Delete all documents** now, which also revokes every share.
- **Connected accounts:** the Gmail inboxes (connected or needing attention), add another, the forwarding address, and a note to connect only your own accounts.
- **Access log:** your history of documents viewed, granted and removed, role changes and account connections, filterable All, Documents, Roles, Accounts.
- **Your data:** export everything as JSON, or delete the account and its sign-in login after typing DELETE and confirming.

The public privacy policy is at `https://vyago.app/privacy/` and the deletion instructions at `/delete-data/` (source in `apps/web/`).

**Website waitlist (uncommitted, not live yet).** An email left in the [waitlist](waitlist.md) popup is stored in Vyago's own Listmonk, not in the app's database, so the in-app export and account deletion do not cover it. The person asks `privacy@vyago.app` to remove it, or uses the unsubscribe link in a waitlist email to stop emails. The updated policy (effective 23 December 2026) says this and names Contabo and Amazon Web Services as providers.

## How it works
- `UserPreference.ai_enabled` (default true), changed with `PUT /preferences {ai_enabled}`; `null` is ignored. `services/gateway.check_quota` (the single choke point for model calls) raises 403 "AI features are turned off. Turn them on in Privacy and data." when it is false.
- `GET /users/me/access-log?kind=&limit=` reads the caller's audit rows: `kind` is documents, roles or accounts (anything else 422). Entries carry `kind, action, summary, actor, is_you, at`. Document entries include the caller's own document actions and other people's views of the caller's documents. Gmail connect and disconnect are audited.
- Timed grants, delete-all and retention choices: see [Wallet and Documents](wallet-and-documents.md). Export and delete: see [Sign-in and account](sign-in-and-account.md).
- Migration `d1f5a7c3e9b2` adds `user_preferences.ai_enabled` and `document_grants.expires_at`.

Known gaps:
- Readable PDF export, the iOS share extension, a calendar toggle and Outlook are not built.
- Location, Photos and Notifications permissions are changed in the phone's Settings (a link opens them).
- Not yet tried on a physical device.

## Screens and components
- `app/privacy/index.tsx` (hub), `retention.tsx`, `accounts.tsx`, `data.tsx`, `log.tsx`; entry row in `app/(tabs)/profile.tsx`.

## Tests
- `apps/api/tests/test_privacy_controls.py`: timed grants lapse and renew, access log filters and privacy, retention 180 and delete-all, AI switch.

Last reviewed: 2026-12-23, b04542c with the waitlist change uncommitted (waitlist note only). Previously 2026-12-17 against commit e16c61c
