import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Sheet } from '@/components/Sheet';
import { Button, theme } from '@/components/ui';
import { createStyles, useScheme } from '@/components/theme';
import { light } from '@/lib/haptics';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sameDay(a: Date | null, b: Date | null) {
  return !!a && !!b && a.getTime() === b.getTime();
}

function short(date: Date) {
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

function pretty(date: Date) {
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Days of the month grid, Monday first, padded with nulls before the 1st. */
function monthCells(month: Date): (Date | null)[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= count; day++) cells.push(new Date(month.getFullYear(), month.getMonth(), day));
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** The calendar always opens on this month (or the earliest allowed month, when that is later), so today is in view. */
function openingMonth(minimumDate?: Date | null) {
  const now = new Date();
  const base = minimumDate && startOfDay(minimumDate) > startOfDay(now) ? minimumDate : now;
  return new Date(base.getFullYear(), base.getMonth(), 1);
}

export function nightsBetween(start: Date | null, end: Date | null) {
  if (!start || !end) return 0;
  return Math.round((startOfDay(end).getTime() - startOfDay(start).getTime()) / 86400000);
}

/**
 * Start and end dates in one calendar. The first tap sets the start, the second tap
 * (on or after it) sets the end; a tap before the start begins again from there.
 * Used everywhere the app asks for a start and an end. `minNights` 1 keeps the end after the start (stays).
 */
export function DateRangeField({
  label,
  start,
  end,
  onChange,
  placeholder,
  minimumDate,
  maximumDate,
  clearable = true,
  minNights = 0,
  firstPrompt = 'Tap the first day',
}: {
  label: string;
  start: Date | null;
  end: Date | null;
  onChange: (start: Date | null, end: Date | null) => void;
  placeholder: string;
  minimumDate?: Date | null;
  maximumDate?: Date | null;
  clearable?: boolean;
  minNights?: number;
  firstPrompt?: string;
}) {
  useScheme();
  const [open, setOpen] = useState(false);
  const [draftStart, setDraftStart] = useState<Date | null>(start);
  const [draftEnd, setDraftEnd] = useState<Date | null>(end);
  const [month, setMonth] = useState(() => openingMonth(minimumDate));
  const min = minimumDate ? startOfDay(minimumDate) : null;
  const max = maximumDate ? startOfDay(maximumDate) : null;
  const cells = useMemo(() => monthCells(month), [month]);
  const today = startOfDay(new Date());
  const onTodayMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();

  function show() {
    setDraftStart(start);
    setDraftEnd(end);
    setMonth(openingMonth(minimumDate));
    setOpen(true);
  }

  function tap(day: Date) {
    light();
    if (!draftStart || draftEnd || day < draftStart) {
      setDraftStart(day);
      setDraftEnd(null);
      return;
    }
    if (nightsBetween(draftStart, day) < minNights) return;
    setDraftEnd(day);
  }

  function shift(by: number) {
    setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  }

  const nights = nightsBetween(draftStart, draftEnd);
  const summary = !draftStart
    ? firstPrompt
    : !draftEnd
      ? `${short(draftStart)} → tap the last day`
      : `${short(draftStart)} → ${short(draftEnd)} · ${nights} night${nights === 1 ? '' : 's'}`;

  const valueText = start
    ? end
      ? `${pretty(start)} to ${pretty(end)}`
      : `${pretty(start)}, end not set`
    : null;

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        <Pressable style={[styles.picker, { flex: 1 }]} onPress={show} accessibilityRole="button">
          <Text style={valueText ? styles.value : styles.placeholder}>{valueText ?? placeholder}</Text>
        </Pressable>
        {clearable && start ? (
          <Pressable onPress={() => onChange(null, null)} hitSlop={10} accessibilityLabel={`Clear ${label}`}>
            <Text style={styles.clear}>Clear</Text>
          </Pressable>
        ) : null}
      </View>
      <Sheet
        visible={open}
        title={label}
        onClose={() => setOpen(false)}
        footer={
          <Button
            label="Done"
            disabled={!draftStart || (minNights > 0 && !draftEnd)}
            onPress={() => {
              onChange(draftStart, draftEnd ?? null);
              setOpen(false);
            }}
          />
        }
      >
        <Text style={styles.summary}>{summary}</Text>
        <View style={styles.monthBar}>
          <Pressable onPress={() => shift(-1)} hitSlop={12} accessibilityLabel="Previous month">
            <Text style={styles.arrow}>‹</Text>
          </Pressable>
          <View style={styles.monthMid}>
            <Text style={styles.month}>
              {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </Text>
            {!onTodayMonth ? (
              <Pressable
                onPress={() => setMonth(new Date(today.getFullYear(), today.getMonth(), 1))}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Back to this month">
                <Text style={styles.todayLink}>Today</Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable onPress={() => shift(1)} hitSlop={12} accessibilityLabel="Next month">
            <Text style={styles.arrow}>›</Text>
          </Pressable>
        </View>
        <View style={styles.grid}>
          {WEEKDAYS.map((d, i) => (
            <View key={`h${i}`} style={styles.cell}>
              <Text style={styles.weekday}>{d}</Text>
            </View>
          ))}
          {cells.map((day, i) => {
            if (!day) return <View key={`e${i}`} style={styles.cell} />;
            const disabled = (!!min && day < min) || (!!max && day > max);
            const isStart = sameDay(day, draftStart);
            const isEnd = sameDay(day, draftEnd);
            const inside = !!draftStart && !!draftEnd && day > draftStart && day < draftEnd;
            const isToday = sameDay(day, today);
            return (
              <Pressable
                key={day.getTime()}
                style={[styles.cell, inside && styles.inside]}
                disabled={disabled}
                onPress={() => tap(day)}
                accessibilityLabel={isToday ? `Today, ${pretty(day)}` : pretty(day)}
                accessibilityState={{ selected: isStart || isEnd, disabled }}
              >
                <View style={[styles.dayDot, isToday && styles.todayRing, (isStart || isEnd) && styles.picked]}>
                  <Text
                    style={[
                      styles.day,
                      disabled && styles.disabled,
                      isToday && styles.todayText,
                      (isStart || isEnd) && styles.pickedText,
                    ]}
                  >
                    {day.getDate()}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </View>
  );
}

const styles = createStyles(() => ({
  label: { color: theme.muted, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  picker: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 14,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  value: { color: theme.ink, fontSize: 16, fontWeight: '600' },
  placeholder: { color: theme.faint, fontSize: 16 },
  clear: { color: theme.moss, fontWeight: '700' },
  summary: { color: theme.ink, fontSize: 15, fontWeight: '600', marginBottom: 12 },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  monthMid: { alignItems: 'center', gap: 2 },
  month: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  todayLink: { color: theme.moss, fontSize: 13, fontWeight: '700' },
  todayRing: { borderWidth: 2, borderColor: theme.moss },
  todayText: { color: theme.moss, fontWeight: '800' },
  arrow: { color: theme.moss, fontSize: 28, fontWeight: '600', paddingHorizontal: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' },
  weekday: { color: theme.muted, fontSize: 12, fontWeight: '600' },
  inside: { backgroundColor: theme.line },
  dayDot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  picked: { backgroundColor: theme.moss },
  day: { color: theme.ink, fontSize: 15 },
  pickedText: { color: theme.card, fontWeight: '700' },
  disabled: { color: theme.faint },
}));
