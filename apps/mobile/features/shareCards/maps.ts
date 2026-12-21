/** Mercator projection cropped to the route (spec 6.2, Route Poster). Pure maths, tested in node. */
import type { CityStop } from './types';

export interface Pt { x: number; y: number }

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));

/** Fit the stops into width × height: bounding box + 10% padding, at least 30° wide, aspect kept. */
export function projectStops(stops: CityStop[], width: number, height: number): Pt[] {
  return fitStops(stops, width, height)?.pts ?? [];
}

/**
 * The same fit as a Mercator scale and translate, so d3-geo can draw land underneath
 * (d3: x = tx + k·λ, y = ty − k·ln tan(π/4 + φ/2)).
 */
export function stopsTransform(stops: CityStop[], width: number, height: number): { scale: number; translate: [number, number] } | null {
  const f = fitStops(stops, width, height);
  return f ? { scale: f.k, translate: [f.offX - f.minLon * (Math.PI / 180) * f.k, f.offY + f.maxY * f.k] } : null;
}

function fitStops(stops: CityStop[], width: number, height: number) {
  const placed = stops.filter((s) => s.lat != null && s.lon != null) as (CityStop & { lat: number; lon: number })[];
  if (!placed.length) return null;
  let minLon = Math.min(...placed.map((s) => s.lon));
  let maxLon = Math.max(...placed.map((s) => s.lon));
  if (maxLon - minLon < 30) {
    const mid = (minLon + maxLon) / 2;
    minLon = mid - 15;
    maxLon = mid + 15;
  }
  const ys = placed.map((s) => mercY(s.lat));
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);
  const padX = (maxLon - minLon) * 0.1;
  minLon -= padX;
  maxLon += padX;
  const toRad = Math.PI / 180;
  const spanX = (maxLon - minLon) * toRad;
  let spanY = maxY - minY;
  const padY = Math.max(spanY * 0.1, 0.02);
  minY -= padY;
  maxY += padY;
  spanY = maxY - minY;
  const k = Math.min(width / spanX, height / spanY);
  const offX = (width - spanX * k) / 2;
  const offY = (height - spanY * k) / 2;
  const pts = placed.map((s) => ({ x: offX + (s.lon - minLon) * toRad * k, y: offY + (maxY - mercY(s.lat)) * k }));
  return { pts, k, minLon, maxY, offX, offY };
}

/** Gentle arcs between consecutive points, bowed upward like a flight path. */
export function routePath(pts: Pt[]): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const bow = 0.18;
    d += ` Q${(mx + dy * bow).toFixed(1)} ${(my - Math.abs(dx) * bow).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }
  return d;
}
