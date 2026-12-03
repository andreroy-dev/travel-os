# Memories
> Trip photos from your own gallery, sorted by place and day, plus a short journal for each trip.

## What it does (for users)
- The Memories screen of a trip collects the photos you took from the day before the trip starts to the day after it ends, with their date and place.
- Photos can be viewed **by place** or **by day**, opened full size, removed from the trip, and shown on the trip map.
- You can write a dated journal note ("Today's note").
- The image file stays in your phone's gallery. Travel OS saves only a reference, the date, the coordinates, a place name and an optional caption or album.
- Nothing is analysed. The AI companion can use captions and notes in a recap, but it does not look at the pictures.

## How it works
- **Gallery sync** (`apps/mobile/lib/photoSync.ts`). The window runs from midnight the day before `start_date` to the end of the day after `end_date` (never later than now). A trip with no start date has no window ("outside_trip"). Photos are read with `expo-media-library` in pages of 50, at most 400 per run, and each new one is posted to `POST /memories/photos` with its `asset_key` (the gallery asset id), file name, local date, coordinates and a place name.
- **Place names** come from on-device reverse geocoding (`expo-location`), cached per 2-decimal coordinate. On Android it is skipped unless location permission is already granted; the app never asks for it here.
- **Permission.** Photo access is asked only when the user presses "Allow photo access" or "Check gallery for new photos". The automatic run when the screen opens never prompts, and only runs if access was already granted and at least 30 minutes passed since the last run for that trip. On web nothing syncs.
- **Local URIs.** The map from asset id to the photo's on-device address is kept in local storage (`memory-asset-uris`), so a photo synced from another phone shows "On another phone" instead of an image. Older photos that were copied into the app are still shown from a legacy key.
- **Duplicates.** `asset_key` is unique per user; saving the same one twice returns 409 "That photo is already saved on this account." The app treats 409 as already saved.
- **Validation.** Latitude must be -90 to 90 and longitude -180 to 180, else 422. Text fields are trimmed. Notes are 1 to 4000 characters.
- **Permissions.** Creating, listing and deleting all check Travel Space access. Photos and notes belong to a trip, so every member of the trip can list them and, through the trip-membership rules, delete them. Each row also records who added it.
- **Listing** (`GET /memories`) returns `photos` (by date, then creation), `notes` (by date), `located` (the photos that have both coordinates) and a `map_note`: "A map provider is not connected, so photos with coordinates are listed rather than drawn on a map."
- **Other readers.** The AI companion receives the caller's own photo captions, places, albums and notes for the trip (`services/memories.py`). `GET /map/points` returns the caller's own photos with coordinates (see [Map](map.md)). Home counts the caller's photos for the trip. Account export includes both tables.
- `apps/mobile/lib/photoMeta.ts` (`fieldsFromExif`) builds the same fields from EXIF data of a photo (date from `DateTimeOriginal`, signed GPS from the reference letters S and W).

Known gaps:
- `fieldsFromExif` is not imported anywhere in the mobile app, so the EXIF route is unused; the gallery sync is the only way photos are added.
- The mobile app has no way to edit a caption or album, although the API accepts both and the assistant reads them.
- `GET /memories` lists everyone's photos in the trip, but the AI context, Home count and map points use only the caller's own, so numbers can differ in a trip with several members.
- Notes can only be written for today in the app; the API takes any date.
- Photos taken during the trip window but added to the gallery later are found by creation time, not the photo's EXIF date.

## Screens and components
- `apps/mobile/app/memories/[id].tsx`: Memories screen. Stats row, gallery permission card, "Check gallery for new photos", By place / By day switch, photo groups, full-screen viewer with "Remove from trip", "See them on the map", Journal list and "Write today's note" sheet.
- `apps/mobile/lib/photoSync.ts` and `photoMeta.ts`: described above.
- `apps/mobile/app/map.tsx`: photo points open this screen.
- App config `apps/mobile/app.json`: the `expo-media-library` plugin carries the photo-access explanation shown by the system.

## API
All paths are under `/api/v1`.

| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/memories?travel_space_id` | Photos, notes, located photos and map note for a trip | Trip member |
| POST | `/memories/photos` | Save a photo reference (409 if already saved) | Trip member |
| DELETE | `/memories/photos/{photo_id}` | Remove a photo from the trip (the gallery file is untouched) | Trip member |
| POST | `/memories/notes` | Add a dated journal note | Trip member |
| DELETE | `/memories/notes/{note_id}` | Delete a note | Trip member |

## Data
`apps/api/app/models/memories.py`, created in migration `f2fb84cb8af7_long_stay_money_memories_wallet_tools.py`:
- `memory_photos`: user_id, travel_space_id, asset_key (unique with user_id), filename, taken_on, latitude, longitude, place_label, caption, album.
- `journal_notes`: user_id, travel_space_id, on_date, body.
Both cascade when the user or trip is deleted. Schemas are in `apps/api/app/memory_schemas.py`.

## Settings
None on the server. On the phone: the photo-library permission configured in `app.json`, and optional location permission on Android for place names.

## Tests
- `apps/api/tests/test_memories.py`: a photo is saved as metadata only, the same asset is refused with 409, `located` and `map_note` are returned, and the AI recap uses the caption and journal note without inventing landmarks.

## History
- `fca77a7 2026-11-24 Build out Travel OS toward launch: adaptive home, trip hub, native map, wallet uploads and gallery photos.`
- `9482baa 2026-11-25 Connect several Gmail inboxes, fix gallery photos in Memories, use the traveller's local date.`
- `8161cca 2026-11-28 Add trip members and roles, booking identity fields and onboarding profile.`

## Related
[Map](map.md), [AI companion](ai-companion.md), [Home dashboard](home-dashboard.md), [Travel spaces](travel-spaces.md), [Trip members and roles](trip-members-and-roles.md)

*Last reviewed: 2026-12-02 against commit 662e5b6.*
