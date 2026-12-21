# Memories
> Trip photos from your own gallery, sorted by place and day, plus a short journal for each trip.

## Trip story screen

The Memories screen has a Moments and film button that opens `/memories/story/[id]`: a Moments tab, a Film tab that plays the storyboard as a slideshow (teaser with a watermark on free, full on Trip Pass, Keeper or Premium; on free an unlock bar opens the paywall) and a who-picker for one person's point of view. The video is not rendered yet; the preview plays the clips in order in the app.

## What it does (for users)
- The Memories screen of a trip is a shared album. Each member shares photos from their own gallery; everyone on the trip can see and save them.
- **Share photos** always opens the photo picker, so private photos stay on the phone (2026-12-22). Nothing is uploaded until the person chooses. The picker starts with photos from the trip's dates (the day before the start to the day after the end). If the trip has no dates it lists the 300 most recent photos. If the trip has not loaded yet, the screen says so and retries the load (pull down to retry). If photo access is blocked, the screen offers **Open Settings**. iOS limited access counts as access.
- The **original file** is uploaded and stored byte for byte. A person saving it to their phone gets an identical file (same quality, same bytes). A small preview is used only for the grid.
- **Storage and limits (2026-12-21, d67e6c1).** A shared-storage bar on Memories turns amber at 80% and red at 95%, and opens Plan, and the meter refreshes after each share or delete (2026-12-22). When storage is full, sharing stops with a sheet offering a Trip Pass for this trip or Memory Keeper; the photos that did not fit wait and resume after the purchase. A video over the uploader's plan limit gets a sheet that shows its size against the limit. On Free, two or more days after a trip ends, an after-trip card offers to keep the photos (dismissible). Details: [Premium and costs](premium-and-costs.md#limit-moments-nudges-and-the-resting-state-2026-12-21-uncommitted).
- Photos can be viewed **by place** or **by day**, opened full size (with who shared it and the file size), saved to the phone ("Save to my phone" for one, **Select** then "Save N to phone" or "Save all to phone" for many) and shown on the trip map.
- A photo can be removed by the person who shared it or the trip owner. Removing deletes it for everyone; the person's own gallery copy is untouched.
- Each person has a storage allowance for what they share (default 1 GB on the free plan, 50 GB on Premium); the screen shows used and total. Over it, sharing stops with a message.
- Members can **leave** a trip (button on the trip page and on People) and choose whether to take the photos they shared with them.
- You can write a dated journal note ("Today's note"). Nothing is analysed; the AI companion can use captions and notes, not the pictures.
- **Make a share card** (behind the share-cards flag) opens a builder for an image of the trip, showing country and city only. See [Share cards](share-cards.md).
- See [Storage and costs](../../STORAGE_AND_COSTS.md) for how files are stored and what they cost.

## How it works
- **Choosing photos** (`apps/mobile/lib/photoShare.ts`, `tripGalleryAssets`): lists gallery photos in the window (day before start to day after end, never later than now), newest first, in pages of 100, at most 600. Needs photo permission, asked when the person taps Share.
- **Uploading** (`sharePhotos`): one at a time. For each, the original is read with `getAssetInfoAsync(..., shouldDownloadFromNetwork: true)` (so iCloud originals are fetched), a 480 px JPEG preview is made with `expo-image-manipulator`, and both go to `POST /memories/photos/upload` as multipart with the asset id, file name, date and coordinates. 409 (already shared) is skipped; a storage-full 413 stops the run; other failures are counted and the run continues.
- **Direct upload (R2 only).** The phone asks `POST /memories/photos/upload-url` for presigned PUT links, uploads the original (and preview) straight to R2, then calls `POST /memories/photos/complete`. The server checks the object exists, sniffs the first bytes (415 and the file is removed if it is not a photo or video), enforces the per-file and storage limits, dedupes, and records the photo. The key must sit under the caller's own `photos/<trip>/<user>/` prefix (422 otherwise). `GET /memories/photos/{id}/url` returns a short-lived presigned download link, so downloads skip the API. All three return 501 when R2 is not configured; the app then uses the multipart upload. Tests: `tests/test_direct_storage.py`.
- **Phone side.** `lib/photoShare.ts` sends videos with `shareVideoDirect`: it makes a small JPEG preview of the first frame (`expo-video` `generateThumbnailsAsync` plus `expo-image-manipulator`; if that fails the video is still shared and shows a plain tile), asks `upload-url` for links, PUTs the untouched file and the preview with `expo-file-system`, then calls complete. It falls back to the multipart route when the server answers 501. Photos still use the multipart route. The picker lists videos (a ▶ badge marks them), the grid shows the preview with the same badge, and tapping a video opens `components/VideoPlayer.tsx` (`expo-video`, native controls, full screen), which plays from a presigned `/url` link and falls back to the API's `/file` route. Save to my phone also uses the presigned link first, so large videos do not pass through the API. Not exercised on a device yet.
- **Server storage** (`apps/api/app/services/photo_files.py`): file type is checked from the bytes (JPEG, PNG, HEIC or WebP, else 415); the original goes to key `photos/<trip>/<uuid>.<ext>` in the same private bucket as wallet files (Cloudflare R2 when the `R2_*` settings are set, else Supabase Storage when `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` are set, else local disk; files not yet copied to R2 still read from Supabase); SHA-256, size and content type are recorded. These files are **not** per-user encrypted (unlike wallet files) because trip members all read them; access is only through the API.
- **Limits.** Duplicate content in the same trip, or the same gallery asset by the same person, returns 409. Over `PHOTO_QUOTA_BYTES` or `PHOTO_MAX_BYTES` returns 413. Contributors and above may share; viewers get 403.
- **Viewing and downloading** (`GET /memories/photos/{id}/file`): any trip member; `size=thumb` returns the preview, `size=original` the stored file, `download=true` adds an attachment header. The app loads images with the sign-in token in a header (`photoSource`) and saves with `FileSystem.downloadAsync` then `MediaLibrary.saveToLibraryAsync` (write-only permission).
- **Older photos.** Photos added before this change are metadata only (no `has_file`); they still show from this phone's gallery by asset id, and show "Not shared yet" elsewhere. They can be shared again from the picker, which upgrades the existing record.
- **Place names** come from on-device reverse geocoding (`expo-location`, `lib/photoSync.ts`), cached per 2-decimal coordinate; on Android skipped unless location permission is already granted.
- **Listing** (`GET /memories`) returns `photos` (with `has_file`, `content_type`, `file_size`, `uploaded_by`, `mine`), `notes`, `located` and a `map_note`.
- **Deleting** a photo is allowed for its sharer or the trip owner (403 otherwise), writes an audit entry and deletes both files. Leaving a trip with `remove_my_photos=true` deletes the leaver's photos and files. Deleting an account removes the person's photo files and those in trips they own.
- **Other readers.** The AI companion receives the caller's own captions, places, albums and notes. `GET /map/points` returns the caller's own photos with coordinates (see [Map](map.md)). Account export includes both tables (file keys are never exported).
- `apps/mobile/lib/photoSync.ts` still holds the window, permission and place-name helpers and the home screen's quiet metadata sync; `photoMeta.ts` (`fieldsFromExif`) is unused.

Known gaps:
- The home screen still runs a metadata-only sync (no files) when access was already granted; it never uploads photos.
- No caption or album editing in the app; notes only for today.
- Not built: retention after a trip ends, bulk "download as zip", resumable uploads.
- Not yet tried on a phone: iCloud-only originals, large HEIC files and the Save flow need a real-device check.

## Screens and components
- `apps/mobile/app/memories/[id].tsx`: stats, "Share photos" sheet, photo picker, upload progress, storage used, By place / By day, Select and save to phone, full-screen viewer (original, who shared, Save to my phone, Remove for sharer or owner), map link, journal.
- `apps/mobile/lib/photoShare.ts` (reports `storage_full` and `video_too_large`, with the video's size, and stops at the quota so the rest can wait), `lib/leaveTrip.ts`, `lib/photoSync.ts`.
- `apps/mobile/components/paywall/moments.tsx`: `StorageBar`, `StorageFullSheet`, `VideoTooLargeSheet`, `UnlockFilmBar` and `AfterTripCard`, used by `app/memories/[id].tsx` and `app/memories/story/[id].tsx`.
- `apps/mobile/app/spaces/[id].tsx` and `app/people/[id].tsx`: "Leave this trip" (non-owners); `components/SpaceHub.tsx` also puts "Leave trip" in the trip's ••• menu for non-owners.
- `apps/mobile/app/map.tsx`: photo points open this screen.
- App config `apps/mobile/app.json`: the `expo-media-library` plugin carries the photo-access explanation.

## API
All paths are under `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/memories?travel_space_id` | Photos, notes, located photos and map note | Trip member |
| GET | `/memories/moments?travel_space_id&person_id` | The trip as moments (runs of photos close in time and place), named from the itinerary when one fits, with who shared each. `person_id` is one person's point of view | Trip member |
| GET | `/memories/film?travel_space_id&person_id` | Trip film storyboard: ordered clips. Free gets a watermarked 20-second teaser; Trip Pass, Keeper or Premium gets the full film; `person_id` (a person's own cut) is 402 on free. `rendered` is false until a video renderer is connected | Trip member |
| GET | `/memories/trip-storage?travel_space_id` | The trip pool while a Trip Pass is active, plus the caller's own use | Trip member |
| GET | `/memories/storage` | `used_bytes`, `limit_bytes`, `remaining_bytes` for the caller | Signed-in user |
| POST | `/memories/photos/upload` | Share a photo (multipart original and optional preview) | Contributor and above |
| GET | `/memories/photos/{id}/file?size=thumb\|original&download=true` | The preview or the identical original | Trip member |
| POST | `/memories/photos` | Save a metadata-only reference (legacy) | Trip editor |
| DELETE | `/memories/photos/{id}` | Remove a photo and its files | Sharer or trip owner |
| POST | `/memories/notes` | Add a dated journal note | Trip editor |
| DELETE | `/memories/notes/{id}` | Delete a note | Trip editor |
| POST | `/travel-spaces/{id}/leave?remove_my_photos=` | Leave, optionally removing own shared photos | Member except owner |

## Moments and trip film
`services/moments.py` groups photos by capture time (a gap over 2 hours, a new day, or a move over 1.5 km starts a new moment), labels each from the closest itinerary item that day (a restaurant, activity, destination or stay) or the most common place name, and picks the largest original as its cover. The film is a storyboard: a cover for 3.5 s and one or two more shots for 2.5 s each (60 clips at most). Upload and the metadata route accept `captured_at`, which also fills `taken_on`. The video itself is not rendered yet, and best-shot choosing on the phone, the trip-end nudge, the yearly recap and the world map are not built.

## Data
`apps/api/app/models/memories.py`:
- `memory_photos`: user_id, travel_space_id, asset_key (unique with user_id), filename, taken_on, latitude, longitude, place_label, caption, album; since migration `b3d7f1a9c5e2`: `file_key`, `thumb_key`, `content_type`, `file_size`, `sha256` (indexed). Since migration `e5a1c7b3d9f2` (2026-12-22) `file_size` is a 64-bit BigInteger, so files above about 2 GB fit.
- `captured_at` (migration `d1f4b8c27a93`) is the exact capture time.
- `trip_passes`: one row per trip (travel_space_id unique, bought_by_id, tier, storage_bytes, expires_at, source).
- `journal_notes`: user_id, travel_space_id, on_date, body.
Both cascade when the user or trip is deleted (files are deleted by code). Schemas are in `apps/api/app/memory_schemas.py`.

## Settings
`KEEPER_PHOTO_QUOTA_BYTES` (75 GB), `PREMIUM_PHOTO_QUOTA_BYTES` (now 100 GB), `TRIP_PASS_{WEEKEND,WEEK,MONTH}_BYTES` and `_DAYS`, `FILM_TEASER_CLIPS` (8). `PHOTO_QUOTA_BYTES` (per person, default 1 GB), `PHOTO_MAX_BYTES` (per file, default 40 MB), and the shared storage settings `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_UPLOAD_URL_SECONDS`, `R2_DOWNLOAD_URL_SECONDS`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `STORAGE_BUCKET`. On the phone: photo-library permission (read to share, write-only to save) and optional location permission on Android for place names.

## Tests
- `apps/api/tests/test_shared_photos.py`: members share, view and download byte-identical originals and previews; a stranger is blocked; a viewer cannot upload; duplicates 409; delete permissions; quota and file-type limits with usage numbers; leaving with and without removing own photos.
- `apps/api/tests/test_memories.py`: a photo is saved as metadata only, the same asset is refused with 409, `located` and `map_note` are returned, and the AI recap uses the caption and journal note without inventing landmarks.

- `apps/api/tests/test_memory_engine.py`: moments split by time, film teaser and full, Trip Pass pool.

## History
- `fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.`
- `9482baa 2026-11-25 Connect several Gmail inboxes, fix gallery photos in Memories, use the traveller's local date.`
- `8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.`

## Related
[Map](map.md), [AI companion](ai-companion.md), [Home dashboard](home-dashboard.md), [Travel spaces](travel-spaces.md), [Trip members and roles](trip-members-and-roles.md)

**Videos and the download window.** Upload accepts MP4 and MOV as well as photos, sniffed from the bytes. Size caps and the 30-day download window after a Trip Pass ends are described in [premium-and-costs.md](premium-and-costs.md). Tests: `apps/api/tests/test_media_limits.py`.

*Last reviewed: 2026-12-15 against commit 2085dcf*

## 2026-12-17: memories by city and day

- `/memories/[id]` opens on the day view: a 4-column grid under each day, with the city and a short summary of that day's itinerary.
- City chips with photo counts filter the page (`?city=`). They show only when the photos cover more than one city. "Save all" saves the filtered photos.
- **Make a highlight** on a day opens the trip story (`/memories/story/[id]`).
- After a trip, the trip space itself opens on these photos. See [Trip phases](trip-phases.md).

## 2026-12-21: storage, video and film limits (d67e6c1)

- Limit errors carry a `code`: photo upload and direct-upload `complete` return 413 `storage_full` when the person's quota and the trip's Trip Pass pool are both full; a video over the plan limit returns 413 `video_too_large` (the `upload-url` step checks it first); a person's own film cut returns 402 `film_locked`. See [API reference](../api-reference.md#plan-limit-codes).
- Storage bar, storage-full sheet, video-too-large sheet, film unlock bar (with the watermark bottom-right at 60% and a "Preview" tag) and the after-trip card, all in `components/paywall/moments.tsx`. Each hands off to the paywall with its trigger.

## 2026-12-21: sharing keeps going after one failure (8352888)

- A photo that fails to upload is retried once after 1.5 s. If it still fails, the app checks `GET /health`: if Vyago answers, only that photo counts as "could not be shared" and the rest continue. Sharing stops only when Vyago is unreachable. If some photos were already shared, the notice says "The connection dropped, so the rest are still on your phone. Share again to finish." (`lib/photoShare.ts`, `stopped: 'offline'`).
- A video whose direct upload to R2 fails falls back to the regular upload when it is 250 MB or less, instead of failing with "Could not reach Vyago".
- In development builds the underlying error is logged to the Metro console with a `[share]` prefix.
- Photo and file requests (thumbnails, uploads, place photos) have their own per-token limit of 600 a minute (`RATE_LIMIT_MEDIA_PER_MINUTE`), so browsing a photo grid or sharing a trip no longer hits the general 120-a-minute limit and shows "Too many requests". See [Configuration and operations](../configuration-and-operations.md).

*Last reviewed: 2026-12-22 (commit pending) · picker-first Share photos with fallbacks, storage meter refresh after share and delete, `file_size` BigInteger (migration `e5a1c7b3d9f2`). Previously 2026-12-21 (d1cc6d9) · **Make a share card** button (flag `SHARE_CARDS`, `app/memories/[id].tsx`). Previously 2026-12-21 (8352888) · photo and file requests get their own rate window; storage and video limit moments, `storage_full`, `video_too_large`, `film_locked` codes. Previously 2026-12-17 against commit f1e46bd.*
