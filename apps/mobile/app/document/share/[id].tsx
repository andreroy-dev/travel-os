import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';

import { PressableScale } from '@/components/motion';
import { Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { createStyles, useScheme } from '@/components/theme';

type Person = { user_id: string; display_name: string };
const lengths = [['7d', '7 days'], ['30d', '30 days'], ['revoke', 'Until I revoke']] as const;

/** The owner picks which trip companions may open one document. Nobody is shared with by default. */
export default function ShareDocumentScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const [people, setPeople] = useState<Person[]>([]);
  const [granted, setGranted] = useState<Set<string>>(new Set());
  const [lasts, setLasts] = useState<(typeof lengths)[number][0]>('7d');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    try {
      const [all, current] = await Promise.all([
        api<Person[]>('/wallet/companions', { token }),
        api<Person[]>(`/wallet/documents/${id}/grants`, { token }),
      ]);
      setPeople(all);
      setGranted(new Set(current.map((p) => p.user_id)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the people on your trips.');
    }
  }, [id, token]);
  useFocusEffect(useCallback(() => void load(), [load]));

  async function toggle(person: Person) {
    if (!token) return;
    const on = granted.has(person.user_id);
    try {
      await api(`/wallet/documents/${id}/grants/${person.user_id}`, { method: on ? 'DELETE' : 'PUT', token, body: on ? undefined : { lasts } });
      setGranted((prev) => {
        const next = new Set(prev);
        if (on) next.delete(person.user_id);
        else next.add(person.user_id);
        return next;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That did not save.');
    }
  }

  return (
    <Screen>
      <Title>Share this document</Title>
      <Muted>Only people you travel with can be added. They can open the file and the full number. You can stop sharing any time.</Muted>
      <Text style={styles.name}>Access lasts</Text>
      <View style={styles.chips}>
        {lengths.map(([value, label]) => (
          <PressableScale key={value} onPress={() => setLasts(value)} style={[styles.pill, lasts === value && styles.pillOn]}>
            <Text style={lasts === value ? styles.on : styles.off}>{label}</Text>
          </PressableScale>
        ))}
      </View>
      <ErrorNote message={error} />
      {people.length === 0 && !error ? <Muted>No one shares a trip with you yet.</Muted> : null}
      <Card>
        {people.map((person) => {
          const on = granted.has(person.user_id);
          return (
            <View key={person.user_id} style={styles.row}>
              <Text style={styles.name}>{person.display_name}</Text>
              <PressableScale onPress={() => void toggle(person)} style={[styles.pill, on && styles.pillOn]}>
                <Text style={on ? styles.on : styles.off}>{on ? 'Shared' : 'Share'}</Text>
              </PressableScale>
            </View>
          );
        })}
      </Card>
    </Screen>
  );
}

const styles = createStyles(() => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  name: { color: theme.ink, fontSize: 16, fontWeight: '600' },
  pill: { backgroundColor: theme.paper, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  pillOn: { backgroundColor: theme.moss },
  off: { color: theme.ink, fontWeight: '700' },
  on: { color: theme.onAccent, fontWeight: '700' },
}));
