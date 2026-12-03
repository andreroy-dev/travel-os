import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library/legacy';
import { Platform } from 'react-native';

import { ApiError, apiUrl } from '@/lib/api';
import { galleryPermission, syncWindow, type SyncSpace } from '@/lib/photoSync';

/**
 * Sharing trip photos. Nothing leaves the phone until the person chooses: either everything
 * taken during the trip dates, or a hand-picked set. The original file is uploaded as it is
 * (never resized or recompressed), so a download on another phone is identical. A small
 * preview is made on the phone only so grids load quickly.
 */

export type GalleryAsset = { id: string; uri: string; filename: string; creationTime: number; width: number; height: number };
export type ShareProgress = { done: number; total: number; skipped: number; failed: number };
export type ShareResult = ShareProgress & { stopped: 'quota' | null };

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
  return 'image/jpeg';
}

/** Photos on this phone taken from the day before the trip to the day after it, newest first. */
export async function tripGalleryAssets(space: SyncSpace): Promise<GalleryAsset[] | 'needs_permission' | 'outside_trip'> {
  if (Platform.OS === 'web') return [];
  const window = syncWindow(space);
  if (!window) return 'outside_trip';
  if (!(await galleryPermission(true))) return 'needs_permission';
  const out: GalleryAsset[] = [];
  let after: string | undefined;
  while (out.length < MAX_ASSETS) {
    const page = await MediaLibrary.getAssetsAsync({
      mediaType: MediaLibrary.MediaType.photo,
      createdAfter: window.from,
      createdBefore: window.to,
      sortBy: [[MediaLibrary.SortBy.creationTime, false]],
      first: PAGE,
      after,
    });
    for (const a of page.assets) {
      out.push({ id: a.id, uri: a.uri, filename: a.filename || 'photo.jpg', creationTime: a.creationTime, width: a.width, height: a.height });
    }
    if (!page.hasNextPage) break;
    after = page.endCursor;
  }
  return out;
}

async function shareOne(token: string, spaceId: string, asset: GalleryAsset): Promise<'ok' | 'skipped'> {
  // The original file: on iPhone this is the full-resolution HEIC or JPEG, not a screen-sized copy.
  const info = await MediaLibrary.getAssetInfoAsync(asset.id, { shouldDownloadFromNetwork: true });
  const uri = info.localUri ?? asset.uri;
  const thumb = await manipulateAsync(uri, [{ resize: { width: 480 } }], { compress: 0.7, format: SaveFormat.JPEG });
  const body = new FormData();
  body.append('file', { uri, name: asset.filename, type: mimeOf(asset.filename) } as unknown as Blob);
  body.append('thumb', { uri: thumb.uri, name: 'preview.jpg', type: 'image/jpeg' } as unknown as Blob);
  body.append('travel_space_id', spaceId);
  body.append('asset_key', asset.id);
  body.append('filename', asset.filename);
  body.append('taken_on', localDate(asset.creationTime));
  if (info.location) {
    body.append('latitude', String(info.location.latitude));
    body.append('longitude', String(info.location.longitude));
  }
  let response: Response;
  try {
    response = await fetch(apiUrl('/memories/photos/upload'), {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      body,
    });
  } catch {
    throw new ApiError(0, 'Could not reach Travel OS. Check your connection and try again.');
  }
  if (response.status === 409) return 'skipped';
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiError(response.status, typeof payload?.detail === 'string' ? payload.detail : `Could not share that photo (error ${response.status}).`);
  }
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
  for (const asset of assets) {
    try {
      const result = await shareOne(token, spaceId, asset);
      if (result === 'skipped') progress.skipped += 1;
      else progress.done += 1;
    } catch (err) {
      if (err instanceof ApiError && err.status === 413 && /storage/i.test(err.message)) {
        stopped = 'quota';
        break;
      }
      if (err instanceof ApiError && err.status === 0) throw err;
      progress.failed += 1;
    }
    onProgress({ ...progress });
  }
  return { ...progress, stopped };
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
      const result = await FileSystem.downloadAsync(apiUrl(`/memories/photos/${photo.id}/file?download=true`), target, {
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
