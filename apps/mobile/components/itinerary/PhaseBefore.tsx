/** Planning pieces of the trip space: the glance card, the start note (12.1) and "Ready to go" (12.2). */
import { SymbolView } from 'expo-symbols';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { theme } from '@/components/ui';
import { prettyDay, weekday } from '@/lib/dates';
import type { RowFilter } from '@/lib/rowStatus';
import type { ReadyRow } from '@/lib/tripPhase';

export function GlanceCard({ booked, toDecide, open, onPick }: { booked: number; toDecide: number; open: number; onPick: (filter: RowFilter) => void }) {
  useScheme();
  const total = Math.max(1, booked + toDecide + open);
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.eyebrow}>TRIP AT A GLANCE</Text>
        <Text style={styles.hint}>Tap to filter</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {(
          [
            ['booked', booked, 'booked'],
            ['toDecide', toDecide, 'to decide'],
            ['open', open, 'open'],
          ] as const
        ).map(([key, n, label]) => (
          <PressableScale key={key} onPress={() => onPick(key)} accessibilityRole="button" accessibilityLabel={`${n} ${label}, show in itinerary`} style={styles.glance}>
            <Text style={styles.glanceValue}>{n}</Text>
            <Text style={styles.glanceLabel}>{label}</Text>
          </PressableScale>
        ))}
      </View>
      <View style={styles.bar}>
        <View style={{ flex: booked / total, backgroundColor: theme.mint }} />
        <View style={{ flex: toDecide / total, backgroundColor: theme.clay }} />
        <View style={{ flex: open / total }} />
      </View>
    </View>
  );
}

/** Says when the screen will change, so the switch is no surprise. */
export function StartNote({ startsOn }: { startsOn: string }) {
  useScheme();
  return (
    <View style={styles.note}>
      <SymbolView name="info.circle" size={18} tintColor={theme.mint} fallback={<View />} />
      <Text style={styles.noteText}>
        Your trip view starts{' '}
        <Text style={{ fontWeight: '700', color: theme.ink }}>
          {weekday(startsOn).slice(0, 3)} {prettyDay(startsOn)}
        </Text>
        : today&apos;s plan, map and wallet up front.
      </Text>
    </View>
  );
}

export function ReadyCard({ rows, onRow }: { rows: ReadyRow[]; onRow: (key: ReadyRow['key']) => void }) {
  useScheme();
  const done = rows.filter((r) => r.done).length;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.section}>Ready to go</Text>
        <View style={styles.tally}>
          <SymbolView name="checkmark" size={11} tintColor={theme.mint} fallback={<View />} />
          <Text style={styles.tallyText}>
            {done} of {rows.length}
          </Text>
        </View>
      </View>
      <View style={styles.bar}>
        <View style={{ flex: done, backgroundColor: theme.mint }} />
        <View style={{ flex: Math.max(0, rows.length - done) }} />
      </View>
      <View>
        {rows.map((row, index) => (
          <PressableScale
            key={row.key}
            onPress={() => onRow(row.key)}
            accessibilityRole="button"
            accessibilityLabel={`${row.title}. ${row.detail}. ${row.done ? 'Done' : 'Still to do'}`}
            style={[styles.ready, index > 0 && styles.readyLine]}>
            <View style={[styles.circle, row.done && { backgroundColor: theme.mossFill, borderColor: theme.mossFill }]}>
              {row.done ? <SymbolView name="checkmark" size={13} tintColor={theme.mint} fallback={<Text style={{ color: theme.mint }}>✓</Text>} /> : null}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.readyTitle, row.done && { color: theme.muted, textDecorationLine: 'line-through' }]}>{row.title}</Text>
              {row.detail ? <Text style={styles.hint}>{row.detail}</Text> : null}
            </View>
            {row.done ? null : <SymbolView name="chevron.right" size={13} tintColor={theme.muted} fallback={<View />} />}
          </PressableScale>
        ))}
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  card: { backgroundColor: theme.card, borderRadius: radius.card, padding: 16, gap: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { ...text.eyebrow, color: theme.muted },
  hint: { ...text.detail, color: theme.muted },
  glance: { flex: 1, backgroundColor: theme.surface2, borderRadius: radius.row, padding: 12, gap: 2 },
  glanceValue: { fontSize: 24, fontWeight: '800', color: theme.ink },
  glanceLabel: { ...text.detail, color: theme.muted },
  bar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: theme.line },
  note: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: radius.card, padding: 14 },
  noteText: { ...text.detail, flex: 1, lineHeight: 19, color: theme.muted },
  section: { ...text.section, color: theme.ink },
  tally: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: theme.mossFill, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  tallyText: { ...text.label, color: theme.mint },
  ready: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 56 },
  readyLine: { borderTopWidth: 1, borderTopColor: theme.line },
  circle: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' },
  readyTitle: { ...text.row, color: theme.ink },
}));
