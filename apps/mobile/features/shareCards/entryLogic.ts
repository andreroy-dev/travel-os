/**
 * Rules for where share cards are offered (spec 11.1) and the Profile › Share list (spec 14).
 * No React Native imports, so node tests can run them.
 */
import type { BadgeKind, Tier } from './types';

/** First tier targets, as in milestones.ts TIER_TARGETS (a test keeps them equal). */
export const FIRST_TARGETS: Record<BadgeKind, number> = { countries: 10, daysAbroad: 100, continents: 2 };

/** The after-trip prompt shows for this many days after the trip's last day. */
export const ENDED_PROMPT_DAYS = 14;

/** AsyncStorage key remembering that the after-trip prompt for this trip was dismissed or used. */
export function endedPromptKey(tripId: string): string {
  return `share:ended-prompt:${tripId}`;
}

function dayNumber(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000;
}

/** Local calendar date as YYYY-MM-DD. */
export function localIso(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** True from the day after the trip ends through ENDED_PROMPT_DAYS days later. Undated trips never qualify. */
export function endedRecently(endDate: string | null | undefined, today: string, days = ENDED_PROMPT_DAYS): boolean {
  if (!endDate) return false;
  const end = dayNumber(endDate);
  const now = dayNumber(today);
  if (end == null || now == null) return false;
  const since = now - end;
  return since >= 1 && since <= days;
}

/** A trip can be shared once it has at least one stop (a city on its route) or a destination. */
export function canShareTrip(stops: number, destination?: string | null): boolean {
  return stops > 0 || !!(destination && destination.trim());
}

export type ShareableTrip = {
  id: string;
  title: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  destination_name: string | null;
  country_code?: string | null;
  has_cities?: boolean;
};

/** Trips for Profile › Share: not archived, with somewhere to show, newest first (undated last), at most `limit`. */
export function shareableTrips<T extends ShareableTrip>(trips: readonly T[], limit = 8): T[] {
  return trips
    .filter((t) => t.status !== 'archived' && canShareTrip(t.has_cities ? 1 : 0, t.destination_name || t.country_code))
    .sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? ''))
    .slice(0, limit);
}

/** A trip is a draft until both dates are set (the API's rule). */
export function isDraftTrip(t: Pick<ShareableTrip, 'start_date' | 'end_date'>): boolean {
  return !t.start_date || !t.end_date;
}

export type BadgeSummary = { kind: BadgeKind; tier: Tier | null; value: number; firstTarget: number };

const BADGE_TITLE: Record<BadgeKind, string> = { countries: 'Countries', daysAbroad: 'Days abroad', continents: 'Continents' };

/** The first tier to reach, as the locked badge shows it (spec 14): "10 countries", "100 days abroad", "First new continent". */
export function firstTierText(kind: BadgeKind): string {
  const target = FIRST_TARGETS[kind];
  if (kind === 'continents') return 'First new continent';
  return kind === 'countries' ? `${target} countries` : `${target} days abroad`;
}

/** Row text for a badge on Profile › Share. Locked badges can't be opened. */
export function badgeRow(b: BadgeSummary): { kind: BadgeKind; label: string; detail: string; locked: boolean } {
  if (!b.tier) return { kind: b.kind, label: BADGE_TITLE[b.kind], detail: `Locked · ${firstTierText(b.kind)}`, locked: true };
  const tier = b.tier[0].toUpperCase() + b.tier.slice(1);
  return { kind: b.kind, label: BADGE_TITLE[b.kind], detail: `${tier} · ${b.value.toLocaleString('en-US')}`, locked: false };
}

/** Wrapped years to list: the open year first, then earlier years back to the first trip year (at most 5). */
export function wrappedYears(openYear: number, trips: readonly Pick<ShareableTrip, 'start_date' | 'end_date'>[]): number[] {
  const years = new Set<number>();
  for (const t of trips) {
    if (isDraftTrip(t)) continue;
    const y = Number((t.start_date ?? '').slice(0, 4));
    if (y && y <= openYear) years.add(y);
  }
  years.add(openYear);
  return [...years].sort((a, b) => b - a).slice(0, 5);
}

/** Spec 14: the calm message when card data can't load because the phone is offline. */
export const OFFLINE_TEXT = "You're offline. Your card will be here when you're back.";

/** Status 0 is how lib/api reports a network failure (no connection, server unreachable). */
export function loadErrorText(status: number | null | undefined, fallback: string): string {
  return status === 0 ? OFFLINE_TEXT : fallback;
}
