import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library/legacy';
import { createVideoPlayer } from 'expo-video';
import { Platform } from 'react-native';

import { ApiError, apiUrl } from '@/lib/api';
import { galleryAccess, syncWindow, type SyncSpace } from '@/lib/photoSync';

/**
 * Sharing trip photos. Nothing leaves the phone until the person chooses: either everything
 * taken during the trip dates, or a hand-picked set. The original file is uploaded as it is
 * (never resized or recompressed), so a download on another phone is identical. A small
 * preview is made on the phone only so grids load quickly.
 */

export type GalleryAsset = { id: string; uri: string; filename: string; creationTime: number; width: number; height: number; isVideo?: boolean };
export type ShareProgress = { done: number; total: number; skipped: number; failed: number };
/** `stopped` is 'quota' when storage filled up (the rest wait), 'offline' when the connection dropped part way; `tooLarge` is the size of the first video over the plan's limit. */
export type ShareResult = ShareProgress & { stopped: 'quota' | 'offline' | null; tooLarge: number | null };

const PAGE = 100;
const MAX_ASSETS = 600;

function localDate(ms: number) {
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function mimeOf(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'heic' || ext === 'heif') return 'image/heic';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'mov') return 'video/quicktime';
  if (ext === 'mp4' || ext === 'm4v') return 'video/mp4';
  return 'image/jpeg';
}

/** Photos on this phone taken from the day before the trip to the day after it, newest first. */
export async function tripGalleryAssets(
  space: SyncSpace,
  includeVideos = false,
  /** Without usable trip dates, list the most recent photos instead of refusing (used by "Choose photos"). */
  fallbackToRecent = false,
): Promise<GalleryAsset[] | 'needs_permission' | 'outside_trip'> {
  if (Platform.OS === 'web') return [];
  const window = syncWindow(space);
  if (!window && !fallbackToRecent) return 'outside_trip';
  if ((await galleryAccess(true)) !== 'granted') return 'needs_permission';
  const out: GalleryAsset[] = [];
  let after: string | undefined;
  const cap = window ? MAX_ASSETS : 300;
  while (out.length < cap) {
    const page = await MediaLibrary.getAssetsAsync({
      mediaType: includeVideos ? [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video] : MediaLibrary.MediaType.photo,
      ...(window ? { createdAfter: window.from, createdBefore: window.to } : {}),
      sortBy: [[MediaLibrary.SortBy.creationTime, false]],
      first: PAGE,
      after,
    });
    for (const a of page.assets) {
      out.push({ id: a.id, uri: a.uri, filename: a.filename || 'photo.jpg', creationTime: a.creationTime, width: a.width, height: a.height, isVideo: a.mediaType === MediaLibrary.MediaType.video });
    }
    if (!page.hasNextPage) break;
    after = page.endCursor;
  }
  return out;
}

async function apiJson(token: string, path: string, body?: unknown, method: 'GET' | 'POST' = 'POST'): Promise<Response> {
  try {
    return await fetch(apiUrl(path), {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiError(0, 'Could not reach Vyago. Check your connection and try again.');
  }
}

/** Whether Vyago answers at all, to tell a lost connection from one file that would not upload. */
async function reachable(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(apiUrl('/health'), { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

async function failure(response: Response, fallback: string): Promise<ApiError> {
  const payload = await response.json().catch(() => null);
  return new ApiError(
    response.status,
    typeof payload?.detail === 'string' ? payload.detail : `${fallback} (error ${response.status}).`,
    typeof payload?.code === 'string' ? payload.code : undefined,
  );
}

/**
 * Send a video straight to storage with a short-lived link, so large files never pass through the
 * API. Returns 'unavailable' when the server has no direct storage, so the caller can fall back.
 */
/** A small JPEG of a video's first moments, or null when the phone can't make one (the video then shows a plain tile). */
async function videoThumbnail(uri: string): Promise<string | null> {
  const player = createVideoPlayer(uri);
  try {
    const [frame] = await player.generateThumbnailsAsync(1, { maxWidth: 480 });
    if (!frame) return null;
    const rendered = await ImageManipulator.manipulate(frame).renderAsync();
    const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
    return saved.uri;
  } catch {
    return null;
  } finally {
    player.release();
  }
}

async function shareVideoDirect(token: string, spaceId: string, asset: GalleryAsset, uri: string, size: number, location?: { latitude: number; longitude: number } | null): Promise<'ok' | 'skipped' | 'unavailable'> {
  const type = mimeOf(asset.filename);
  const thumbUri = await videoThumbnail(uri);
  const ticket = await apiJson(token, '/memories/photos/upload-url', {
    travel_space_id: spaceId, asset_key: asset.id, filename: asset.filename, size, content_type: type, with_thumb: thumbUri !== null,
  });
  if (ticket.status === 501) return 'unavailable';
  if (!ticket.ok) throw await failure(ticket, 'Could not start that video');
  const { key, upload_url, content_type, thumb_key, thumb_upload_url } = (await ticket.json()) as {
    key: string; upload_url: string; content_type: string; thumb_key?: string; thumb_upload_url?: string;
  };
  const sent = await FileSystem.uploadAsync(upload_url, uri, {
    httpMethod: 'PUT',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { 'Content-Type': content_type },
  }).catch((err) => {
    if (__DEV__) console.warn('[share] storage upload failed', asset.filename, err);
    // Storage, not Vyago, refused the file: the regular upload below can still take videos up to 250 MB.
    return null;
  });
  if (!sent) {
    if (size <= 250 * 1024 * 1024) return 'unavailable';
    throw new ApiError(0, 'The video could not be uploaded to storage.', 'upload_failed');
  }
  if (sent.status < 200 || sent.status >= 300) throw new ApiError(sent.status, 'The video did not finish uploading. Try again.');
  // The preview is optional: if it fails to upload the video is still shared, just with a plain tile.
  let thumbKey: string | undefined;
  if (thumbUri && thumb_key && thumb_upload_url) {
    const preview = await FileSystem.uploadAsync(thumb_upload_url, thumbUri, {
      httpMethod: 'PUT',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { 'Content-Type': 'image/jpeg' },
    }).catch(() => null);
    if (preview && preview.status >= 200 && preview.status < 300) thumbKey = thumb_key;
  }
  const done = await apiJson(token, '/memories/photos/complete', {
    travel_space_id: spaceId, asset_key: asset.id, filename: asset.filename, key,
    ...(thumbKey ? { thumb_key: thumbKey } : {}),
    taken_on: localDate(asset.creationTime),
    ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}),
  });
  if (done.status === 409) return 'skipped';
  if (!done.ok) throw await failure(done, 'Could not share that video');
  return 'ok';
}

/** Remember the file size on a "video too large" error so the sheet can show it. */
function withSize(err: unknown, size: number): unknown {
  if (err instanceof ApiError && err.code === 'video_too_large') (err as ApiError & { bytes?: number }).bytes = size;
  return err;
}

async function shareOne(token: string, spaceId: string, asset: GalleryAsset): Promise<'ok' | 'skipped'> {
  // The original file: on iPhone this is the full-resolution HEIC or JPEG, not a screen-sized copy.
  const info = await MediaLibrary.getAssetInfoAsync(asset.id, { shouldDownloadFromNetwork: true });
  const uri = info.localUri ?? asset.uri;
  let size = 0;
  if (asset.isVideo) {
    const file = await FileSystem.getInfoAsync(uri);
    size = file.exists && 'size' in file ? file.size : 0;
    const result = await shareVideoDirect(token, spaceId, asset, uri, size, info.location).catch((err) => {
      throw withSize(err, size);
    });
    if (result !== 'unavailable') return result;
    // No direct storage on this server: the regular upload below takes it (capped at 250 MB).
  }
  const thumb = asset.isVideo ? null : await manipulateAsync(uri, [{ resize: { width: 480 } }], { compress: 0.7, format: SaveFormat.JPEG });
  const body = new FormData();
  body.append('file', { uri, name: asset.filename, type: mimeOf(asset.filename) } as unknown as Blob);
  if (thumb) body.append('thumb', { uri: thumb.uri, name: 'preview.jpg', type: 'image/jpeg' } as unknown as Blob);
  body.append('travel_space_id', spaceId);
  body.append('asset_key', asset.id);
  body.append('filename', asset.filename);
  body.append('taken_on', localDate(asset.creationTime));
  if (info.location) {
    body.append('latitude', String(info.location.latitude));
    body.append('longitude', String(info.location.longitude));
  }
  const send = () => fetch(apiUrl('/memories/photos/upload'), {
    method: 'POST',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    body,
  });
  let response: Response;
  try {
    response = await send();
  } catch (first) {
    if (__DEV__) console.warn('[share] upload failed, retrying', asset.filename, first);
    // One retry after a short pause covers a dropped connection or a server that was waking up.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    try {
      response = await send();
    } catch (err) {
      if (__DEV__) console.warn('[share] upload failed again', asset.filename, err);
      throw new ApiError(0, 'Could not reach Vyago. Check your connection and try again.');
    }
  }
  if (response.status === 409) return 'skipped';
  if (!response.ok) throw withSize(await failure(response, 'Could not share that photo'), size);
  return 'ok';
}

/** Upload the chosen photos one at a time, reporting progress. Stops early if storage is full. */
export async function sharePhotos(
  token: string,
  spaceId: string,
  assets: GalleryAsset[],
  onProgress: (p: ShareProgress) => void,
): Promise<ShareResult> {
  const progress: ShareProgress = { done: 0, total: assets.length, skipped: 0, failed: 0 };
  let stopped: ShareResult['stopped'] = null;
  let tooLarge: number | null = null;
  for (const asset of assets) {
    try {
      const result = await shareOne(token, spaceId, asset);
      if (result === 'skipped') progress.skipped += 1;
      else progress.done += 1;
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'storage_full' || (err.status === 413 && !err.code && /storage/i.test(err.message)))) {
        stopped = 'quota';
        break;
      }
      if (err instanceof ApiError && err.code === 'video_too_large') {
        // Keep going with the photos; the sheet explains the video afterwards.
        tooLarge ??= (err as ApiError & { bytes?: number }).bytes ?? 0;
        progress.failed += 1;
        onProgress({ ...progress });
        continue;
      }
      if (__DEV__) console.warn('[share] could not share', asset.filename, err);
      // A failed request only means "offline" when Vyago itself can't be reached. If it answers,
      // the problem was this one file (unreadable, still in iCloud, refused by storage): skip it and go on.
      if (err instanceof ApiError && err.status === 0 && !(await reachable())) {
        if (progress.done === 0) throw err;
        return { ...progress, stopped: 'offline', tooLarge };
      }
      progress.failed += 1;
    }
    onProgress({ ...progress });
  }
  return { ...progress, stopped, tooLarge };
}

/** Authenticated image source for an expo-image view. `thumb` is the small preview. */
export function photoSource(token: string, id: string, size: 'thumb' | 'original') {
  return { uri: apiUrl(`/memories/photos/${id}/file?size=${size}`), headers: { Authorization: `Bearer ${token}` } };
}

/** Download the untouched originals and save them to the phone's photo library. */
export async function saveToPhone(token: string, photos: { id: string; filename: string }[]): Promise<{ saved: number; failed: number }> {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) throw new ApiError(0, 'Allow photo access in Settings to save photos to your phone.');
  let saved = 0;
  let failed = 0;
  for (const photo of photos) {
    const name = photo.filename.replace(/[^\w.-]+/g, '_') || `${photo.id}.jpg`;
    const target = `${FileSystem.cacheDirectory}${photo.id}-${name}`;
    try {
      // A direct signed link when the file is in R2 (big videos never pass through the API); otherwise the API route.
      const direct = await apiJson(token, `/memories/photos/${photo.id}/url?download=true`, undefined, 'GET').then(
        async (r) => (r.ok ? ((await r.json()) as { url: string }).url : null),
        () => null,
      );
      const result = direct
        ? await FileSystem.downloadAsync(direct, target)
        : await FileSystem.downloadAsync(apiUrl(`/memories/photos/${photo.id}/file?download=true`), target, {
            headers: { Authorization: `Bearer ${token}` },
          });
      if (result.status !== 200) throw new Error('download');
      await MediaLibrary.saveToLibraryAsync(result.uri);
      saved += 1;
    } catch {
      failed += 1;
    } finally {
      await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
    }
  }
  return { saved, failed };
}
