/** Memoised map geometry for the map templates (spec 8). The maths lives in projection.ts. */
import type { FeatureCollection } from 'geojson';
import { useMemo } from 'react';

import type { MapCard } from '../types';
import landJson from './land-110m.json';
import { buildGeometry, landD, type GeoCity, type MapGeometry } from './projection';

export const LAND = landJson as unknown as FeatureCollection;

export function useMapGeometry(card: MapCard, width: number, height: number, fit: 'route' | 'countries' = 'route'): MapGeometry {
  const { cities, outlines } = card;
  return useMemo(() => {
    const pts: GeoCity[] = cities.map((c) => ({ name: c.name, lat: c.lat, lon: c.lon }));
    return buildGeometry({ cities: pts, land: LAND, countries: outlines, width, height, fit });
  }, [cities, outlines, width, height, fit]);
}

/** Land under the Route Poster's own projection. */
export function useLandFor(transform: { scale: number; translate: [number, number] } | null, width: number, height: number): string {
  const k = transform?.scale ?? 0;
  const tx = transform?.translate[0] ?? 0;
  const ty = transform?.translate[1] ?? 0;
  return useMemo(() => (k ? landD(LAND, k, [tx, ty], width, height) : ''), [k, tx, ty, width, height]);
}
