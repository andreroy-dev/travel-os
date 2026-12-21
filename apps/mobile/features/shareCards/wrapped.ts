/**
 * Pure rules for Travel Wrapped (spec 5.3, 6.6): card copy, chart scaling and export names.
 * No React Native imports, so node tests can run them.
 */
import type { WrappedData } from './types';

export const WRAPPED_CARDS = [0, 1, 2, 3] as const;

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Index of the month with the most days away; ties go to the earlier month, and -1 for an empty year. */
export function busiestMonth(daysPerMonth: number[]): number {
  let best = -1;
  daysPerMonth.forEach((d, i) => {
    if (d > 0 && (best < 0 || d > daysPerMonth[best])) best = i;
  });
  return best;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** "{year} Wrapped" is only offered from 1 November to 31 December of that year (device local date). */
export function wrappedAvailable(now: Date): { available: boolean; year: number } {
  return { available: now.getMonth() >= 10, year: now.getFullYear() };
}

/** Bar length for a value against the largest one, never below a visible stub. */
export function barLength(value: number, max: number, width: number, min = 12): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.max(min, Math.round((value / max) * width));
}

/** Histogram bar heights for the 12 months, leaving room above each bar for its value. */
export function monthHeights(daysPerMonth: number[], height: number, room = 56): number[] {
  const max = Math.max(0, ...daysPerMonth);
  return daysPerMonth.map((d) => barLength(d, max, height - room, 6));
}

/** Footer dash states: the current card is on, the rest are off. */
export function dashes(card: number): boolean[] {
  return WRAPPED_CARDS.map((i) => i === card);
}

/** "The Slow Explorer" → ["The Slow", "Explorer"]: the last word drops to its own line. */
export function splitName(name: string): [string, string] {
  const words = name.trim().split(/\s+/);
  if (words.length < 2) return [name.trim(), ''];
  return [words.slice(0, -1).join(' '), words[words.length - 1]];
}

/** "The Slow Explorer" → "Slow Explorer" (Spotlight drops the article to keep the fact short). */
export function shortName(name: string): string {
  return name.replace(/^The\s+/i, '');
}

function topMeta(d: WrappedData): string {
  const [first, second] = d.topDestinations;
  if (!first) return '';
  const days = plural(first.days, 'day');
  return second && first.days > second.days ? `${days} · more than anywhere else` : days;
}

export interface BigNumberCopy {
  kicker: string;
  /** The fact drawn huge in the foreground colour (empty when the whole fact is in the accent). */
  fact: string;
  /** Accent words under (or beside) the fact. */
  accent: string[];
  meta: string;
}

export function bigNumberCopy(d: WrappedData, card: number): BigNumberCopy {
  if (card === 0) {
    return {
      kicker: 'This year you went to',
      fact: String(d.countries),
      accent: [d.countries === 1 ? 'country' : 'countries'],
      meta: `and ${plural(d.cities, 'city', 'cities')} over ${plural(d.daysAway, 'day')} away`,
    };
  }
  if (card === 1) return { kicker: 'You kept coming back to', fact: d.topDestinations[0]?.countryName ?? '', accent: [], meta: topMeta(d) };
  if (card === 2) {
    const m = busiestMonth(d.daysPerMonth);
    return {
      kicker: 'Your busiest month',
      fact: m < 0 ? '' : MONTHS[m],
      accent: [],
      meta: m < 0 ? '' : `${d.daysPerMonth[m]} of ${daysInMonth(d.year, m)} days on the road`,
    };
  }
  return { kicker: 'Your travel personality', fact: '', accent: splitName(d.personality.name).filter(Boolean), meta: d.personality.line };
}

export interface SpotlightCopy {
  label: string;
  fact: string;
  meta: string;
}

export function spotlightCopy(d: WrappedData, card: number): SpotlightCopy {
  if (card === 0) return { label: d.countries === 1 ? 'country' : 'countries', fact: String(d.countries), meta: `${plural(d.cities, 'city', 'cities')} · ${plural(d.daysAway, 'day')} away` };
  if (card === 1) {
    const top = d.topDestinations[0];
    return { label: 'top destination', fact: top?.countryName ?? '', meta: top ? plural(top.days, 'day') : '' };
  }
  if (card === 2) {
    const m = busiestMonth(d.daysPerMonth);
    return { label: 'busiest month', fact: m < 0 ? '' : MONTHS[m], meta: m < 0 ? '' : `${plural(d.daysPerMonth[m], 'day')} on the road` };
  }
  return { label: 'travel personality', fact: shortName(d.personality.name), meta: d.personality.line };
}

/**
 * Advance widths of the card number font (Archivo Condensed ExtraBold) in 1/1000 em, read from the bundled
 * font file. Used to size one-line numerals and facts without relying on adjustsFontSizeToFit, which only
 * shrinks text on native.
 */
const NUMBER_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,'\u2019&-#()";
const NUMBER_ADVANCE = [
  584, 572, 589, 589, 537, 479, 629, 601, 273, 496, 593, 484, 758, 604, 634, 550, 634, 584, 537, 532, 594, 560, 797, 572, 566, 538,
  491, 495, 475, 495, 484, 294, 478, 490, 238, 238, 490, 238, 733, 491, 493, 495, 495, 319, 446, 305, 491, 447, 684, 482, 444, 425,
  495, 452, 489, 493, 487, 494, 495, 464, 487, 495, 142, 248, 248, 221, 225, 630, 272, 530, 368, 368,
];
const NUMBER_ADVANCE_OF = new Map([...NUMBER_CHARS].map((c, i) => [c, NUMBER_ADVANCE[i] / 1000]));

/** Width of `text` in the card number font at `size`, with 4% headroom for platform rendering differences. */
export function numberTextWidth(text: string, size: number): number {
  let units = 0;
  for (const ch of text) units += NUMBER_ADVANCE_OF.get(ch) ?? NUMBER_ADVANCE_OF.get(ch.normalize('NFD')[0]) ?? 0.7;
  return units * size * 1.04;
}

/** Largest size up to `size` at which `text` fits `maxWidth` on one line in the number font. */
export function fitNumberSize(text: string, size: number, maxWidth: number): number {
  const w = numberTextWidth(text, 1);
  return w <= 0 ? size : Math.min(size, Math.floor(maxWidth / w));
}

/** Lines `text` wraps to at word breaks in the number font at `size` within `maxWidth` (greedy, like the renderer). */
export function wrapNumberText(text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last != null && numberTextWidth(`${last} ${word}`, size) <= maxWidth) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** Number of lines the Spotlight fact may take; the design wraps "Slow Explorer" onto two lines at 190. */
export const SPOTLIGHT_FACT_LINES = 2;

/**
 * Spotlight fact size: 320, or 190 when the fact is longer than 6 characters. With `maxWidth`, shrunk further
 * when needed so it wraps onto at most two lines with no word wider than the card.
 */
export function spotlightFactSize(fact: string, base = 320, long = 190, maxWidth?: number): number {
  let size = fact.length > 6 ? long : base;
  if (maxWidth == null) return size;
  const words = fact.split(/\s+/).filter(Boolean);
  for (const w of words) size = fitNumberSize(w, size, maxWidth);
  while (size > 1 && wrapNumberText(fact, size, maxWidth).length > SPOTLIGHT_FACT_LINES) size -= 1;
  return size;
}

export function chartTitle(d: WrappedData, card: number): string {
  if (card === 0) return `${plural(d.countries, 'country', 'countries')}, ${plural(d.cities, 'city', 'cities')}`;
  if (card === 1) return d.topDestinations[0] ? `${d.topDestinations[0].countryName}, by a stretch` : 'Where you went';
  if (card === 2) {
    const m = busiestMonth(d.daysPerMonth);
    return m < 0 ? 'Your year away' : `${MONTHS[m]} was the big one`;
  }
  return d.personality.name;
}

/** End labels for a trait track, low end first. */
const TRAIT_ENDS: Record<string, [string, string]> = {
  Pace: ['Fast', 'Slow'],
  'Getting around': ['Fly-first', 'Rail-first'],
  'Days out': ['Late starts', 'Early starts'],
};

export function traitEnds(label: string): [string, string] {
  return TRAIT_ENDS[label] ?? ['', ''];
}

/** Knob centre on a track, kept inside the track. */
export function knobX(position: number, width: number, knob = 40): number {
  const p = Math.min(1, Math.max(0, position));
  return knob / 2 + p * (width - knob);
}

/** Template id for one card of the series, so each export gets its own file name (logic.exportFileName). */
export function wrappedExportId(templateId: string, card: number): string {
  return `${templateId}-card${card + 1}`;
}

/** Rows a wrapped flow of items takes, packed greedily left to right. */
function packedHeight(sizes: number[], width: number, gap: number): number {
  let rowW = 0;
  let rowH = 0;
  let total = 0;
  for (const s of sizes) {
    if (rowW > 0 && rowW + gap + s > width) {
      total += rowH + gap;
      rowW = 0;
      rowH = 0;
    }
    rowW += (rowW > 0 ? gap : 0) + s;
    rowH = Math.max(rowH, s);
  }
  return total + rowH;
}

/**
 * Dot count scale: 1 draws 128 px country dots and 62 px city dots with a 26 px gap. Steps down until every dot
 * fits the chart box (minimum 0.1).
 */
export function dotScale(countries: number, cities: number, width: number, height: number): number {
  for (let k = 1; k > 0.1; k = Math.round((k - 0.05) * 100) / 100) {
    const sizes = [...Array(countries).fill(128 * k), ...Array(cities).fill(62 * k)];
    if (packedHeight(sizes, width, 26 * k) <= height) return k;
  }
  return 0.1;
}
