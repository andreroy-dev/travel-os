import { Pressable, Text, View } from 'react-native';

import { currentScheme } from '@/components/tokens';
import { Muted, theme } from '@/components/ui';
import { addDays } from '@/lib/dates';
import type { ItineraryItem, StayCoverage, TripStop } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const heads = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const tone = (): Record<string, { bg: string; fg: string }> => ({
  booked: { bg: theme.moss, fg: theme.onAccent },
  own_stay: { bg: currentScheme() === 'dark' ? '#8FDCC9' : '#5aa58b', fg: theme.onAccent },
  transit: { bg: currentScheme() === 'dark' ? '#9CC7EE' : '#3d6f9e', fg: theme.onAccent },
  gap: { bg: theme.coralSoft, fg: theme.danger },
  last: { bg: theme.mossSoft, fg: theme.ink },
});

function monthsBetween(start: string, end: string): { y: number; m: number }[] {
  const out: { y: number; m: number }[] = [];
  let y = Number(start.slice(0, 4));
  let m = Number(start.slice(5, 7));
  const endKey = Number(end.slice(0, 4)) * 12 + Number(end.slice(5, 7));
  while (y * 12 + m <= endKey && out.length < 24) {
    out.push({ y, m });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

function dayLabel(day: string) {
  return `${Number(day.slice(8, 10))} ${monthNames[Number(day.slice(5, 7)) - 1].slice(0, 3)}`;
}

/** Month grid for a Travel Space: each night coloured by where you sleep, dots for plans, the cities above each month. */
export function SpaceCalendar({
  start,
  end,
  items,
  coverage,
  stops: allStops = [],
  onPickDay,
}: {
  start: string;
  end: string;
  items: ItineraryItem[];
  coverage: StayCoverage | null;
  stops?: TripStop[];
  onPickDay: (day: string) => void;
}) {
  useScheme();
  const stops = allStops.filter((s): s is TripStop & { arrive_on: string; leave_on: string } => !!s.arrive_on && !!s.leave_on);
  const nightStatus = new Map((coverage?.nights ?? []).map((night) => [night.date, night.status]));
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const plans = new Map<string, number>();
  for (const item of items) {
    if (item.starts_on && item.kind !== 'stay') plans.set(item.starts_on, (plans.get(item.starts_on) ?? 0) + 1);
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={styles.legend}>
        {[
          ['booked', 'Booked'],
          ['own_stay', 'Your own stay'],
          ['transit', 'Overnight travel'],
          ['gap', 'No place yet'],
        ].map(([key, label]) => (
          <View key={key} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: tone()[key].bg }]} />
            <Muted>{label}</Muted>
          </View>
        ))}
      </View>
      {monthsBetween(
        today < start && monthsBetween(today, start).length <= 12 ? today : start,
        today > end && monthsBetween(end, today).length <= 12 ? today : end,
      ).map(({ y, m }) => {
        const first = `${y}-${String(m).padStart(2, '0')}-01`;
        const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
        const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const cells: (string | null)[] = [...Array(lead).fill(null)];
        for (let d = 0; d < length; d += 1) cells.push(addDays(first, d));
        while (cells.length % 7) cells.push(null);
        const last = addDays(first, length - 1);
        const cities = stops.filter((stop) => stop.arrive_on <= last && stop.leave_on > first);
        const startsOn = new Map(stops.map((stop) => [stop.arrive_on, stop.name]));
        return (
          <View key={first} style={styles.month}>
            <Text style={styles.monthTitle}>
              {monthNames[m - 1]} {y}
            </Text>
            {cities.length ? (
              <Text style={styles.cities}>
                {cities.map((stop) => `${stop.name} ${dayLabel(stop.arrive_on)} to ${dayLabel(stop.leave_on)}`).join(' · ')}
              </Text>
            ) : null}
            <View style={styles.week}>
              {heads.map((head, index) => (
                <Text key={`${head}-${index}`} style={styles.head}>
                  {head}
                </Text>
              ))}
            </View>
            {Array.from({ length: cells.length / 7 }, (_, row) => (
              <View key={row} style={styles.week}>
                {cells.slice(row * 7, row * 7 + 7).map((day, index) => {
                  if (!day) return <View key={`blank-${row}-${index}`} style={styles.cell} />;
                  const inTrip = day >= start && day <= end;
                  const status = day === end ? 'last' : nightStatus.get(day);
                  const colours = inTrip && status ? tone()[status] : null;
                  const count = plans.get(day) ?? 0;
                  const arrives = inTrip ? startsOn.get(day) : undefined;
                  return (
                    <Pressable
                      key={day}
                      disabled={!inTrip}
                      onPress={() => onPickDay(day)}
                      accessibilityLabel={`${day === today ? 'Today, ' : ''}${arrives ? `${dayLabel(day)}, arrive in ${arrives}` : dayLabel(day)}`}
                      style={[styles.cell, colours && { backgroundColor: colours.bg }, !inTrip && styles.outside, day === today && styles.today]}>
                      <Text style={[styles.dayNum, colours && { color: colours.fg }, day === today && !colours && styles.todayNum]}>{Number(day.slice(8, 10))}</Text>
                      {arrives ? (
                        <Text numberOfLines={1} style={[styles.arrive, colours && { color: colours.fg }]}>
                          {arrives.slice(0, 3)}
                        </Text>
                      ) : null}
                      {count > 0 ? <View style={[styles.dot, colours && { backgroundColor: colours.fg }]} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        );
      })}
      <Muted>Tap a day to open it in the itinerary. A dot means something is planned that day; a short city name marks the day you arrive there.</Muted>
    </View>
  );
}

const styles = createStyles(() => ({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  month: { backgroundColor: theme.card, borderRadius: 18, padding: 12, gap: 4 },
  monthTitle: { color: theme.ink, fontSize: 17, fontWeight: '700', marginBottom: 4 },
  week: { flexDirection: 'row', gap: 4 },
  head: { flex: 1, textAlign: 'center', color: theme.muted, fontSize: 12, fontWeight: '600' },
  cell: { flex: 1, aspectRatio: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  outside: { opacity: 0.35 },
  today: { borderWidth: 2, borderColor: theme.ink, opacity: 1 },
  todayNum: { color: theme.moss, fontWeight: '800' },
  dayNum: { color: theme.ink, fontWeight: '600' },
  cities: { color: theme.muted, fontSize: 13, marginBottom: 4 },
  arrive: { color: theme.muted, fontSize: 9, fontWeight: '700', textTransform: 'uppercase' },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: theme.moss, marginTop: 2 },
}));
