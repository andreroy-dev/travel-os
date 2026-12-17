/**
 * Which part of its life a trip is in (before, during, after) and what each part needs to show.
 *
 * Pure and self-contained so node can test it. The dates and zones come from the API
 * (`trip_phase`), so everyone on a shared trip sees the same phase wherever their phone is;
 * only the clock is local.
 */
import type { Booking, ItineraryItem, TravelSpace } from './types';

export type PhaseName = 'before' | 'during' | 'after';

export type PhaseState = {
  name: PhaseName;
  startsOn: string | null;
  endsOn: string | null;
  /** Today's date where the trip is. */
  today: string;
  /** Day number, only during the trip. */
  day: number | null;
  days: number | null;
  /** Whole days until the trip view starts, only before it. */
  daysUntil: number | null;
};

type DatedSpace = Pick<TravelSpace, 'start_date' | 'end_date' | 'trip_phase'>;

const DAY_MS = 86_400_000;
const JOURNEYS = new Set(['flight', 'train', 'bus', 'ferry', 'cruise']);

function parts(now: Date, zone: string) {
  const read = (timeZone: string) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
  let list: Intl.DateTimeFormatPart[];
  try {
    list = read(zone);
  } catch {
    list = read('UTC');
  }
  const get = (type: string) => list.find((p) => p.type === type)?.value ?? '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

export const dateIn = (now: Date, zone: string) => parts(now, zone).date;
export const timeIn = (now: Date, zone: string) => parts(now, zone).time;

/** API instants without an offset are UTC. */
export function instantOf(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export const daysFrom = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

export function phaseAt(space: DatedSpace, now: Date, deviceZone: string): PhaseState {
  const known = space.trip_phase ?? null;
  const startsOn = known?.starts_on ?? space.start_date;
  const endsOn = known?.ends_on ?? space.end_date;
  const startZone = known?.start_timezone ?? deviceZone;
  const endZone = known?.end_timezone ?? startZone;
  const startToday = dateIn(now, startZone);
  const days = startsOn && endsOn ? daysFrom(startsOn, endsOn) + 1 : null;
  const base = { startsOn, endsOn, days };
  if (!startsOn) return { ...base, name: 'before', today: startToday, day: null, daysUntil: null };
  if (startToday < startsOn) return { ...base, name: 'before', today: startToday, day: null, daysUntil: daysFrom(startToday, startsOn) };
  const endToday = dateIn(now, endZone);
  if (endsOn && endToday > endsOn) return { ...base, name: 'after', today: endToday, day: null, daysUntil: null };
  // The API knows which city today is in; keep its date while it is still close to the clock.
  const today = known?.name === 'during' && Math.abs(daysFrom(known.today, startToday)) <= 1 && known.today === dateIn(now, endZone) ? known.today : startToday;
  const day = Math.max(1, Math.min(days ?? Infinity, daysFrom(startsOn, today) + 1));
  return { ...base, name: 'during', today, day, daysUntil: null };
}

/** The first flight, train, bus or ferry that leaves on or after the day before the trip. */
export function firstDeparture(bookings: Booking[], startsOn: string | null): Booking | null {
  if (!startsOn) return null;
  const list = bookings
    .filter((b) => JOURNEYS.has(b.category) && b.status !== 'cancelled' && b.starts_at)
    .filter((b) => {
      const at = instantOf(b.starts_at);
      return at && Math.abs(daysFrom(startsOn, dateIn(at, b.timezone ?? 'UTC'))) <= 1;
    })
    .sort((a, b) => (instantOf(a.starts_at)?.getTime() ?? 0) - (instantOf(b.starts_at)?.getTime() ?? 0));
  return list[0] ?? null;
}

/** "Ready to go" replaces planning in the last 48 hours. */
export function inLastHours(state: PhaseState, departure: Booking | null, now: Date) {
  if (state.name !== 'before' || state.daysUntil == null) return false;
  const leaves = instantOf(departure?.starts_at)?.getTime();
  if (leaves != null) return leaves - now.getTime() <= 2 * DAY_MS;
  return state.daysUntil <= 2;
}

/** "In 13 days", or "Leaves tomorrow, 19:35" once the departure is near. */
export function countdownLabel(state: PhaseState, departure: Booking | null, now: Date): string | null {
  if (state.daysUntil == null) return null;
  const at = instantOf(departure?.starts_at);
  if (at && departure && inLastHours(state, departure, now)) {
    const zone = departure.timezone ?? 'UTC';
    const gap = daysFrom(dateIn(now, zone), dateIn(at, zone));
    const time = timeIn(at, zone);
    if (gap <= 0) return `Leaves today, ${time}`;
    if (gap === 1) return `Leaves tomorrow, ${time}`;
    return `Leaves in ${gap} days, ${time}`;
  }
  return state.daysUntil === 1 ? 'Starts tomorrow' : `In ${state.daysUntil} days`;
}

/* ---------- During: today ---------- */

export type Stop = {
  item: ItineraryItem;
  /** Local start, '' when the plan has no time. */
  time: string;
  endTime: string | null;
  state: 'done' | 'now' | 'later';
};

export type TodayPlan = {
  stops: Stop[];
  current: Stop | null;
  next: Stop | null;
  /** 1-based place of the current (or next) stop among today's stops. */
  index: number;
  line: string | null;
};

/**
 * A time typed by hand is kept as the clock on the wall, labelled UTC. Only bookings carry a real zone.
 * So "UTC" and no zone both mean "local time wherever the trip is".
 */
const isWallClock = (zone: string | null | undefined) => !zone || zone === 'UTC';

/** The zone to read `day`'s clock in: the city the trip is in today, else a booking on that day, else the first city. */
export function zoneOn(space: Pick<TravelSpace, 'trip_phase'> | null | undefined, items: ItineraryItem[], day: string, deviceZone: string): string {
  const known = space?.trip_phase;
  if (known?.today_timezone && known.today === day) return known.today_timezone;
  return items.find((i) => i.starts_on === day && !isWallClock(i.timezone))?.timezone ?? known?.start_timezone ?? deviceZone;
}

/** The instant a wall-clock time (stored as if UTC) really happens in `zone`. */
function realInstant(wall: Date, zone: string): Date {
  const offset = (at: Date) => Date.parse(`${dateIn(at, zone)}T${timeIn(at, zone)}:00Z`) - Math.floor(at.getTime() / 60_000) * 60_000;
  const guess = new Date(wall.getTime() - offset(wall));
  // Read the offset again at the guess, in case the clocks change between the two.
  return new Date(wall.getTime() - offset(guess));
}

/** With no end time, a plan is taken to last two hours, or until the next one starts. */
const ASSUMED_MS = 2 * 3_600_000;

export function todayPlan(items: ItineraryItem[], bookings: Map<string, Booking>, today: string, now: Date, tripZone: string): TodayPlan {
  const timed = items
    .filter((i) => i.kind !== 'stay' && i.starts_on === today)
    .map((item) => {
      const floating = isWallClock(item.timezone);
      const zone = item.timezone ?? 'UTC';
      const stored = instantOf(item.starts_at);
      const clock = stored ? timeIn(stored, zone) : '';
      const at = stored && floating ? realInstant(stored, tripZone) : stored;
      const booking = item.booking_id ? bookings.get(item.booking_id) : undefined;
      const endZone = booking?.end_timezone ?? booking?.timezone ?? zone;
      const storedEnd = instantOf(booking?.ends_at);
      const bookedEnd = storedEnd && isWallClock(endZone) ? realInstant(storedEnd, tripZone) : storedEnd;
      const time = clock === '00:00' ? '' : clock;
      const end = at && time && bookedEnd && bookedEnd > at ? bookedEnd : null;
      return { item, at: time ? at : null, time, end, endTime: end && storedEnd ? timeIn(storedEnd, endZone) : null };
    })
    .sort((a, b) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity) || a.item.title.localeCompare(b.item.title));
  const stops: Stop[] = timed.map((row, index) => {
    let state: Stop['state'] = 'later';
    if (row.at) {
      const following = timed[index + 1]?.at?.getTime() ?? Infinity;
      const ends = row.end?.getTime() ?? Math.min(following, row.at.getTime() + ASSUMED_MS);
      if (now.getTime() >= ends) state = 'done';
      else if (now >= row.at) state = 'now';
    }
    return { item: row.item, time: row.time, endTime: row.endTime, state };
  });
  // Two can overlap; the one that started last is where the traveller is.
  const current = [...stops].reverse().find((s) => s.state === 'now') ?? null;
  const after = current ? stops.indexOf(current) : -1;
  const next = stops.find((s, i) => i > after && s.state === 'later') ?? null;
  const focus = current ?? next;
  return { stops, current, next, index: focus ? stops.indexOf(focus) + 1 : stops.length, line: nextLine(current, next) };
}

function nextLine(current: Stop | null, next: Stop | null): string | null {
  if (!current) return null;
  if (!next) return current.endTime ? `Free from ${current.endTime}` : null;
  if (!next.time) return next.item.title;
  if (current.endTime && current.endTime < next.time) return `Free ${current.endTime} – ${next.time}, then ${next.item.title}`;
  return `${next.time} · ${next.item.title}`;
}

/* ---------- Before: ready to go ---------- */

export type ReadyRow = { key: 'wallet' | 'night' | 'packing' | 'checkin' | 'transfer'; title: string; detail: string; done: boolean };

export function readyToGo(input: {
  documents: number | null;
  packing: { total: number; packed: number } | null;
  /** The first night's stay; null when nothing is booked. */
  firstStay: string | null;
  departure: Booking | null;
  /** Title of a plan that gets the traveller from arrival to the first stay, if there is one. */
  transfer: string | null;
  now: Date;
}): ReadyRow[] {
  const { documents, packing, firstStay, departure, transfer, now } = input;
  const rows: ReadyRow[] = [];
  if (documents != null)
    rows.push({
      key: 'wallet',
      title: 'Travel documents in Wallet',
      detail: documents ? `${documents} ${documents === 1 ? 'document' : 'documents'} saved` : 'Add your passport and insurance',
      done: documents > 0,
    });
  rows.push({ key: 'night', title: firstStay ? 'First night booked' : 'First night not booked', detail: firstStay ?? 'Add or find a stay', done: Boolean(firstStay) });
  if (packing)
    rows.push(
      packing.total
        ? {
            key: 'packing',
            title: `Packing · ${packing.packed} of ${packing.total} ticked`,
            detail: packing.packed >= packing.total ? 'All packed' : `${packing.total - packing.packed} left`,
            done: packing.packed >= packing.total,
          }
        : { key: 'packing', title: 'Packing list not started', detail: 'Make a list for this trip', done: false },
    );
  const leaves = instantOf(departure?.starts_at);
  if (departure?.category === 'flight' && leaves) {
    const zone = departure.timezone ?? 'UTC';
    const opens = new Date(leaves.getTime() - DAY_MS);
    const segment = departure.details?.segments?.[0];
    const route = [segment?.flight_number, segment?.origin_code && segment?.destination_code ? `${segment.origin_code} → ${segment.destination_code}` : null].filter(Boolean).join(' · ');
    const gap = daysFrom(dateIn(now, zone), dateIn(opens, zone));
    const day = gap <= 0 ? 'today' : gap === 1 ? 'tomorrow' : `in ${gap} days`;
    rows.push({
      key: 'checkin',
      title: now >= opens ? 'Online check-in is usually open' : `Check-in usually opens ${timeIn(opens, zone)} ${day}`,
      detail: route || departure.provider,
      done: false,
    });
  }
  if (departure) {
    const to = departure.details?.segments?.at(-1)?.destination_code;
    rows.push({
      key: 'transfer',
      title: transfer ? 'Arrival to first stay sorted' : 'Arrival to first stay not sorted',
      detail: transfer ?? [to, firstStay].filter(Boolean).join(' → '),
      done: Boolean(transfer),
    });
  }
  return rows;
}

/* ---------- After ---------- */

export type CityCount = { city: string; count: number };

/** Photos per city, matched by the day they were taken. Cities stay in the order they were visited. */
export function photosByCity(photos: { taken_on: string | null }[], cityOn: (date: string) => string | null | undefined): CityCount[] {
  const counts = new Map<string, number>();
  const dated = photos.filter((p): p is { taken_on: string } => Boolean(p.taken_on)).sort((a, b) => a.taken_on.localeCompare(b.taken_on));
  for (const photo of dated) {
    const city = cityOn(photo.taken_on);
    if (city) counts.set(city, (counts.get(city) ?? 0) + 1);
  }
  return [...counts].map(([city, count]) => ({ city, count }));
}

/** What is still owed across currencies, biggest first. Positive: they owe you. */
export function openBalance(balances: { currency: string; people: { name: string; amount: string | number }[] }[]) {
  const open = balances
    .flatMap((b) => b.people.map((p) => ({ name: p.name, amount: Number(p.amount), currency: b.currency })))
    .filter((p) => Number.isFinite(p.amount) && Math.abs(p.amount) >= 0.005)
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  return open.length ? { ...open[0], others: open.length - 1 } : null;
}
