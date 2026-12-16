/**
 * Itinerary row status (Vyago redesign v1, spec section 3). One function decides what a row shows, so the
 * label, the rail dot and the filters can never disagree. Status is never shown by colour alone: every
 * status has its own word and icon (see `STATUS_LABEL`).
 *
 * Kept free of React and of '@/' imports so it runs under `node --test` (see lib/rowStatus.test.mjs).
 */

export type RowStatus = 'booked' | 'confirmed' | 'planned' | 'done' | 'toDecide';

/** The fields of an itinerary item this needs. */
export type StatusItem = {
  status: string;
  booking_id: string | null;
  stay_id?: string | null;
  journey_id?: string | null;
  slot_id?: string | null;
  starts_on: string | null;
  ends_on: string | null;
  starts_at: string | null;
};

/** Words and SF Symbol per status. */
export const STATUS_LABEL: Record<RowStatus, { label: string; icon: string }> = {
  booked: { label: 'Booked', icon: 'checkmark' },
  confirmed: { label: 'Confirmed', icon: 'checkmark' },
  planned: { label: 'Planned', icon: 'clock' },
  done: { label: 'Done', icon: 'checkmark' },
  toDecide: { label: 'Vote', icon: 'person.2' },
};

function day(value: string | null | undefined): string | null {
  return value ? value.slice(0, 10) : null;
}

/** Today's date (YYYY-MM-DD) on this device. */
export function todayOf(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * True when the item is over. A date-only end counts as over the day after; a timed end counts once
 * that instant has passed. An item with only a start is over the day after it starts.
 */
export function endsBefore(item: StatusItem, now: Date): boolean {
  const today = todayOf(now);
  const end = item.ends_on ?? item.starts_on ?? day(item.starts_at);
  if (!end) return false;
  if (end.length > 10) {
    const at = Date.parse(end);
    return !Number.isNaN(at) && at < now.getTime();
  }
  return end < today;
}

/**
 * The spec's rowStatus. `openSlots` holds the ids of decisions that are still open (a vote in progress);
 * a row put on its day by an open decision reads "To decide".
 */
export function rowStatus(item: StatusItem, now: Date, openSlots?: ReadonlySet<string>): RowStatus {
  if (item.slot_id && openSlots?.has(item.slot_id)) return 'toDecide';
  if (item.status === 'completed' || endsBefore(item, now)) return 'done';
  if (item.booking_id || item.stay_id || item.journey_id) return 'booked';
  if (item.status === 'confirmed') return 'confirmed';
  return 'planned';
}

/** A day reads "Day confirmed" when it has rows and every row is confirmed, booked or done. */
export function dayConfirmed(statuses: RowStatus[]): boolean {
  return statuses.length > 0 && statuses.every((status) => status === 'booked' || status === 'confirmed' || status === 'done');
}

export type RowFilter = 'all' | 'booked' | 'toDecide' | 'open';

/** The summary strip's filters: Booked counts confirmed too; Open is what still needs a yes. */
export function matchesFilter(status: RowStatus, filter: RowFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'booked') return status === 'booked' || status === 'confirmed';
  if (filter === 'toDecide') return status === 'toDecide';
  return status === 'planned';
}

export function countByFilter(statuses: RowStatus[]): Record<RowFilter, number> {
  return {
    all: statuses.length,
    booked: statuses.filter((s) => matchesFilter(s, 'booked')).length,
    toDecide: statuses.filter((s) => matchesFilter(s, 'toDecide')).length,
    open: statuses.filter((s) => matchesFilter(s, 'open')).length,
  };
}
