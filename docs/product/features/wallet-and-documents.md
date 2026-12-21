# Wallet and Documents
> Passport, visas, insurance and permits in one place, with an offline copy on your phone and a warning before they expire.

## What it does (for users)
- The **Travel Wallet** keeps your travel documents: passport, visa, travel insurance, International Driving Permit, driving licence, boarding pass, ticket, ID card, vaccination record, permit or other.
- Add a document by scanning with the camera, choosing a photo, or picking a PDF (up to 15 MB). Only the file and its type are required; the title is filled in from the type. You can also add an expiry date, or save the details with no file.
- A document opens full screen to show at a desk or border. After the first open a copy is kept on the phone, so it opens with no signal. You can share it from the viewer and delete it.
- Documents that expire within 30 days are flagged in the wallet and in reminders.
- The wallet also shows your tightest stay-day log (see [Visa day tracking](visa-day-tracking.md)) and a short list of **emergency contacts** (name, phone, optional relationship).

## How it works
- **Accepted files.** PDF, JPEG, PNG, HEIC/HEIF and WebP. The server decides the type from the file's own bytes, not from the name or declared type; anything else returns 415 "Upload a PDF or a photo (JPG, PNG, HEIC)." An empty file is 422; over 15 MB is 413.
- **Native upload and errors (2026-12-22).** The app sends the file as a native multipart upload (`FileSystem.uploadAsync` in `apps/mobile/lib/walletFiles.ts`; form field `file`, plus `kind`, `title`, `expires_on` and `travel_space_id`). A read or network failure says "Could not read or send that file. Check your connection, then try again or pick a different file."; any other failure shows the server's own message. Picker problems have their own messages: "Could not open that file. Try again or pick a different one." and, for scanning, "Allow camera access in Settings to scan a document."
- **Opened from a trip (2026-12-22).** The trip's Documents tile opens `/wallet?space=<id>`, the trip's wallet.
- **Document types** (`kind`): passport, visa, boarding_pass, ticket, insurance, driving_licence, international_driving_permit, permit, identification, vaccination, other. Another value returns 422. The app's picker offers all except `permit`.
- **Storage** (`services/document_files.py`). Files get a random name under the user's folder. With Supabase storage settings present, files go to a private bucket; otherwise they go to local disk under the upload directory (development and tests). If storage fails the API returns 502 "File storage is unavailable". Deleting a document also deletes its file (a failed remote delete is ignored). Deleting an account removes all of the user's files.
- **Serving.** `GET /wallet/documents/{id}/file` returns the file with `Cache-Control: private, no-store`; a document with no file returns 404.
- **Offline copy** (`apps/mobile/lib/walletFiles.ts`). The first open downloads the file to the app's document folder (`wallet/<id>.<ext>`), later opens reuse it. Deleting a document removes the local copy.
- **Reminders** (`services/documents.py`). `GET /reminders` lists a "Document date coming up" note for each document whose `expires_on` is from today up to 30 days ahead, worded as "<title> is dated <date> in the record you saved." Expired or later documents produce none.
- **Permissions.** Listing returns only the caller's own documents and contacts. Document file, delete and create-with-trip use the shared ownership rule: a document with no trip is private to its owner (others get 404, covered by a test). A document filed to a trip follows that trip's membership rules, so members of that trip pass the check on the file and delete routes even though they cannot list it. The mobile app does not file uploads to a trip.
- **Account export and deletion** include documents and contacts. The export carries the readable number, never the ciphertext.
- **Encrypted at rest (Phase 3b).** Every new upload is encrypted before it is stored, with a key derived per user from `TOKEN_ENCRYPTION_KEY` (falling back to `JWT_SECRET`), in `services/doc_crypto.py`. Stored files start with `TOSENC1:`. Older plain files stay readable. The same key protects the document number (`reference_enc`).
- **Masked numbers.** Lists return `reference_masked` (last four characters, for example "•••• 4567"), never the full number. `GET /wallet/documents/{id}/reference` returns the full number and writes a `number_revealed` audit entry.
- **Sharing.** A document is private to its owner. The owner can grant it to a person who shares one of their trips (otherwise 422), and revoke it. A grantee can open the file and reveal the number, and sees it under `GET /wallet/documents/shared`. Trip membership alone shares nothing: members of a trip no longer open a document filed to that trip. Everyone else gets 404. Only the owner can delete.
- **Retention.** `GET`/`PUT /wallet/retention` store `document_retention_days` (null keeps everything; 30, 90, 180 or 365, else 422). Documents expired for longer than that are deleted with their files and an audit row, when the list loads and when the setting is saved. The picker lives on Privacy and data > Document retention; the wallet shows the current value as a link.
- **Timed sharing.** `PUT .../grants/{member}` takes an optional body `{lasts: "7d"|"30d"|"revoke"}` (no body = until revoked; anything else 422). A grant stores `expires_at`; an expired grant stops working at once (file, number and the shared list return 404 or omit it) and sharing again renews it. The share screen has an "Access lasts" choice.
- **Delete everything.** `DELETE /wallet/documents` removes all of the caller's documents, files and grants and audits "Deleted all N documents".
- **Locked wallet.** The wallet opens locked; "Unlock with Face ID" (or passcode) shows it for 60 seconds, then it locks again. The viewer hides a revealed number again after 30 seconds, with a countdown.
- **Biometric lock.** The document viewer asks for Face ID or the passcode first (`lib/documentLock.ts`, `expo-local-authentication`). If the phone has no lock set, it opens. The number shows masked with a Show pill.
- **Sharing screen.** The viewer's People pill (owner only) opens `app/document/share/[id].tsx`, listing trip companions (`GET /wallet/companions`) with Share/Shared toggles.
- **Audit.** created, viewed, number_revealed, shared, unshared and deleted are recorded in the audit log.
- **AI.** The assistant code does not read wallet documents, so scans are never sent to AI.

Known gaps:
- Not built from the privacy wireframes: an "Until trip ends" share length (30 days instead), the "You are notified" row, per-document retention and an "Excluded from AI" toggle (documents are never sent to AI, shown as a fixed row).
- Contacts and documents cannot be edited, only added and deleted.
- Biometric unlock, the grants screen and the retention picker are built but not yet tried on a physical device.
- Existing files stay unencrypted until re-uploaded.
- Losing `TOKEN_ENCRYPTION_KEY` makes encrypted files and numbers unreadable.
- Reminders are about the date on the record, not a check of real expiry rules.
- Files are not scanned or read, so nothing is extracted from them.

## Screens and components
- `apps/mobile/app/wallet.tsx`: Travel Wallet. Featured document tiles (passport, visa, insurance, IDP, licence, boarding pass), expiry cards, stay card, "Add a document" sheet (camera, photo library, PDF, "Save details without a file"), emergency contacts.
- `apps/mobile/app/document/[id].tsx`: full-screen viewer (image or PDF in a web view), share, delete, and a "Show" button that reveals the full number.
- `apps/mobile/lib/walletFiles.ts`: types, kind list, upload, offline copy.
- Entry points: tab bar and the trip hub card ("Passport, visas, tickets").

## API
All paths are under `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/wallet/documents` | List the caller's documents, newest first | Signed-in user |
| GET | `/wallet/documents/shared` | Documents others granted you | Signed-in user |
| GET | `/wallet/documents/{document_id}/reference` | Full document number (audited) | Owner or grantee |
| GET | `/wallet/documents/{document_id}/grants` | Who can open it | Owner |
| PUT | `/wallet/documents/{document_id}/grants/{member_id}` | Share with a trip companion | Owner |
| DELETE | `/wallet/documents/{document_id}/grants/{member_id}` | Stop sharing | Owner |
| POST | `/wallet/documents/upload` | Upload a file (multipart: `file`, `kind`, optional `title`, `expires_on`, `travel_space_id`) | Signed-in user |
| POST | `/wallet/documents` | Save details without a file | Signed-in user |
| GET | `/wallet/documents/{document_id}/file` | Download the file | Owner or grantee |
| DELETE | `/wallet/documents/{document_id}` | Delete the document and file | Owner (or member of the document's trip) |
| GET | `/wallet/contacts` | List emergency contacts | Signed-in user |
| POST | `/wallet/contacts` | Add a contact | Signed-in user |
| DELETE | `/wallet/contacts/{contact_id}` | Delete a contact | Contact owner |
| GET | `/reminders` | Includes document date reminders | Signed-in user |

## Data
`apps/api/app/models/wallet.py`:
- `travel_documents`: user_id, travel_space_id (nullable, set null if the trip is deleted), kind, title, reference (legacy plain value), reference_enc (encrypted number), expires_on, notes, file_key, file_name, content_type, file_size.
- `document_grants`: document_id, user_id (unique pair); who the owner shared a document with.
- `emergency_contacts`: user_id, name, phone, relationship.
Migrations: `a4c7e1f9b2d6_document_protection.py` (reference_enc, document_grants), `f2fb84cb8af7_long_stay_money_memories_wallet_tools.py` (tables) and `cc2260ea161b_document_uploads.py` (file columns).

## Settings
`UPLOAD_DIR` (local file location), `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` and `STORAGE_BUCKET` (default `documents`) for hosted private storage. Production should set the Supabase values because hosted disks are lost on deploy.

## Tests
- `apps/api/tests/test_document_protection.py`: encrypted on disk, masked number and audited reveal, legacy plain files, grants and revoke, outsiders get 404, owner-only delete, export carries the readable number.
- `apps/api/tests/test_wallet_files.py`: upload, view and delete a scan; another user gets 404; a non-PDF/photo gets 415; file gone after delete.
- `apps/api/tests/test_map_wallet.py`: a saved passport with a near expiry produces a reminder, worded without "must".
- `apps/api/tests/test_e2e_sanity.py`: wallet flow in the all-modules run.

## History
- (uncommitted) 2026-12-04 Upload fix: the private storage bucket is created on first use if missing and the upload retried; storage failures are logged; the app reports unreachable-server and status errors clearly (`test_document_storage.py`).
- `fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.`
- `8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.`

## Related
[Visa day tracking](visa-day-tracking.md), [Home dashboard](home-dashboard.md), [Notifications and push](notifications-and-push.md), [Sign-in and account](sign-in-and-account.md), [Living abroad](living-abroad.md)

*Last reviewed: 2026-12-04 against commit 49f3b49 + uncommitted.*

## 2026-12-17: wallet for a trip

`/wallet?space=<trip>` (the Wallet shortcut on a trip) puts today first (`components/itinerary/WalletToday.tsx`):
- A banner: "Trip details are saved on this phone and open without signal".
- **Today**: the day's tickets with their booking reference, or "No tickets needed today" and the next one.
- **Everything else**: passport, tickets and passes, booking confirmations (opens the trip's bookings), travel insurance.
- **Your documents**: the existing wallet, below.

The lock is unchanged. While locked, document rows say only "Saved · Face ID to open". `/wallet` without `space` is unchanged. See [Trip phases](trip-phases.md).

*Last reviewed: 2026-12-22 (commit pending) · native multipart upload with clearer errors, picker errors, Documents tile opens `/wallet?space=`. Previously 2026-12-17 against commit f1e46bd.*
