/**
 * Adaptive scrim alpha for a photo-backed card (spec 7). Returns 0.68 straight away, then the measured
 * alpha once the photo has been sampled. Results are memoised per (photo, format, zone) for the session;
 * a new photo, format or zone measures again. Export never waits on this.
 */
import { useEffect, useState } from 'react';

import { SCRIM_FALLBACK, scrimKey } from './logic';
import { measureScrimAlpha } from './scrimSampler';
import type { Format } from './types';

export type ScrimRegion = { format: Format; zone: number };

const cache = new Map<string, number>();
const pending = new Map<string, Promise<number>>();

function measure(uri: string, { format, zone }: ScrimRegion): Promise<number> {
  const key = scrimKey(uri, format, zone);
  const hit = pending.get(key);
  if (hit) return hit;
  const job = measureScrimAlpha(uri, format, zone)
    .catch(() => null)
    .then((a) => {
      const alpha = a ?? SCRIM_FALLBACK;
      cache.set(key, alpha);
      pending.delete(key);
      return alpha;
    });
  pending.set(key, job);
  return job;
}

/** Ink scrim alpha for `photoUri` on a card of `region.format` with its text zone starting at `region.zone`. */
export function useScrimAlpha(photoUri: string | null | undefined, region: ScrimRegion): number {
  const { format, zone } = region;
  const key = photoUri ? scrimKey(photoUri, format, zone) : null;
  const [measured, setMeasured] = useState<{ key: string; alpha: number } | null>(null);

  useEffect(() => {
    if (!photoUri || !key || cache.has(key)) return;
    let live = true;
    measure(photoUri, { format, zone }).then((alpha) => {
      if (live) setMeasured({ key, alpha });
    });
    return () => {
      live = false;
    };
  }, [photoUri, key, format, zone]);

  if (!key) return SCRIM_FALLBACK;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  return measured?.key === key ? measured.alpha : SCRIM_FALLBACK;
}
