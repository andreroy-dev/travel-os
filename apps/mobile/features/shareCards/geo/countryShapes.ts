/**
 * Country shapes and copy for the New Country cards (spec 6.4). Pure: no React Native, tested in node.
 *
 * Mainland boxes leave out far-flung territories so the hero outline is the country people picture
 * (France without its overseas departments, the lower 48, Norway without Svalbard). Countries not listed
 * fall back to the bounding box of their main polygons.
 */
import { geoArea, geoBounds, geoMercator, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';

type Shape = Feature<Geometry, { code: string; name: string }>;
export type Box = [[number, number], [number, number]];

/** [[west, south], [east, north]] in degrees. East may pass 180 for countries across the antimeridian. */
export const MAINLAND_BOX: Record<string, Box> = {
  AU: [[112.9, -43.7], [153.7, -10.6]],
  CL: [[-75.8, -56.0], [-66.4, -17.5]],
  CO: [[-79.1, -4.3], [-66.8, 12.5]],
  DK: [[8.0, 54.5], [15.3, 57.8]],
  EC: [[-81.1, -5.1], [-75.2, 1.5]],
  ES: [[-9.4, 35.9], [4.4, 43.9]],
  FR: [[-5.2, 41.3], [9.6, 51.2]],
  GB: [[-8.7, 49.9], [1.8, 60.9]],
  IN: [[68.0, 6.7], [97.4, 35.5]],
  NL: [[3.3, 50.7], [7.3, 53.6]],
  NO: [[4.5, 57.9], [31.2, 71.2]],
  NZ: [[166.3, -47.4], [178.6, -34.3]],
  PT: [[-9.6, 36.9], [-6.1, 42.2]],
  RU: [[27.0, 41.1], [190.0, 77.8]],
  US: [[-125.0, 24.4], [-66.9, 49.4]],
  YE: [[42.5, 12.5], [53.2, 19.0]],
  ZA: [[16.4, -34.9], [32.9, -22.1]],
};

/** Short display names for long country names (used when the full name will not fit, spec 6.4.2). */
export const SHORT_NAMES: Record<string, string> = {
  AE: 'UAE',
  AG: 'Antigua & Barb.',
  BA: 'Bosnia & Herz.',
  CD: 'DR Congo',
  CF: 'Central Afr. Rep.',
  CI: "Côte d'Ivoire",
  CZ: 'Czechia',
  DO: 'Dominican Rep.',
  GB: 'UK',
  GQ: 'Eq. Guinea',
  KN: 'St Kitts & Nevis',
  KP: 'North Korea',
  KR: 'South Korea',
  LA: 'Laos',
  MH: 'Marshall Is.',
  MK: 'N. Macedonia',
  PG: 'Papua N. Guinea',
  SB: 'Solomon Is.',
  ST: 'São Tomé',
  TT: 'Trinidad & Tob.',
  US: 'USA',
  VA: 'Vatican',
  VC: 'St Vincent',
};

export function shortName(code: string, name: string): string {
  return SHORT_NAMES[code.toUpperCase()] ?? name;
}

/** Polygons at least this share of the largest count as the country's body when no box is listed. */
const BODY_SHARE = 0.05;

/** The box a country's outline is fitted to: the listed mainland box, else the bounds of its main polygons. */
export function shapeBox(code: string, f: Shape): Box {
  const listed = MAINLAND_BOX[code.toUpperCase()];
  if (listed) return listed;
  let body: Shape = f;
  if (f.geometry.type === 'MultiPolygon') {
    const parts = f.geometry.coordinates.map((coordinates) => ({ coordinates, area: geoArea({ type: 'Polygon', coordinates }) }));
    const biggest = Math.max(...parts.map((x) => x.area));
    body = { ...f, geometry: { type: 'MultiPolygon', coordinates: parts.filter((x) => x.area >= biggest * BODY_SHARE).map((x) => x.coordinates) } };
  }
  const [[w, s], [e, n]] = geoBounds(body);
  return [[w, s], [e < w ? e + 360 : e, n]];
}

/** Mercator centred on the box, fitted inside width × height and clipped to it, so far territories drop out. */
export function shapeProjection(box: Box, width: number, height: number): GeoProjection {
  const [[w, s], [e, n]] = box;
  const p = geoMercator().rotate([-(w + e) / 2, 0]);
  p.fitExtent([[0, 0], [width, height]], { type: 'MultiPoint', coordinates: [[w, s], [e, n], [w, n], [e, s]] });
  return p.clipExtent([[-1, -1], [width + 1, height + 1]]);
}

/** SVG path for a country fitted to width × height (its mainland box). Empty when there is no outline. */
export function shapeD(code: string, f: Shape | undefined, width: number, height: number): string {
  if (!f || width <= 0 || height <= 0) return '';
  const p = shapeProjection(shapeBox(code, f), width, height);
  return geoPath(p)(f) ?? '';
}

/** Rarity copy (spec 6.4): under 25% reads as rare, otherwise as company. Null hides the line. */
export function rarityCopy(pct: number | null | undefined): string | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  const n = Math.max(1, Math.min(100, Math.floor(pct)));
  return n < 25 ? `Only ${n}% of Vyago travellers have been here` : `You join ${n}% of Vyago travellers here`;
}

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 22nd, 101st. */
export function ordinalSuffix(n: number): string {
  const v = Math.abs(Math.trunc(n));
  const teen = v % 100;
  if (teen >= 11 && teen <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[v % 10] ?? 'th'}`;
}

/**
 * Advance widths of the card title font (Archivo SemiCondensed ExtraBold, fonts.title) in 1/1000 em, read from
 * the font file's hmtx table. Accented letters measure as their base letter; anything else as a wide capital.
 */
const TITLE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,'\u2019&-#()";
const TITLE_ADVANCE = [
  665, 659, 671, 672, 618, 560, 722, 694, 301, 563, 682, 553, 836, 695, 722, 624, 722, 667, 617, 603, 689, 645, 888, 654, 649, 610,
  554, 564, 543, 564, 551, 323, 555, 560, 263, 262, 550, 263, 835, 560, 564, 564, 564, 363, 512, 345, 560, 510, 772, 547, 509, 480,
  560, 539, 557, 559, 556, 560, 560, 545, 556, 560, 165, 283, 283, 242, 252, 723, 302, 577, 371, 371,
];
const ADVANCE = new Map([...TITLE_CHARS].map((c, i) => [c, TITLE_ADVANCE[i] / 1000]));
const UNKNOWN_ADVANCE = 0.75;
/** Headroom for rendering differences between platforms (hinting, text shadow), so a fitted name never ellipsizes. */
const FIT_SLACK = 1.04;

function advance(ch: string): number {
  return ADVANCE.get(ch) ?? ADVANCE.get(ch.normalize('NFD')[0]) ?? UNKNOWN_ADVANCE;
}

/** Width of `text` set in the card title font at `size`, with a little headroom. */
export function textWidth(text: string, size: number): number {
  let units = 0;
  for (const ch of text) units += advance(ch);
  return units * size * FIT_SLACK;
}

export interface FittedName { lines: string[]; size: number }

/** Split at the space that best balances two lines. */
function twoLines(text: string): string[] | null {
  const words = text.split(' ');
  if (words.length < 2) return null;
  let best: string[] | null = null;
  for (let i = 1; i < words.length; i += 1) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    if (!best || Math.max(...pair.map((x) => x.length)) < Math.max(...best.map((x) => x.length))) best = pair;
  }
  return best;
}

/**
 * Long country names (spec 6.4.2): try each size step on one line, then two lines at the smallest step,
 * then the short name on one line, then the short name on two lines at the smallest step. If even that is too
 * wide, the short name (one or two lines, whichever allows the bigger size) shrinks below the smallest step until it fits,
 * so templates never have to cut the name off.
 */
export function fitName(name: string, short: string, maxWidth: number, steps: number[], caps: boolean): FittedName {
  const shown = (t: string) => (caps ? t.toUpperCase() : t);
  const fits = (lines: string[], size: number) => lines.every((l) => textWidth(shown(l), size) <= maxWidth);
  const smallest = steps[steps.length - 1];
  for (const size of steps) if (fits([name], size)) return { lines: [shown(name)], size };
  const pair = twoLines(name);
  if (pair && fits(pair, smallest)) return { lines: pair.map(shown), size: smallest };
  for (const size of steps) if (fits([short], size)) return { lines: [shown(short)], size };
  const shortPair = twoLines(short);
  if (shortPair && fits(shortPair, smallest)) return { lines: shortPair.map(shown), size: smallest };
  const sizeFor = (lines: string[]) => Math.floor(Math.min(...lines.map((l) => maxWidth / textWidth(shown(l), 1))));
  const options = [[short], ...(shortPair ? [shortPair] : [])].map((lines) => ({ lines: lines.map(shown), size: Math.min(smallest, sizeFor(lines)) }));
  return options.reduce((a, b) => (b.size > a.size ? b : a));
}

export const TALLY_MAX_TILES = 25;
export const TALLY_OUTLINE_LIMIT = 60;

export interface TallyLayout {
  /** Tiles in first-visit order, the new country last. */
  tiles: { code: string; isNew: boolean }[];
  /** Countries not shown, for the "+N more" tile (0 = no such tile). */
  more: number;
  /** False over 60 countries: tiles show dots, not outlines (spec 6.4.3). */
  outlines: boolean;
}

/** Up to 25 tiles; over 25, the last 24 plus a "+N more" tile; over 60, dot tiles. */
export function tallyLayout(visited: string[], newCode: string): TallyLayout {
  const code = newCode.toUpperCase();
  const others = visited.map((c) => c.toUpperCase()).filter((c, i, all) => c !== code && all.indexOf(c) === i);
  const total = others.length + 1;
  const outlines = total <= TALLY_OUTLINE_LIMIT;
  if (total <= TALLY_MAX_TILES) return { tiles: [...others, code].map((c) => ({ code: c, isNew: c === code })), more: 0, outlines };
  const shown = others.slice(-(TALLY_MAX_TILES - 2));
  return {
    tiles: [...shown, code].map((c) => ({ code: c, isNew: c === code })),
    more: total - shown.length - 1,
    outlines,
  };
}

/** Codes whose outlines the New Country cards need: the country plus the tally tiles (at most 25). */
export function outlineCodes(visited: string[], newCode: string): string[] {
  const layout = tallyLayout(visited, newCode);
  return layout.outlines ? layout.tiles.map((t) => t.code) : [newCode.toUpperCase()];
}
