/**
 * The card preview's accessibility label (spec 15): the same words the API gives a shared
 * link's image as alt text (apps/api/app/services/share_links.py card_text and alt_text).
 * No React Native imports, so node tests can run it.
 */
import type { LinkObject } from './linkLogic';
import type { BadgeKind, MilestoneData, NewCountryData, TripCardData, WrappedData } from './types';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const ALT_LABELS: Record<LinkObject, string> = {
  trip: 'Trip card', map: 'Map card', new_country: 'New country card', milestone: 'Badge card', wrapped: 'Travel Wrapped card',
};
const BADGE_UNITS: Record<BadgeKind, string> = { countries: 'countries', daysAbroad: 'days abroad', continents: 'continents' };

/** 12610 → "12,610", like Python's f"{n:,}". */
function grouped(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function plural(n: number, one: string, many: string): string {
  return `${grouped(n)} ${n === 1 ? one : many}`;
}

function monthOf(iso: string | null | undefined): string {
  if (!iso || iso.length < 7) return '';
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  return month >= 1 && month <= 12 ? `${MONTHS[month - 1]} ${year}` : '';
}

type TripText = Pick<TripCardData, 'title' | 'days' | 'countries' | 'cities' | 'distanceKm' | 'startDate'>;

export type AltInput =
  | { object: 'trip' | 'map'; data: TripText }
  | { object: 'new_country'; data: Pick<NewCountryData, 'countryName' | 'ordinal' | 'month' | 'year'> }
  | { object: 'milestone'; data: Pick<MilestoneData, 'kind' | 'value' | 'tier' | 'earnedMonth'> }
  | { object: 'wrapped'; data: Pick<WrappedData, 'year' | 'countries' | 'cities' | 'daysAway'> };

/** Title and " · "-joined summary, as the API stores them on a link. */
export function cardText(input: AltInput): { title: string; summary: string } {
  if (input.object === 'trip' || input.object === 'map') {
    const d = input.data;
    const parts: string[] = [];
    if (d.days) parts.push(plural(d.days, 'day', 'days'));
    if (d.countries) parts.push(plural(d.countries, 'country', 'countries'));
    if (d.cities) parts.push(plural(d.cities, 'city', 'cities'));
    if (d.distanceKm) parts.push(`${grouped(d.distanceKm)} km`);
    const month = monthOf(d.startDate);
    if (month) parts.push(month);
    return { title: d.title || 'A trip', summary: parts.join(' · ') };
  }
  if (input.object === 'new_country') {
    const d = input.data;
    return { title: `${d.countryName} · country #${d.ordinal}`, summary: `${d.month} ${d.year}` };
  }
  if (input.object === 'milestone') {
    const d = input.data;
    const tier = d.tier ? d.tier[0].toUpperCase() + d.tier.slice(1) : '';
    return { title: `${grouped(d.value)} ${BADGE_UNITS[d.kind]} · ${tier}`, summary: d.earnedMonth || '' };
  }
  const d = (input as Extract<AltInput, { object: 'wrapped' }>).data;
  const parts = [plural(d.countries, 'country', 'countries'), plural(d.cities, 'city', 'cities'), `${plural(d.daysAway, 'day', 'days')} away`];
  return { title: `${d.year} Wrapped`, summary: parts.join(' · ') };
}

/** "Trip card: Lisbon to Tokyo, 14 days, 3 countries, 6 cities, 12,610 km, April 2026." */
export function cardAltText(input: AltInput): string {
  const { title, summary } = cardText(input);
  const details = [title, ...summary.split(' · ')].filter(Boolean).join(', ');
  return `${ALT_LABELS[input.object]}: ${details}.`;
}
