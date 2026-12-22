const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Bookings store UTC instants plus the IANA zone of the place. Timestamps are
 * shown in that zone; with no zone they are shown in UTC, which for older
 * imports reproduces the time printed in the email. Plain dates (YYYY-MM-DD)
 * are calendar days and never shift.
 */
function instant(value: string): number {
  // A timestamp with no offset is UTC (sqlite returns them that way).
  const hasOffset = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  return Date.parse(hasOffset ? value : `${value}Z`);
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string): Intl.DateTimeFormat {
  let found = formatters.get(zone);
  if (!found) {
    found = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(zone, found);
  }
  return found;
}

/** Wall-clock date and time of a timestamp in `zone` (UTC when unknown or invalid). */
export function localParts(value: string, zone?: string | null): { date: string; time: string } {
  if (value.length <= 10) return { date: value, time: '' };
  const ms = instant(value);
  if (Number.isNaN(ms)) return { date: value.slice(0, 10), time: value.slice(11, 16) };
  for (const tz of zone ? [zone, 'UTC'] : ['UTC']) {
    try {
      const got: Record<string, string> = {};
      for (const part of formatter(tz).formatToParts(new Date(ms))) got[part.type] = part.value;
      return { date: `${got.year}-${got.month}-${got.day}`, time: `${got.hour}:${got.minute}` };
    } catch {
      // unknown zone on this device: fall through to UTC
    }
  }
  return { date: value.slice(0, 10), time: value.slice(11, 16) };
}

/** The local calendar day (YYYY-MM-DD) of a date or timestamp. */
export function localDay(value: string, zone?: string | null): string {
  return localParts(value, zone).date;
}

function parts(value: string, zone?: string | null) {
  const [y, m, d] = localDay(value, zone).split('-').map(Number);
  return { y, m, d };
}

/** Calendar-day arithmetic in UTC so device time zones never shift a date. */
export function addDays(value: string, by: number): string {
  const { y, m, d } = parts(value);
  const next = new Date(Date.UTC(y, m - 1, d + by));
  return next.toISOString().slice(0, 10);
}

export function nightsBetween(start: string, end: string): number {
  if (!start || !end) return 0;
  const a = parts(start);
  const b = parts(end);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

export function prettyDay(value: string | null | undefined, zone?: string | null): string {
  if (!value) return '';
  const { y, m, d } = parts(value, zone);
  if (!y || !m || !d) return value;
  return `${d} ${months[m - 1]}`;
}

export function prettyDate(value: string | null | undefined, zone?: string | null): string {
  if (!value) return '';
  const { y, m, d } = parts(value, zone);
  if (!y || !m || !d) return value.slice(0, 10);
  return `${d} ${months[m - 1]} ${y}`;
}

export function weekday(value: string, zone?: string | null): string {
  const { y, m, d } = parts(value, zone);
  return weekdays[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** "HH:MM" local to `zone`, or '' for a date-only / midnight value. */
export function clock(value: string | null | undefined, zone?: string | null): string {
  if (!value || value.length < 16) return '';
  const time = localParts(value, zone).time;
  return time === '00:00' ? '' : time;
}

/** "+1" when the end falls on a later local day than the start (an overnight flight). */
export function dayShift(
  start: string | null | undefined,
  startZone: string | null | undefined,
  end: string | null | undefined,
  endZone: string | null | undefined,
): string {
  if (!start || !end) return '';
  const days = nightsBetween(localDay(start, startZone), localDay(end, endZone ?? startZone));
  return days > 0 ? `+${days}` : days < 0 ? `${days}` : '';
}

export function deviceZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * "09:15 your time, Tue 3 Mar" when the place is in a different zone from the
 * phone, so a traveller at home can see when something happens for them.
 */
export function yourTime(value: string | null | undefined, zone: string | null | undefined): string {
  if (!value || value.length < 16 || !zone) return '';
  const mine = deviceZone();
  if (mine === zone) return '';
  const there = localParts(value, zone);
  const here = localParts(value, mine);
  if (there.date === here.date && there.time === here.time) return '';
  return `${here.time} your time, ${weekday(here.date)} ${prettyDay(here.date)}`;
}

/** Short zone name for a place, such as "GMT+5:30" or "CET". */
export function zoneName(value: string | null | undefined, zone: string | null | undefined): string {
  if (!value || !zone) return '';
  try {
    const got = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'short' })
      .formatToParts(new Date(instant(value)))
      .find((part) => part.type === 'timeZoneName');
    return got?.value ?? '';
  } catch {
    return '';
  }
}

export function minutesBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 60_000);
}

export function duration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

/** Today's date (YYYY-MM-DD) where the phone is. */
export function localToday(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
