/**
 * Map maths for the Map Sticker (spec 6.3, 8). Pure: no React Native, tested in node.
 * Coordinates are public city centres (2 dp) and country outlines, used only to draw.
 */
import { geoArea, geoBounds, geoDistance, geoInterpolate, geoMercator, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';

export interface GeoCity { name: string; lat: number; lon: number }
export interface XY { x: number; y: number }
export type CountryFeature = Feature<Geometry, { code: string; name: string }>;

/** A drawn dot. Cities closer than DOT_MERGE_PX share one dot; `members` are their indexes in the input. */
export interface MapDot extends XY { members: number[]; name: string }
export interface MapLabel extends XY { text: string }
export interface MapCountry { code: string; name: string; d: string; centroid: XY; width: number; small: boolean }

export interface MapGeometry {
  width: number;
  height: number;
  land: string;
  route: string;
  dots: MapDot[];
  labels: MapLabel[];
  countries: MapCountry[];
}

export const EARTH_KM = 6371;
export const LEG_POINTS = 48;
export const STRAIGHT_KM = 200;
export const DOT_MERGE_PX = 14;
export const MIN_SPAN = 30;
const PAD = 0.1;
const CLIP = 24;

/**
 * Antimeridian rule (spec 8): when the longitudes span more than 180°, the trip crosses the
 * Pacific, so add 360 to anything west of −150 and the crop stays one piece.
 */
export function unwrapLons(lons: number[]): number[] {
  if (!lons.length) return lons;
  const span = Math.max(...lons) - Math.min(...lons);
  return span > 180 ? lons.map((l) => (l < -150 ? l + 360 : l)) : lons;
}

/** Corner points of the crop: bounding box, at least MIN_SPAN° wide (when asked), plus 10% each side. */
export function cropBox(points: [number, number][], minSpan = MIN_SPAN): [[number, number], [number, number]] | null {
  if (!points.length) return null;
  const lons = unwrapLons(points.map((p) => p[0]));
  const lats = points.map((p) => p[1]);
  let w = Math.min(...lons);
  let e = Math.max(...lons);
  let s = Math.min(...lats);
  let n = Math.max(...lats);
  if (e - w < minSpan) {
    const mid = (w + e) / 2;
    w = mid - minSpan / 2;
    e = mid + minSpan / 2;
  }
  const padX = (e - w) * PAD;
  const padY = Math.max((n - s) * PAD, 0.5);
  w -= padX;
  e += padX;
  s = Math.max(-80, s - padY);
  n = Math.min(80, n + padY);
  return [[w, s], [e, n]];
}

/** Mercator centred on the crop and fitted to width × height (fitExtent keeps the aspect). */
export function fitProjection(box: [[number, number], [number, number]], width: number, height: number): GeoProjection {
  const [[w, s], [e, n]] = box;
  const mid = (w + e) / 2;
  const p = geoMercator().rotate([-mid, 0]);
  p.fitExtent([[0, 0], [width, height]], { type: 'MultiPoint', coordinates: [[w, s], [e, n], [w, n], [e, s]] });
  return p.clipExtent([[-CLIP, -CLIP], [width + CLIP, height + CLIP]]);
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

/** Great-circle legs, 48 points each; legs under 200 km are straight. */
export function routeD(p: GeoProjection, cities: GeoCity[]): string {
  if (cities.length < 2) return '';
  let d = '';
  for (let i = 1; i < cities.length; i += 1) {
    const a: [number, number] = [cities[i - 1].lon, cities[i - 1].lat];
    const b: [number, number] = [cities[i].lon, cities[i].lat];
    const km = geoDistance(a, b) * EARTH_KM;
    const steps = km < STRAIGHT_KM ? [a, b] : Array.from({ length: LEG_POINTS + 1 }, (_, k) => geoInterpolate(a, b)(k / LEG_POINTS));
    steps.forEach((c, k) => {
      const xy = p(c as [number, number]);
      if (!xy) return;
      d += `${k === 0 ? (i === 1 ? 'M' : 'L') : 'L'}${fmt(xy[0])} ${fmt(xy[1])}`;
    });
  }
  return d;
}

/** Collapse dots closer than `minPx` into the first one. */
export function collapseDots(pts: (XY & { name: string })[], minPx = DOT_MERGE_PX): MapDot[] {
  const out: MapDot[] = [];
  pts.forEach((p, i) => {
    const near = out.find((d) => Math.hypot(d.x - p.x, d.y - p.y) < minPx);
    if (near) near.members.push(i);
    else out.push({ x: p.x, y: p.y, name: p.name, members: [i] });
  });
  return out;
}

/** Labels on the first city, the first hub (the next dot after it) and the last city only. */
export function pickLabels(dots: MapDot[]): MapLabel[] {
  if (!dots.length) return [];
  const idx = dots.length >= 3 ? [0, 1, dots.length - 1] : dots.map((_, i) => i);
  return idx.map((i) => ({ x: dots[i].x, y: dots[i].y, text: dots[i].name }));
}

/** Polygons at least this share of a country's largest one count as its body (drops the Azores, keeps Hokkaido). */
const BODY_SHARE = 0.05;

/** The country without its far-flung small islands, used to frame the map and place callouts. Drawing uses the full outline. */
export function mainland(f: CountryFeature): CountryFeature {
  if (f.geometry.type !== 'MultiPolygon') return f;
  const parts = f.geometry.coordinates.map((coordinates) => ({ coordinates, area: geoArea({ type: 'Polygon', coordinates }) }));
  const biggest = Math.max(...parts.map((x) => x.area));
  const keep = parts.filter((x) => x.area >= biggest * BODY_SHARE).map((x) => x.coordinates);
  return { ...f, geometry: { type: 'MultiPolygon', coordinates: keep } };
}

function boxOfFeature(f: CountryFeature): [number, number][] {
  const [[w, s], [e, n]] = geoBounds(mainland(f));
  const east = e < w ? e + 360 : e;
  return [[w, s], [east, n]];
}

export interface GeometryInput {
  cities: GeoCity[];
  land: FeatureCollection | Feature | null;
  countries?: CountryFeature[];
  width: number;
  height: number;
  /** 'route' fits the cities; 'countries' fits the visited countries (spec 6.3.2). */
  fit?: 'route' | 'countries';
}

/**
 * Everything a map template draws, in card pixels.
 * One-city trips fit to the country outline instead (spec 14.1) when it is known.
 */
export function buildGeometry({ cities, land, countries = [], width, height, fit = 'route' }: GeometryInput): MapGeometry {
  const cityPts = cities.map((c) => [c.lon, c.lat] as [number, number]);
  let box = cropBox(cityPts);
  const onlyCountry = cities.length <= 1 && countries.length === 1;
  if ((fit === 'countries' && countries.length) || onlyCountry) {
    const corners = countries.flatMap(boxOfFeature);
    const byCountry = cropBox(corners, onlyCountry ? 0 : MIN_SPAN);
    box = byCountry;
    if (fit === 'countries' && countries.length > 1 && byCountry && cityPts.length) {
      // A country wider than 40% of the map would swamp the rest: crop to where they went instead.
      const p = fitProjection(byCountry, width, height);
      const path = geoPath(p);
      const tooWide = countries.some((f) => {
        const [[x0], [x1]] = path.bounds(mainland(f));
        return x1 - x0 > width * 0.4;
      });
      if (tooWide) box = cropBox(cityPts);
    }
  }
  if (!box) return { width, height, land: '', route: '', dots: [], labels: [], countries: [] };
  const p = fitProjection(box, width, height);
  const path = geoPath(p).digits(1);
  const projected = cities
    .map((c) => {
      const xy = p([c.lon, c.lat]);
      return xy ? { x: xy[0], y: xy[1], name: c.name } : null;
    })
    .filter((v): v is XY & { name: string } => v !== null);
  const dots = collapseDots(projected);
  return {
    width,
    height,
    land: land ? path(land) ?? '' : '',
    route: routeD(p, cities),
    dots,
    labels: pickLabels(dots),
    countries: countries.map((f) => {
      const body = mainland(f);
      const [cx, cy] = path.centroid(body);
      const [[x0], [x1]] = path.bounds(body);
      const w = Number.isFinite(x1 - x0) ? x1 - x0 : 0;
      return { code: f.properties.code, name: f.properties.name, d: path(f) ?? '', centroid: { x: cx, y: cy }, width: w, small: w < DOT_MERGE_PX };
    }),
  };
}

/** Land drawn under an existing projection given as Mercator scale and translate (Route Poster). */
export function landD(land: FeatureCollection | Feature, scale: number, translate: [number, number], width: number, height: number): string {
  const p = geoMercator().scale(scale).translate(translate).clipExtent([[-CLIP, -CLIP], [width + CLIP, height + CLIP]]);
  return geoPath(p).digits(1)(land) ?? '';
}
