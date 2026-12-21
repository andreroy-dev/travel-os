/**
 * Photo privacy rules for share cards (spec 10, 17): a chosen photo never carries EXIF or GPS into a card.
 * Two layers: the picker is asked not to return EXIF, and the picked file is always re-encoded to a fresh JPEG
 * (which writes no metadata), resized only when it is larger than 2160 px on the long side.
 * No React Native imports, so node tests can check these rules.
 */

/** Options for the photo library picker: images only, full quality, and no EXIF returned. */
export const PHOTO_PICKER_OPTIONS = { mediaTypes: ['images'], quality: 1, exif: false } as const satisfies {
  mediaTypes: 'images'[];
  quality: number;
  exif: boolean;
};

export const PHOTO_MAX_EDGE = 2160;

type Resize = { resize: { width: number } } | { resize: { height: number } };

export interface CleanPhotoPlan {
  /** Resize steps for the image manipulator; empty when the photo is already small enough. */
  actions: Resize[];
  /** Always set: the photo is re-encoded even when no resize is needed, so the output file has no metadata. */
  save: { compress: number; format: 'jpeg' };
}

/** What cleanPhoto does to a picked photo of this size. */
export function cleanPhotoPlan(width?: number, height?: number): CleanPhotoPlan {
  const w = width ?? 0;
  const h = height ?? 0;
  const long = Math.max(w, h);
  const actions: Resize[] = long > PHOTO_MAX_EDGE ? [w >= h ? { resize: { width: PHOTO_MAX_EDGE } } : { resize: { height: PHOTO_MAX_EDGE } }] : [];
  return { actions, save: { compress: 0.9, format: 'jpeg' } };
}
