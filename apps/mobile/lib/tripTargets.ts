import type { StayGap, TravelSpace, TripStop } from '@/lib/types';

/** One place Discover searches for a trip: a city, its country and the nights spent there. */
export type SearchTarget = {
  key: string;
  place: string;
  country: string | null;
  /** "Munich, Germany" */
  label: string;
  start: string | null;
  end: string | null;
};

let regions: Intl.DisplayNames | null | undefined;

/** "DE" to "Germany". Falls back to the code where the runtime has no region names. */
export function countryName(code: string | null | undefined): string | null {
  if (!code) return null;
  if (regions === undefined) {
    try {
      regions = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      regions = null;
    }
  }
  try {
    return regions?.of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/** Dates a provider can still sell: nothing in the past, check-out after check-in. */
export function bookableDates(start: string | null | undefined, end: string | null | undefined, today: string) {
  if (!start || !end || end <= today) return null;
  const from = start < today ? today : start;
  return from < end ? { start: from, end } : null;
}

/**
 * The places to search for one trip. A trip with several cities gives one target per city,
 * with that city's own nights; a trip without a city list falls back to its destination and
 * its first open nights (or its dates).
 */
export function tripTargets(space: TravelSpace, stops: TripStop[], gaps: StayGap[], today: string): SearchTarget[] {
  const seen = new Set<string>();
  const out: SearchTarget[] = [];
  for (const stop of stops) {
    const name = stop.name.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    const dates = bookableDates(stop.arrive_on ?? space.start_date, stop.leave_on ?? space.end_date, today);
    const country = countryName(stop.country_code);
    out.push({
      key,
      place: name,
      country: stop.country_code ?? null,
      label: country ? `${name}, ${country}` : name,
      start: dates?.start ?? null,
      end: dates?.end ?? null,
    });
  }
  if (out.length || !space.destination_name) return out;
  const gap = gaps[0];
  const dates = gap ? bookableDates(gap.start, gap.end, today) : bookableDates(space.start_date, space.end_date, today);
  const country = countryName(space.country_code);
  return [
    {
      key: space.destination_name.toLowerCase(),
      place: space.destination_name,
      country: space.country_code ?? null,
      label: country && !space.destination_name.includes(country) ? `${space.destination_name}, ${country}` : space.destination_name,
      start: dates?.start ?? null,
      end: dates?.end ?? null,
    },
  ];
}
