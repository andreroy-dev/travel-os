import type { useRouter } from 'expo-router';

import { planRef } from '@/components/discover/PlanActions';
import { putStash } from '@/lib/discover';
import type { ItineraryItem, Slot } from '@/lib/types';

type Tile = { name?: string; kind?: string; tab?: string; images?: string[]; rating?: number | null; provider?: string; booking_url?: string | null };

/**
 * The Discover tile behind an itinerary row. Plans pushed straight keep their tile; older decided ones
 * borrow the suggested tile or the chosen option; anything else gets a bare tile with its name and place.
 */
export function tileFor(item: ItineraryItem, slot?: Slot): Tile & Record<string, unknown> {
  const option = slot?.options?.[0];
  if (item.listing) return item.listing as Tile & Record<string, unknown>;
  if (slot?.listing) return slot.listing as Tile & Record<string, unknown>;
  if (option) {
    return {
      provider: option.provider ?? 'Provider', external_id: option.provider_id ?? option.id, name: option.title || item.title,
      price_amount: option.estimated_cost != null ? String(option.estimated_cost) : null, price_currency: option.currency ?? null,
      price_basis: null, rating: null, booking_url: option.url ?? null, last_updated: new Date().toISOString(),
      details: option.details ?? null, kind: slot?.kind, latitude: item.latitude, longitude: item.longitude, address: item.location_label,
    };
  }
  return {
    provider: 'Plan', external_id: item.id, name: item.title, price_amount: null, price_currency: null, price_basis: null, rating: null,
    booking_url: null, last_updated: new Date().toISOString(),
    kind: item.latitude != null && item.longitude != null ? 'place' : item.kind === 'accommodation' ? 'stay' : item.kind === 'activity' ? 'activity' : 'place',
    latitude: item.latitude, longitude: item.longitude, address: item.location_label,
  };
}

/** First photo of the row's tile, if it has any. */
export function photoFor(item: ItineraryItem, slot?: Slot): string | null {
  const images = tileFor(item, slot).images;
  return Array.isArray(images) && typeof images[0] === 'string' ? images[0] : null;
}

/** All photos of the row's tile. */
export function photosFor(item: ItineraryItem, slot?: Slot): string[] {
  const images = tileFor(item, slot).images;
  return Array.isArray(images) ? images.filter((x): x is string => typeof x === 'string') : [];
}

/** Open the place page (or the flight page) for a row, carrying the plan so it shows its status and actions. */
export function openPlace(router: ReturnType<typeof useRouter>, item: ItineraryItem, slot?: Slot) {
  const pick = tileFor(item, slot);
  const stash = putStash({ listing: pick as never, listings: [pick as never], query: null });
  const flight = pick.kind === 'flight' || pick.tab === 'flight';
  router.push({ pathname: flight ? '/discover/flight' : '/discover/listing', params: { id: stash, plan: JSON.stringify(planRef(item)) } } as never);
}
