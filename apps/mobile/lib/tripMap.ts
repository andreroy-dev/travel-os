/** Pure helpers for the map screen: itinerary-only mode and how places that could not be found are described. */

export type MapMode = 'itinerary' | 'all';

/** Opened from a trip (it carries a space id) the map shows only that trip's itinerary. */
export function mapMode(space?: string | null, mode?: string | null): MapMode {
  if (mode === 'all') return 'all';
  return space || mode === 'itinerary' ? 'itinerary' : 'all';
}

export function mapPointsPath(space: string | null | undefined, mode: MapMode): string {
  if (!space) return '/map/points';
  return `/map/points?travel_space_id=${encodeURIComponent(space)}${mode === 'itinerary' ? '&mode=itinerary' : ''}`;
}

/** The route to open the itinerary map for one trip. */
export function itineraryMapHref(spaceId: string): string {
  return `/map?space=${encodeURIComponent(spaceId)}&mode=itinerary`;
}

/** "Day 2 · Activity" for a list row; just the kind when the item has no day. */
export function pinSubtitle(point: { day?: number | null; subtitle: string }): string {
  const kind = point.subtitle ? point.subtitle.charAt(0).toUpperCase() + point.subtitle.slice(1) : '';
  return point.day ? `Day ${point.day}${kind ? ` · ${kind}` : ''}` : kind;
}

/** "3 places couldn't be found" */
export function missedLabel(count: number): string {
  return `${count} ${count === 1 ? 'place' : 'places'} couldn’t be found`;
}
