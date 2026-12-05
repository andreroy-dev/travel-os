import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { Empty, ErrorNote, Screen, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import type { ActivityEntry } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

function parse(iso: string) {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** "Today", "Yesterday", then the date. Exported for tests. */
export function dayHeading(key: string, now: Date = new Date()) {
  if (key === dayKey(now)) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (key === dayKey(yesterday)) return 'Yesterday';
  return prettyDay(key);
}

/** Group entries (newest first) under one heading per local day. */
function groupByDay(rows: ActivityEntry[]) {
  const groups: { key: string; rows: ActivityEntry[] }[] = [];
  for (const row of rows) {
    const key = dayKey(parse(row.created_at));
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.rows.push(row);
    else groups.push({ key, rows: [row] });
  }
  return groups;
}

export default function ActivityScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const [rows, setRows] = useState<ActivityEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<ActivityEntry[]>(`/travel-spaces/${id}/activity`, { token })
        .then((r) => {
          setRows(r);
          setError(null);
        })
        .catch(() => setError('Could not load activity.'));
    }, [id, token]),
  );

  return (
    <Screen>
      <ErrorNote message={error} />
      {rows && rows.length === 0 ? <Empty title="Nothing yet" body="Changes to bookings and members show up here." /> : null}
      {groupByDay(rows ?? []).map((group) => (
        <View key={group.key} style={styles.group}>
          <Text style={styles.heading} accessibilityRole="header">
            {dayHeading(group.key)}
          </Text>
          <View style={styles.list}>
            {group.rows.map((row, index) => (
              <View
                key={row.id}
                style={[styles.row, index > 0 && styles.divider, row.involved === false && styles.dim]}
                accessible
                accessibilityLabel={`${row.actor_name ?? 'Someone'}: ${row.summary}, ${time(row.created_at)}`}>
                <View style={styles.dot} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.summary} numberOfLines={3}>
                    {row.summary}
                  </Text>
                  <Text style={styles.meta}>
                    {row.actor_name ?? 'Someone'} · {time(row.created_at)}
                    {row.involved === false ? ' · not your expense' : ''}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      ))}
    </Screen>
  );
}

function time(iso: string) {
  return parse(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

const styles = createStyles(() => ({
  group: { gap: 8 },
  heading: { color: theme.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 },
  list: { backgroundColor: theme.card, borderRadius: 18, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderTopColor: theme.line },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.moss, marginTop: 6 },
  summary: { color: theme.ink, fontSize: 15, fontWeight: '600', lineHeight: 20 },
  meta: { color: theme.muted, fontSize: 13 },
  dim: { opacity: 0.55 },
}));
