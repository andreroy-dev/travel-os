/** Export (spec 10): capture the real-size card, re-encode photos without metadata, save or share. */
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import { PixelRatio, type View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { exportFileName } from './logic';
import { SIZES } from './tokens';
import type { Background, Format, ShareObject } from './types';

/**
 * Capture the offscreen card at exactly 1080 × height pixels. JPEG 0.92 for photo and colour,
 * PNG with alpha for clear. The file is renamed so its name carries no trip details.
 */
export async function exportCard(ref: RefObject<ComponentRef<typeof View> | null>, object: ShareObject, template: string, format: Format, bg: Background): Promise<string> {
  const { width, height } = SIZES[format];
  const ratio = PixelRatio.get();
  const png = bg.kind === 'clear';
  const tmp = await captureRef(ref, {
    format: png ? 'png' : 'jpg',
    quality: 0.92,
    width: width / ratio,
    height: height / ratio,
    result: 'tmpfile',
  });
  const target = `${FileSystem.cacheDirectory}${exportFileName(object, template, format, bg)}`;
  await FileSystem.deleteAsync(target, { idempotent: true });
  await FileSystem.moveAsync({ from: tmp, to: target });
  return target;
}

/**
 * Re-encode a chosen photo (max 2160 px on the long side, JPEG 0.9). Re-encoding writes a fresh
 * file with no EXIF, so GPS and camera data never reach the card.
 */
export async function cleanPhoto(uri: string, width?: number, height?: number): Promise<string> {
  const long = Math.max(width ?? 0, height ?? 0);
  const resize = long > 2160 ? [(width ?? 0) >= (height ?? 0) ? { resize: { width: 2160 } } : { resize: { height: 2160 } }] : [];
  const out = await manipulateAsync(uri, resize, { compress: 0.9, format: SaveFormat.JPEG });
  return out.uri;
}

export async function shareFile(uri: string, png: boolean): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(uri, { mimeType: png ? 'image/png' : 'image/jpeg', UTI: png ? 'public.png' : 'public.jpeg', dialogTitle: 'Share your trip' });
}

/** Save with add-only access on iOS. Returns false when the person refused access. */
export async function saveFile(uri: string): Promise<boolean> {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) return false;
  await MediaLibrary.saveToLibraryAsync(uri);
  return true;
}
