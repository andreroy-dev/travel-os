import { localDay } from '@/lib/dates';
import { groupCategories } from '@/lib/bookingFields';
import type { Booking } from '@/lib/types';

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The booking that matters right now in a category: the one in progress today,
 * else the next one coming up, else the most recent one. Cancelled bookings are ignored.
 * Every screen uses this, so "your stay" means the same hotel everywhere.
 * `category` may be a group: "travel" covers flights, buses, trains and the rest.
 */
export function currentBooking(bookings: Booking[], category: string, today = localToday()): Booking | null {
  const wanted = groupCategories(category);
  const rows = bookings
    .filter((b) => wanted.includes(b.category) && b.status !== 'cancelled' && b.starts_at)
    .sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''));
  if (rows.length === 0) return null;
  const start = (b: Booking) => localDay(b.starts_at!, b.timezone);
  const end = (b: Booking) => (b.ends_at ? localDay(b.ends_at, b.end_timezone ?? b.timezone) : start(b));
  const now = rows.find((b) => start(b) <= today && end(b) > today);
  if (now) return now;
  const next = rows.find((b) => start(b) >= today);
  return next ?? rows[rows.length - 1];
}

export const categoryNames: Record<string, { one: string; many: string }> = {
  flight: { one: 'Flight', many: 'Flights' },
  accommodation: { one: 'Stay', many: 'Stays' },
  train: { one: 'Train', many: 'Trains' },
  bus: { one: 'Bus', many: 'Buses' },
  ferry: { one: 'Ferry', many: 'Ferries' },
  travel: { one: 'Travel', many: 'Travel' },
  activity: { one: 'Activity', many: 'Activities' },
  car_rental: { one: 'Car rental', many: 'Car rentals' },
  transfer: { one: 'Transfer', many: 'Transfers' },
  restaurant: { one: 'Restaurant', many: 'Restaurants' },
  cruise: { one: 'Cruise', many: 'Cruises' },
  insurance: { one: 'Insurance', many: 'Insurance' },
  other: { one: 'Booking', many: 'Other bookings' },
};
