import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { createStyles, useScheme } from '@/components/theme';

type Entry = { id: string; kind: string; action: string; summary: string; actor: string; is_you: boolean; at: string };
const filters = [['', 'All'], ['documents', 'Documents'], ['roles', 'Roles'], ['accounts', 'Accounts']] as const;

/** A plain history of who opened, shared or changed things that matter. */
export default function AccessLogScreen() {
  useScheme();
  const { token } = useSession();
  const [kind, setKind] = useState<string>('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<Entry[]>(`/users/me/access-log${kind ? `?kind=${kind}` : ''}`, { token })
        .then((rows) => {
          setEntries(rows);
          setError(null);
        })
        .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load the log.'));
    }, [token, kind]),
  );

  return (
    <Screen>
      <Title>Access log</Title>
      <ErrorNote message={error} />
      <View style={styles.chips}>
        {filters.map(([value, label]) => (
          <PressableScale key={label} onPress={() => setKind(value)} style={[styles.chip, kind === value && styles.chipOn]}>
            <Text style={kind === value ? styles.on : styles.off}>{label}</Text>
          </PressableScale>
        ))}
      </View>
      {entries.length === 0 && !error ? <Muted>Nothing logged yet.</Muted> : null}
      <Card>
        {entries.map((e) => (
          <View key={e.id} style={styles.entry}>
            <Text style={styles.summary}>{e.summary}</Text>
            <Muted>{`${e.is_you ? 'You' : e.actor} · ${new Date(e.at).toLocaleString()}`}</Muted>
          </View>
        ))}
      </Card>
      <Muted>Only you can see this log. It records views, shares and account changes, not the contents of documents.</Muted>
    </Screen>
  );
}

const styles = createStyles(() => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: theme.card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: theme.line },
  chipOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  off: { color: theme.ink, fontWeight: '600' },
  on: { color: theme.onAccent, fontWeight: '600' },
  entry: { paddingVertical: 6, gap: 2 },
  summary: { color: theme.ink, fontSize: 15, fontWeight: '600' },
}));
