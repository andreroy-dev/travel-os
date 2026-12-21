/**
 * Web build: no Skia here, so photos keep the 0.68 fallback scrim (spec 7). Same exports as scrimSampler.ts.
 */
import type { Format } from './types';

export const SAMPLE_WIDTH = 270;

export const scrimSamplerReady = () => false;

export async function measureScrimAlpha(_uri: string, _format: Format, _zone: number): Promise<number | null> {
  return null;
}
