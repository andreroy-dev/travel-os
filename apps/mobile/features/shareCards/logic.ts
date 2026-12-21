/**
 * Pure rules for share cards (no React Native imports, so node tests can run them).
 * Spec sections 4.2 (title fit, numbers), 5.4 (stat toggles), 6.2 (route strip), 7 (scrim), 10 (file names).
 */
import type { Background, CityStop, Format, ShareObject, StatKey, StatToggleState, TripCardData } from './types';

// ---------- title fit ----------

/** Characters ≤ 18 → base; ≤ 30 → base × 0.78; longer → base × 0.64. The view then clamps to 2 lines. */
export function titleSize(title: string, base: number): number {
  const n = [...title.trim()].length;
  if (n <= 18) return base;
  if (n <= 30) return Math.round(base * 0.78);
  return Math.round(base * 0.64);
}

// ---------- numbers and dates ----------

export function formatNumber(n: number, locale?: string): string {
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(n));
  } catch {
    return String(Math.round(n));
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: m - 1, d };
}

/** "3 – 16 Apr 2026", "28 Mar – 2 Apr 2026", "30 Dec 2025 – 2 Jan 2026". */
export function dateRange(start: string | null, end: string | null): string {
  if (!start || !end) return '';
  const a = parts(start);
  const b = parts(end);
  if (a.y !== b.y) return `${a.d} ${MONTHS[a.m]} ${a.y} – ${b.d} ${MONTHS[b.m]} ${b.y}`;
  if (a.m !== b.m) return `${a.d} ${MONTHS[a.m]} – ${b.d} ${MONTHS[b.m]} ${b.y}`;
  if (a.d === b.d) return `${a.d} ${MONTHS[a.m]} ${a.y}`;
  return `${a.d} – ${b.d} ${MONTHS[b.m]} ${b.y}`;
}

/** Kicker month: "APR 2026". */
export function kickerMonth(start: string | null): string {
  if (!start) return '';
  const p = parts(start);
  return `${MONTHS[p.m].toUpperCase()} ${p.y}`;
}

// ---------- stats ----------

export const STAT_ORDER: StatKey[] = ['days', 'countries', 'cities', 'distance', 'flights', 'nights'];
export const MAX_STATS = 4;

export const DEFAULT_TOGGLES: StatToggleState = {
  days: true,
  countries: true,
  cities: true,
  distance: true,
  flights: false,
  nights: false,
  routeStrip: true,
  dates: true,
};

export function statValue(data: TripCardData, key: StatKey): number {
  switch (key) {
    case 'days': return data.days;
    case 'countries': return data.countries;
    case 'cities': return data.cities;
    case 'distance': return data.distanceKm;
    case 'flights': return data.flights;
    case 'nights': return data.nights;
  }
}

/** Zero values, and counts of exactly 1 for countries or cities, are never shown. */
export function statAvailable(data: TripCardData, key: StatKey): boolean {
  const v = statValue(data, key);
  if (v <= 0) return false;
  if ((key === 'countries' || key === 'cities') && v === 1) return false;
  return true;
}

/** The stats to draw, in order: switched on, available, at most 4. */
export function visibleStats(data: TripCardData, toggles: StatToggleState): StatKey[] {
  return STAT_ORDER.filter((k) => toggles[k] && statAvailable(data, k)).slice(0, MAX_STATS);
}

/** Flip one stat, refusing a fifth. Returns null when the change is refused. */
export function toggleStat(data: TripCardData, toggles: StatToggleState, key: StatKey): StatToggleState | null {
  if (toggles[key]) return { ...toggles, [key]: false };
  const on = STAT_ORDER.filter((k) => toggles[k] && statAvailable(data, k)).length;
  if (on >= MAX_STATS) return null;
  return { ...toggles, [key]: true };
}

export const STAT_LABEL: Record<StatKey, string> = {
  days: 'Days',
  countries: 'Countries',
  cities: 'Cities',
  distance: 'Travelled',
  flights: 'Flights',
  nights: 'Nights',
};

/** Meta line: "{dates} · {n} nights · {n} flights"; with one country, its name replaces the hidden count. */
export function metaLine(data: TripCardData, toggles: StatToggleState): string {
  const bits: string[] = [];
  if (toggles.dates) {
    const range = dateRange(data.startDate, data.endDate);
    if (range) bits.push(range);
  }
  if (data.nights > 0 && !visibleStats(data, toggles).includes('nights')) bits.push(`${data.nights} ${data.nights === 1 ? 'night' : 'nights'}`);
  if (data.flights > 0 && !visibleStats(data, toggles).includes('flights')) bits.push(`${data.flights} ${data.flights === 1 ? 'flight' : 'flights'}`);
  if (data.countries === 1 && data.stops[0]?.countryName) bits.push(data.stops[0].countryName);
  return bits.join(' · ');
}

// ---------- route strip ----------

/** Metro codes for cities whose IATA code isn't their first 3 letters. */
const METRO: Record<string, string> = {
  tokyo: 'TYO', london: 'LON', paris: 'PAR', 'new york': 'NYC', milan: 'MIL', rome: 'ROM', moscow: 'MOW',
  stockholm: 'STO', 'são paulo': 'SAO', 'sao paulo': 'SAO', seoul: 'SEL', osaka: 'OSA', chicago: 'CHI',
  washington: 'WAS', bucharest: 'BUH', 'buenos aires': 'BUE', jakarta: 'JKT', beijing: 'BJS', shanghai: 'SHA',
};

export function cityCode(city: string): string {
  const key = city.trim().toLowerCase();
  if (METRO[key]) return METRO[key];
  const letters = key.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
  return letters.slice(0, 3).toUpperCase();
}

export type StripItem = { kind: 'code'; code: string } | { kind: 'more'; count: number };

/** At most 6 codes: first, last and the 4 longest stays; the others fold into one "+N". */
export function routeStrip(stops: CityStop[], cap = 6): StripItem[] {
  if (stops.length <= cap) return stops.map((s) => ({ kind: 'code', code: cityCode(s.city) }));
  const middle = stops.slice(1, -1).map((s, i) => ({ s, i: i + 1 }));
  const keep = new Set(
    [...middle].sort((a, b) => b.s.nights - a.s.nights || a.i - b.i).slice(0, cap - 2).map((x) => x.i),
  );
  keep.add(0);
  keep.add(stops.length - 1);
  const out: StripItem[] = [];
  let hidden = 0;
  stops.forEach((s, i) => {
    if (keep.has(i)) {
      if (hidden) out.push({ kind: 'more', count: hidden });
      hidden = 0;
      out.push({ kind: 'code', code: cityCode(s.city) });
    } else {
      hidden += 1;
    }
  });
  return out;
}

// ---------- scrim (section 7) ----------

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** WCAG relative luminance of an sRGB colour (0–255 channels). */
export function luminance([r, g, b]: RGB): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: RGB, b: RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const INK: RGB = [15, 26, 24];
export const PHOTO_LABEL: RGB = hexToRgb('#D5E3DE');
export const WHITE: RGB = [255, 255, 255];
export const SCRIM_FLOOR = 0.35;
export const SCRIM_FALLBACK = 0.68;

/** Ink over a pixel, blended per channel in sRGB. */
export function blend(pixel: RGB, alpha: number): RGB {
  return [0, 1, 2].map((i) => alpha * INK[i] + (1 - alpha) * pixel[i]) as RGB;
}

/** Smallest ink alpha (step 0.01, floor 0.35) that keeps labels ≥ 4.5:1 and white numbers ≥ 3:1 over the brightest pixel. */
export function scrimAlpha(brightest: RGB | null): number {
  if (!brightest) return SCRIM_FALLBACK;
  for (let step = 0; step <= 100; step += 1) {
    const a = step / 100;
    const under = blend(brightest, a);
    if (contrast(PHOTO_LABEL, under) >= 4.5 && contrast(WHITE, under) >= 3) return Math.max(a, SCRIM_FLOOR);
  }
  return 1;
}

/** The 95th-percentile brightest pixel of a list (by luminance). */
export function percentileBrightest(pixels: RGB[], p = 0.95): RGB | null {
  if (!pixels.length) return null;
  const sorted = [...pixels].sort((a, b) => luminance(a) - luminance(b));
  return sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))];
}

/** Where the text zone starts on a Ledger card, as a share of the height. */
export const LEDGER_ZONE: Record<Format, number> = { '9x16': 0.4, '4x5': 0.3, '1x1': 0.22 };

// ---------- export ----------

export function backgroundName(bg: Background): 'photo' | 'teal' | 'night' | 'paper' | 'clear' {
  return bg.kind === 'solid' ? bg.color : bg.kind;
}

/** `vyago-{object}-{template}-{format}.jpg|png`. Never the trip title, a city or a date. */
export function exportFileName(object: ShareObject, template: string, format: Format, bg: Background): string {
  const slug = template.split('.').pop()!.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  return `vyago-${object}-${slug}-${format}.${bg.kind === 'clear' ? 'png' : 'jpg'}`;
}
