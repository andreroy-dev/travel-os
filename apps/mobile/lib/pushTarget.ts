const DECISION_KINDS = new Set(['price_changed', 'option_unavailable', 'deadline']);

/** Where a tapped push should open: decision and price pushes go to the trip's Decisions. */
export function pushTarget(data: Record<string, unknown> | null | undefined): string {
  const kind = typeof data?.kind === 'string' ? data.kind : '';
  const space = typeof data?.travel_space_id === 'string' ? data.travel_space_id : '';
  if (space && (DECISION_KINDS.has(kind) || kind.startsWith('slot_'))) return `/decisions/${space}`;
  return '/notifications';
}
