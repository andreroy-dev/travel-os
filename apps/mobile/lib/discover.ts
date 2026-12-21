/**
 * Discover: result types, tabs, and the plain-code sort and filters (wireframes B1–B11).
 * Everything here runs on the phone over results the server already returned, so sorting
 * and filtering never cost a provider call.
 */
import type { SFSymbol } from 'expo-symbols';

export type ProviderCard = { provider: string; provider_id: string; kind: string; url: string; disclosure: string; target?: string };

export type RoomOffer = { name: string; amount: string; currency: string | null; refundable: boolean | null; board?: string | null };

/** A free, credited place photo the server copied from Wikimedia into its own storage. */
export type StoredPhoto = {
  url_small: string;
  url_large: string;
  author: string | null;
  license: string | null;
  license_url?: string | null;
  source_url: string | null;
  width?: number | null;
  height?: number | null;
};

/** "Photo: Ana Lopes, CC BY-SA 4.0" */
export function photoCredit(photo: StoredPhoto | null | undefined): string | null {
  if (!photo) return null;
  const parts = [photo.author, photo.license].filter(Boolean);
  return parts.length ? `Photo: ${parts.join(', ')}` : null;
}

export type Listing = {
  provider: string;
  external_id: string;
  name: string;
  category?: string;
  description?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  price_amount: string | null;
  price_currency: string | null;
  price_basis: string | null;
  rating: number | null;
  review_count?: number | null;
  rating_source?: string | null;
  images?: string[];
  photo?: StoredPhoto | null;
  attribution?: string | null;
  refundable?: boolean | null;
  address?: string | null;
  booking_url: string | null;
  availability?: string;
  last_updated: string;
  start_at?: string | null;
  end_at?: string | null;
  duration_minutes?: number | null;
  stops?: number | null;
  price_level?: number | null;
  provider_id?: string | null;
  price_label?: string | null;
  details?: Record<string, unknown> | null;
  /** The search kind this came from (stay, activity, flight, ground, place). */
  kind?: string;
  /** Which city of the trip it was searched for. */
  target?: string;
};

export type SearchOut = {
  cards: ProviderCard[];
  listings: Listing[];
  errors?: Record<string, string>;
  searched?: string[];
  query?: Record<string, unknown>;
};

export type TabKey = 'stay' | 'flight' | 'activity' | 'food' | 'coworking' | 'gym' | 'ground';

export const TABS: { key: TabKey; label: string; icon: SFSymbol; kind: string; term?: string; noun: string }[] = [
  { key: 'stay', label: 'Stays', icon: 'bed.double', kind: 'stay', noun: 'stays' },
  { key: 'flight', label: 'Flights', icon: 'airplane', kind: 'flight', noun: 'flights' },
  { key: 'activity', label: 'Activities', icon: 'ticket', kind: 'activity', noun: 'experiences' },
  { key: 'food', label: 'Food', icon: 'fork.knife', kind: 'place', term: 'restaurants', noun: 'places to eat' },
  { key: 'coworking', label: 'Coworking', icon: 'laptopcomputer', kind: 'place', term: 'coworking spaces', noun: 'coworking spaces' },
  { key: 'gym', label: 'Gyms', icon: 'dumbbell', kind: 'place', term: 'gyms', noun: 'gyms' },
  { key: 'ground', label: 'Trains & buses', icon: 'tram', kind: 'ground', noun: 'routes' },
];

export function tabOf(key: TabKey) {
  return TABS.find((tab) => tab.key === key) ?? TABS[0];
}

export type SortKey = 'best' | 'price' | 'rating' | 'closest' | 'fastest' | 'direct';

export const SORTS: Record<'stay' | 'flight' | 'other', { key: SortKey; label: string; body: string }[]> = {
  stay: [
    { key: 'best', label: 'Best match', body: 'Rating, then price, then how close it is' },
    { key: 'price', label: 'Cheapest', body: 'Live-data providers only' },
    { key: 'rating', label: 'Best rated', body: 'Weighted by number of reviews' },
    { key: 'closest', label: 'Closest', body: 'To the centre of the place you searched' },
  ],
  flight: [
    { key: 'price', label: 'Cheapest', body: 'Recent fares, lowest first' },
    { key: 'fastest', label: 'Fastest', body: 'Shortest time in the air' },
    { key: 'best', label: 'Best match', body: 'Price, time and stops together' },
    { key: 'direct', label: 'Direct', body: 'Non-stop flights first' },
  ],
  other: [
    { key: 'best', label: 'Best match', body: 'Rating, then price' },
    { key: 'price', label: 'Cheapest', body: 'Priced results only' },
    { key: 'rating', label: 'Best rated', body: 'Weighted by number of reviews' },
    { key: 'closest', label: 'Closest', body: 'To the centre of the place you searched' },
  ],
};

export function sortsFor(tab: TabKey) {
  return tab === 'stay' ? SORTS.stay : tab === 'flight' ? SORTS.flight : SORTS.other;
}

export type Filters = {
  priceMax: number | null;
  minRating: number | null;
  types: string[];
  mustHaves: string[];
  freeCancellation: boolean;
};

export const NO_FILTERS: Filters = { priceMax: null, minRating: null, types: [], mustHaves: [], freeCancellation: false };

export const STAY_TYPES = ['Hotel', 'Villa', 'Apartment', 'Hostel', 'Guesthouse'];
export const MUST_HAVES = ['Kitchen', 'Workspace', 'Pool', 'Air-con', 'Quiet', 'Breakfast'];
const WORDS: Record<string, RegExp> = {
  Hotel: /hotel|resort|inn\b/i,
  Villa: /villa/i,
  Apartment: /apartment|apartemen|condo|flat\b|suite|residence/i,
  Hostel: /hostel|dorm/i,
  Guesthouse: /guest ?house|homestay|b&b|bed and breakfast/i,
  Kitchen: /kitchen|kitchenette/i,
  Workspace: /workspace|desk|wi-?fi|work/i,
  Pool: /pool/i,
  'Air-con': /air[- ]?con|a\/c|air condition/i,
  Quiet: /quiet|peaceful|tranquil|calm|secluded/i,
  Breakfast: /breakfast/i,
};

export function filterCount(f: Filters) {
  return (f.priceMax != null ? 1 : 0) + (f.minRating != null ? 1 : 0) + f.types.length + f.mustHaves.length + (f.freeCancellation ? 1 : 0);
}

/** Price for one night (stays) or one person (everything else), for sorting and the price filter. */
export function unitPrice(item: Listing): number | null {
  if (item.price_amount == null) return null;
  const amount = Number(item.price_amount);
  if (!Number.isFinite(amount)) return null;
  const nights = Number(item.details?.nights ?? 0);
  return item.price_basis === 'total' && nights > 0 ? amount / nights : amount;
}

function text(item: Listing) {
  const rooms = Array.isArray(item.details?.rooms) ? (item.details!.rooms as RoomOffer[]).map((r) => `${r.name} ${r.board ?? ''}`).join(' ') : '';
  return `${item.name} ${item.description ?? ''} ${String(item.details?.room ?? '')} ${String(item.details?.type ?? '')} ${rooms}`;
}

/** Which filters a listing fails. Type and must-haves are matched against its name and description. */
export function applyFilters(items: Listing[], f: Filters): Listing[] {
  return items.filter((item) => {
    const price = unitPrice(item);
    if (f.priceMax != null && (price == null || price > f.priceMax)) return false;
    if (f.minRating != null && (item.rating == null || ratingOutOfFive(item) < f.minRating)) return false;
    if (f.freeCancellation && item.refundable !== true) return false;
    const about = text(item);
    if (f.types.length && !f.types.some((type) => WORDS[type]?.test(about) || (type === 'Hotel' && !/villa|hostel|apartment/i.test(about)))) return false;
    if (f.mustHaves.some((need) => !WORDS[need]?.test(about))) return false;
    return true;
  });
}

/** Providers rate on different scales (live hotel rates 0–10, others 0–5); show and compare out of 5. */
export function ratingOutOfFive(item: Listing): number {
  const r = item.rating ?? 0;
  return r > 5 ? Math.round((r / 2) * 10) / 10 : r;
}

/** Distance in km between two points (haversine). */
export function km(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

export function distanceTo(item: Listing, centre: { latitude: number; longitude: number } | null): number | null {
  if (!centre || item.latitude == null || item.longitude == null) return null;
  return km(centre, { latitude: item.latitude, longitude: item.longitude });
}

export function formatKm(value: number | null): string | null {
  if (value == null) return null;
  return value < 1 ? `${Math.round(value * 1000)} m` : `${value < 10 ? value.toFixed(1) : Math.round(value)} km`;
}

/** Reviews add confidence: a 4.8 from 3 people ranks below a 4.7 from 300. */
function weightedRating(item: Listing) {
  const r = ratingOutOfFive(item);
  if (!r) return 0;
  const n = item.review_count ?? 10;
  return (r * n + 3.5 * 20) / (n + 20);
}

/** Plain-code ranking. Unpriced and link-only results always sit below priced ones when sorting by price. */
export function sortListings(items: Listing[], sort: SortKey, centre: { latitude: number; longitude: number } | null): Listing[] {
  const list = [...items];
  const price = (item: Listing) => unitPrice(item) ?? Number.POSITIVE_INFINITY;
  const far = (item: Listing) => distanceTo(item, centre) ?? Number.POSITIVE_INFINITY;
  const time = (item: Listing) => item.duration_minutes ?? Number.POSITIVE_INFINITY;
  if (sort === 'price') return list.sort((a, b) => price(a) - price(b));
  if (sort === 'rating') return list.sort((a, b) => weightedRating(b) - weightedRating(a));
  if (sort === 'closest') return list.sort((a, b) => far(a) - far(b));
  if (sort === 'fastest') return list.sort((a, b) => time(a) - time(b) || price(a) - price(b));
  if (sort === 'direct') return list.sort((a, b) => (a.stops ?? 9) - (b.stops ?? 9) || price(a) - price(b));
  // Best match: a score from rating, price against the median, distance and (flights) stops and time.
  const prices = list.map(unitPrice).filter((p): p is number => p != null).sort((a, b) => a - b);
  const median = prices.length ? prices[Math.floor(prices.length / 2)] : null;
  const score = (item: Listing) => {
    let s = weightedRating(item);
    const p = unitPrice(item);
    if (p != null && median) s += Math.max(-1, Math.min(1, (median - p) / median));
    const d = distanceTo(item, centre);
    if (d != null) s -= Math.min(1, d / 10);
    if (item.stops != null) s -= item.stops * 0.6;
    if (item.duration_minutes != null) s -= Math.min(1, item.duration_minutes / 1200);
    if (p == null) s -= 0.5;
    return s;
  };
  return list.sort((a, b) => score(b) - score(a));
}

export function money(amount: number, currency: string | null) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency ?? 'USD', maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency ?? ''} ${Math.round(amount)}`.trim();
  }
}

/** "$128 / night", "from $34 / person", or null when the provider shares no price. */
export function priceLine(item: Listing): string | null {
  const unit = unitPrice(item);
  if (unit == null) return null;
  const value = money(unit, item.price_currency);
  if (item.kind === 'stay' || item.category === 'stay') return `${value} / night`;
  if (item.kind === 'activity' || item.category === 'activity') return `from ${value} / person`;
  if (item.price_basis === 'per_person') return `${value} / person`;
  return value;
}

export function seenOn(iso: string | null | undefined) {
  if (!iso) return null;
  const date = new Date(iso.endsWith('Z') || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(date.getTime())) return null;
  return `seen ${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

export function providerLabel(id: string): string {
  const names: Record<string, string> = {
    liteapi: 'Live hotel rates',
    viator: 'Viator',
    viator_live: 'Viator',
    aviasales: 'Aviasales',
    aviasales_live: 'Aviasales',
    google_places: 'Google',
  };
  return names[id] ?? id.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/** The source to name on a result, or null when it should not be shown (live hotel rates stay unbranded). */
export function sourceLabel(item: Listing): string | null {
  return item.provider === 'liteapi' ? null : providerLabel(item.provider);
}

export type StayOffer = {
  name: string;
  board: string | null;
  refundable: boolean | null;
  cancel_by: string | null;
  amount: string;
  currency: string | null;
  max_occupancy: number | null;
  pay_at_hotel: string | null;
  perks: string[];
  /** The provider's own amount when it was converted into the traveller's currency. */
  converted_from: { amount: string; currency: string } | null;
  /** Checkout for this exact room offer on Vyago's booking site; null when that site is not set up. */
  book_url?: string | null;
};

export type StayRoom = {
  name: string;
  description: string | null;
  size: string | null;
  max_occupancy: number | null;
  beds: string | null;
  amenities: string[];
  photos: string[];
  offers: StayOffer[];
};

export type StayReview = {
  score: number | null;
  name: string | null;
  country: string | null;
  type: string | null;
  date: string | null;
  headline: string | null;
  pros: string | null;
  cons: string | null;
};

/** GET /stays/{hotel_id}: everything about one hotel for the stay detail screen (B4). */
export type StayDetail = {
  hotel_id: string;
  name: string | null;
  description: string | null;
  address: string | null;
  stars: number | null;
  rating: number | null;
  review_count: number | null;
  photos: string[];
  facilities: string[];
  check_in: string | null;
  check_out: string | null;
  important_info: string | null;
  highlights: { pros: string[]; cons: string[]; categories: { name: string; rating: number | null }[] };
  rooms: StayRoom[];
  nights: number | null;
  cheapest: StayOffer | null;
  reviews: { total: number; items: StayReview[] };
  book: { provider_id: string; provider: string; url: string }[];
  unavailable: string[];
};

/** The /stays query string for a listing: dates and party from the search it came from. */
export function stayQuery(query: Record<string, unknown> | null | undefined): string {
  const q = query ?? {};
  const params = new URLSearchParams();
  if (typeof q.start_date === 'string' && typeof q.end_date === 'string') {
    params.set('start', q.start_date);
    params.set('end', q.end_date);
  }
  params.set('guests', String(Number(q.guests) || 1));
  params.set('rooms', String(Number(q.rooms) || 1));
  // No currency: the server uses the account's current one, so a change in Settings shows at once.
  return params.toString();
}

export function listingKey(item: Listing) {
  return `${item.target ?? ''}:${item.provider}:${item.external_id}`;
}

export function rooms(item: Listing): RoomOffer[] {
  return Array.isArray(item.details?.rooms) ? (item.details!.rooms as RoomOffer[]) : [];
}

export function kindOf(category: string | undefined): 'transport' | 'activity' | 'stay' {
  if (category === 'flight' || category === 'ground') return 'transport';
  if (category === 'activity' || category === 'place') return 'activity';
  return 'stay';
}

/**
 * Hands a listing (and the search it came from) to the detail, map and compare screens.
 * Results are not stored on the server, so they travel in memory for this app session.
 */
type Stash = {
  listing?: Listing;
  listings?: Listing[];
  cards?: ProviderCard[];
  query?: Record<string, unknown> | null;
  context?: { place: string; dates: string; party: string; centre: { latitude: number; longitude: number } | null; tab: TabKey };
};
const stash = new Map<string, Stash>();
let counter = 0;

export function putStash(value: Stash): string {
  counter += 1;
  const id = String(counter);
  stash.set(id, value);
  if (stash.size > 30) stash.delete(stash.keys().next().value as string);
  return id;
}

export function getStash(id: string | undefined): Stash | null {
  return (id && stash.get(id)) || null;
}

/** The body for `POST /travel-spaces/{id}/suggest`. Live listings carry what the server needs to re-check the price. */
/** The Discover tab a result came from: stays, flights, activities, food, gyms or coworking. */
export function suggestTab(item: Listing, query: Record<string, unknown> | null | undefined): string {
  const kind = item.kind ?? item.category ?? '';
  if (kind === 'stay' || kind === 'flight' || kind === 'activity' || kind === 'event' || kind === 'ground') return kind;
  const text = `${typeof query?.query === 'string' ? query.query : ''} ${item.category ?? ''}`.toLowerCase();
  if (/cowork/.test(text)) return 'coworking';
  if (/\bgym|fitness/.test(text)) return 'gym';
  if (/restaurant|food|cafe|bar|eat/.test(text)) return 'food';
  return kind === 'place' ? 'place' : kind || 'activity';
}

/** A Discover tile suggested to a trip for one day, with the suggester's message. */
export function suggestBody(
  item: Listing,
  query: Record<string, unknown> | null | undefined,
  choice: { day?: string | null; note: string; slotId?: string | null },
) {
  const unit = item.price_amount != null ? Number(item.price_amount) : null;
  const rating = item.rating != null ? Math.min(10, item.rating) : null;
  return {
    kind: kindOf(item.kind ?? item.category),
    title: item.name.slice(0, 160),
    notes: choice.note || null,
    note: choice.note || null,
    day: choice.day ?? null,
    ...(choice.slotId ? { slot_id: choice.slotId } : {}),
    tab: suggestTab(item, query),
    listing: item,
    provider: providerLabel(item.provider).slice(0, 64),
    url: item.booking_url,
    estimated_cost: unit != null && Number.isFinite(unit) ? unit : null,
    currency: item.price_currency,
    free_cancellation: item.refundable ?? null,
    rating,
    ...(item.provider_id && item.external_id
      ? { provider_id: item.provider_id, external_id: item.external_id, listing_query: query ?? null, details: item.details ?? null }
      : {}),
  };
}

/** Saved links use the older category names. */
export function savedCategory(item: Listing) {
  const kind = item.kind ?? item.category;
  return kind === 'stay' ? 'accommodation' : (kind ?? 'accommodation');
}

/** "Deluxe room · $128 / night · seen 4 Dec": one line describing a result in sheets. */
export function summaryLine(item: Listing) {
  const room = rooms(item)[0]?.name ?? (typeof item.details?.room === 'string' ? item.details.room : null);
  return [room, priceLine(item), seenOn(item.last_updated)].filter(Boolean).join(' · ');
}
