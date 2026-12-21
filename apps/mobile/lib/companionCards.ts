/** Where a companion card or draft tile goes when tapped: the Discover detail screen, or the trip itinerary. */
type ListingLike = { name?: string; kind?: string; tab?: string } | null | undefined;

export type CardTarget =
  | { type: 'discover'; listing: NonNullable<ListingLike>; pathname: '/discover/listing' | '/discover/flight' }
  | { type: 'itinerary' }
  | { type: 'none' };

export function cardTarget(card: { listing?: unknown }, hasTrip: boolean): CardTarget {
  const listing = card.listing as ListingLike;
  if (listing && typeof listing === 'object' && listing.name) {
    const flight = listing.kind === 'flight' || listing.tab === 'flight';
    return { type: 'discover', listing, pathname: flight ? '/discover/flight' : '/discover/listing' };
  }
  return hasTrip ? { type: 'itinerary' } : { type: 'none' };
}

/** Follow-up chips come from the server only: trimmed, de-duplicated, at most three. */
export function serverChips(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const text = typeof item === 'string' ? item.trim() : '';
    if (text && !out.includes(text)) out.push(text);
  }
  return out.slice(0, 3);
}
