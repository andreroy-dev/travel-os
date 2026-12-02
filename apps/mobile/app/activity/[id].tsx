import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Card, Empty, ErrorNote, Muted, Screen, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import type { ActivityEntry } from '@/lib/types';

export default function ActivityScreen() {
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
      {(rows ?? []).map((row) => (
        <Card key={row.id}>
          <View style={[styles.row, row.involved === false && styles.dim]}>
            <Text style={styles.summary}>{row.summary}</Text>
            <Muted>
              {row.actor_name ?? 'Someone'} · {prettyDay(row.created_at)}
            </Muted>
            {row.involved === false ? <Text style={styles.notIn}>You&apos;re not part of this expense.</Text> : null}
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { gap: 4 },
  summary: { color: theme.ink, fontSize: 15, fontWeight: '600' },
  dim: { opacity: 0.55 },
  notIn: { color: theme.muted, fontSize: 13, fontStyle: 'italic' },
});
