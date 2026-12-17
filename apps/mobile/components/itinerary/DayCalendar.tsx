/** The itinerary's Day and Week views (board 12.6): a day on an hour grid, and seven days at a glance. */
import { Text, View, type LayoutChangeEvent } from 'react-native';

import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { theme } from '@/components/ui';
import { prettyDay, weekday } from '@/lib/dates';
import { dayLayout, openingLabel } from '@/lib/dayCalendar';
import type { RowStatus } from '@/lib/rowStatus';
import type { Stop } from '@/lib/tripPhase';
import type { ItineraryItem } from '@/lib/types';

const HOUR = 44;
const GUTTER = 48;

/** Booked and confirmed plans are solid, ideas are dashed, finished ones fade. */
function look(status: RowStatus) {
  if (status === 'done') return { box: { backgroundColor: theme.surface2, borderLeftColor: theme.line2, opacity: 0.6 }, ink: theme.muted };
  if (status === 'booked' || status === 'confirmed') return { box: { backgroundColor: theme.mossFill, borderLeftColor: theme.mint }, ink: theme.ink };
  return { box: { backgroundColor: theme.card, borderWidth: 1.5, borderLeftWidth: 1.5, borderStyle: 'dashed' as const, borderColor: theme.clay }, ink: theme.ink };
}

export function DayCalendar({
  day: date,
  stops,
  statusOf,
  detailOf,
  nowTime,
  past,
  onPress,
  onLongPress,
  onOpening,
  onFocusY,
}: {
  /** YYYY-MM-DD of the day shown. */
  day: string;
  stops: Stop[];
  statusOf: Map<string, RowStatus>;
  detailOf: (item: ItineraryItem) => string;
  /** Local "HH:MM" when this is today, else null. */
  nowTime: string | null;
  past: boolean;
  onPress: (item: ItineraryItem) => void;
  onLongPress: (item: ItineraryItem) => void;
  onOpening: () => void;
  /** Where to scroll on opening: just above now, or the first plan. */
  onFocusY?: (day: string, y: number) => void;
}) {
  useScheme();
  const nowMinutes = nowTime ? Number(nowTime.slice(0, 2)) * 60 + Number(nowTime.slice(3, 5)) : null;
  const day = dayLayout(stops, { nowMinutes, past });
  const at = (minutes: number) => ((minutes - day.from) / 60) * HOUR;
  const hours = Array.from({ length: (day.to - day.from) / 60 + 1 }, (_, i) => day.from + i * 60);
  const showNow = nowMinutes != null && nowMinutes >= day.from && nowMinutes <= day.to;
  const focus = showNow ? at(nowMinutes) : day.blocks[0] ? at(day.blocks[0].start) : 0;

  return (
    <View style={{ gap: 12 }}>
      {day.untimed.length ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.eyebrow}>ANY TIME</Text>
          {day.untimed.map(({ item }) => {
            const { box, ink } = look(statusOf.get(item.id) ?? 'planned');
            return (
              <PressableScale key={item.id} onPress={() => onPress(item)} onLongPress={() => onLongPress(item)} accessibilityRole="button" accessibilityLabel={`${item.title}, any time`} style={[styles.block, box, styles.untimed]}>
                <Text style={[styles.title, { color: ink }]} numberOfLines={1}>
                  {item.title}
                </Text>
              </PressableScale>
            );
          })}
        </View>
      ) : null}
      <View
        onLayout={(e: LayoutChangeEvent) => onFocusY?.(date, Math.max(0, e.nativeEvent.layout.y + focus - HOUR * 1.5))}
        style={{ height: at(day.to) + 16 }}>
        {hours.map((minutes) => (
          <View key={minutes} style={[styles.hour, { top: at(minutes) }]}>
            <Text style={styles.hourText}>{`${String((minutes / 60) % 24).padStart(2, '0')}:00`}</Text>
            <View style={styles.rule} />
          </View>
        ))}
        <View style={styles.lanes} pointerEvents="box-none">
          {day.openings.map((opening) => (
            <PressableScale
              key={opening.start}
              onPress={onOpening}
              accessibilityRole="button"
              accessibilityLabel={`${openingLabel(opening)}. Add something or ask Vyago`}
              style={[styles.opening, { top: at(opening.start) + 3, height: at(opening.end) - at(opening.start) - 6 }]}>
              <Text style={styles.openTitle}>{openingLabel(opening)}</Text>
              <Text style={styles.openText}>Tap to add or ask Vyago</Text>
            </PressableScale>
          ))}
          {day.blocks.map(({ stop, start, end, lane, lanes }) => {
            const { box, ink } = look(statusOf.get(stop.item.id) ?? 'planned');
            const height = at(end) - at(start) - 3;
            const detail = detailOf(stop.item);
            const time = stop.endTime ? `${stop.time} – ${stop.endTime}` : stop.time;
            return (
              <PressableScale
                key={stop.item.id}
                onPress={() => onPress(stop.item)}
                onLongPress={() => onLongPress(stop.item)}
                accessibilityRole="button"
                accessibilityLabel={[time, stop.item.title, detail].filter(Boolean).join(', ')}
                style={[styles.block, box, styles.timed, { top: at(start) + 1, height, left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%` }]}>
                <Text style={[styles.title, { color: ink }]} numberOfLines={height > 60 && lanes > 1 ? 2 : 1}>
                  {stop.item.title}
                </Text>
                {height >= 38 ? (
                  <Text style={styles.detail} numberOfLines={height > 60 ? 2 : 1}>
                    {[time, detail].filter(Boolean).join(' · ')}
                  </Text>
                ) : null}
              </PressableScale>
            );
          })}
        </View>
        {showNow ? (
          <View pointerEvents="none" style={[styles.now, { top: at(nowMinutes) - 8 }]} accessibilityLabel={`Now, ${nowTime}`}>
            <Text style={styles.nowText}>{nowTime}</Text>
            <View style={styles.nowDot} />
            <View style={styles.nowRule} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function WeekList({
  days,
  today,
  stopsOn,
  cityOn,
  statusOf,
  onPick,
}: {
  days: string[];
  today: string;
  stopsOn: (day: string) => Stop[];
  cityOn: (day: string) => string | null;
  statusOf: Map<string, RowStatus>;
  onPick: (day: string) => void;
}) {
  useScheme();
  return (
    <View style={{ gap: 8 }}>
      {days.map((day) => {
        const stops = stopsOn(day);
        const more = stops.length - 3;
        return (
          <PressableScale
            key={day}
            onPress={() => onPick(day)}
            accessibilityRole="button"
            accessibilityLabel={`${weekday(day)} ${prettyDay(day)}, ${stops.length} ${stops.length === 1 ? 'plan' : 'plans'}. Opens the day`}
            style={[styles.week, day === today && { borderColor: theme.mint }, day < today && { opacity: 0.6 }]}>
            <View style={{ width: 44 }}>
              <Text style={styles.weekName}>{weekday(day).slice(0, 3)}</Text>
              <Text style={[styles.weekDay, day === today && { color: theme.mint }]}>{Number(day.slice(8))}</Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              {cityOn(day) ? <Text style={styles.weekName}>{cityOn(day)}</Text> : null}
              {stops.slice(0, 3).map((stop) => {
                const status = statusOf.get(stop.item.id) ?? 'planned';
                return (
                  <View key={stop.item.id} style={styles.weekRow}>
                    <View style={[styles.dot, { backgroundColor: status === 'booked' || status === 'confirmed' ? theme.mint : status === 'done' ? theme.line2 : theme.clay }]} />
                    <Text style={styles.weekTime}>{stop.time || 'Any'}</Text>
                    <Text style={styles.weekText} numberOfLines={1}>
                      {stop.item.title}
                    </Text>
                  </View>
                );
              })}
              {more > 0 ? <Text style={styles.weekName}>{`${more} more`}</Text> : null}
              {!stops.length ? <Text style={styles.detail}>Open</Text> : null}
            </View>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = createStyles(() => ({
  eyebrow: { ...text.eyebrow, color: theme.muted },
  hour: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', height: 16, marginTop: -8 },
  hourText: { ...text.label, width: GUTTER, color: theme.muted, fontVariant: ['tabular-nums'] },
  rule: { flex: 1, height: 1, backgroundColor: theme.line },
  lanes: { position: 'absolute', left: GUTTER, right: 0, top: 0, bottom: 0 },
  block: { borderRadius: radius.input, borderLeftWidth: 3, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  timed: { position: 'absolute' },
  untimed: { minHeight: 44, justifyContent: 'center' },
  title: { ...text.row, fontSize: 14 },
  detail: { ...text.detail, fontSize: 12, color: theme.muted },
  opening: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radius.input, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.line2 },
  openTitle: { ...text.row, fontSize: 14, color: theme.ink },
  openText: { ...text.detail, color: theme.muted },
  now: { position: 'absolute', left: 0, right: 0, height: 16, flexDirection: 'row', alignItems: 'center' },
  nowText: { ...text.label, width: GUTTER - 4, color: theme.clayDeep, backgroundColor: theme.paper, fontVariant: ['tabular-nums'] },
  nowDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.clay },
  nowRule: { flex: 1, height: 2, backgroundColor: theme.clay },
  week: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: radius.card, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card },
  weekName: { ...text.label, color: theme.muted },
  weekDay: { ...text.title, color: theme.ink },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  weekTime: { ...text.label, width: 38, color: theme.muted, fontVariant: ['tabular-nums'] },
  weekText: { ...text.detail, flex: 1, color: theme.ink },
  dot: { width: 6, height: 6, borderRadius: 3 },
}));
