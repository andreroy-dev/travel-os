/**
 * Adaptive scrim measurement (spec 7), native. Downscales the photo to 270 px wide with
 * expo-image-manipulator, decodes it with Skia, reads the RGBA pixels and hands them to the
 * pure maths in logic.ts. Skia is a native module: in builds without it (an older dev build),
 * this returns null and the card keeps the 0.68 fallback. Web uses scrimSampler.web.ts.
 */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { TurboModuleRegistry } from 'react-native';

import { scrimAlphaFromPixels } from './logic';
import { SIZES } from './tokens';
import type { Format } from './types';

type SkiaModule = typeof import('@shopify/react-native-skia');

let skia: SkiaModule | null | undefined;

function loadSkia(): SkiaModule | null {
  if (skia !== undefined) return skia;
  skia = null;
  try {
    if (!TurboModuleRegistry.get('RNSkiaModule')) return skia;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    skia = require('@shopify/react-native-skia') as SkiaModule;
  } catch {
    skia = null;
  }
  return skia;
}

/** Width of the downscaled copy that is measured. */
export const SAMPLE_WIDTH = 270;

/** True when this build can measure photos (Skia is linked). */
export const scrimSamplerReady = () => loadSkia() !== null;

/** The scrim alpha for a photo on a card, or null when it can't be measured here (the caller keeps 0.68). */
export async function measureScrimAlpha(uri: string, format: Format, zone: number): Promise<number | null> {
  const mod = loadSkia();
  if (!mod) return null;
  try {
    const rendered = await ImageManipulator.manipulate(uri).resize({ width: SAMPLE_WIDTH }).renderAsync();
    const saved = await rendered.saveAsync({ format: SaveFormat.PNG, base64: true });
    if (!saved.base64) return null;
    const image = mod.Skia.Image.MakeImageFromEncoded(mod.Skia.Data.fromBase64(saved.base64));
    if (!image) return null;
    const width = image.width();
    const height = image.height();
    const pixels = image.readPixels(0, 0, {
      width, height, colorType: mod.ColorType.RGBA_8888, alphaType: mod.AlphaType.Unpremul,
    });
    if (!(pixels instanceof Uint8Array)) return null;
    return scrimAlphaFromPixels(pixels, width, height, SIZES[format], zone);
  } catch {
    return null;
  }
}
