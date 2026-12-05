import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

import { Button, Card, ErrorNote, Field, Muted, Screen, Title, theme } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { pushNotAskedYet } from '@/lib/push';
import { useSession } from '@/lib/session';
import type { Preferences, TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type Topics = {
  suggestions: boolean;
  votes: boolean;
  decisions: boolean;
  not_booked: boolean;
  deadlines: boolean;
  booking_changes?: boolean;
};

const ROWS: { key: keyof Omit<Topics, 'booking_changes'>; label: string; hint: string }[] = [
  { key: 'suggestions', label: 'New suggestions', hint: 'Someone adds an option to a decision' },
  { key: 'votes', label: 'Votes', hint: 'New votes, changed votes and ties' },
  { key: 'decisions', label: 'Decisions', hint: 'When a decision is made' },
  { key: 'not_booked', label: 'Not booked yet', hint: 'A decided item still needs booking' },
  { key: 'deadlines', label: 'Deadlines', hint: 'Cancellation and booking deadlines' },
];

export default function NotificationSettingsScreen() {
  useScheme();
  const router = useRouter();
  const [canAsk, setCanAsk] = useState(false);
  useFocusEffect(
    useCallback(() => {
      void pushNotAskedYet().then(setCanAsk);
    }, []),
  );
  const { token } = useSession();
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [topics, setTopics] = useState<Topics | null>(null);
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      void (async () => {
        try {
          const [list, p] = await Promise.all([
            api<TravelSpace[]>('/travel-spaces', { token }),
            api<Preferences>('/preferences', { token }),
          ]);
          setSpaces(list);
          setPrefs(p);
          setStart(p.quiet_start ?? '');
          setEnd(p.quiet_end ?? '');
          setSpaceId((current) => current ?? list[0]?.id ?? null);
        } catch {
          setError('Could not load your settings.');
        }
      })();
    }, [token]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!token || !spaceId) return;
      api<Topics>(`/travel-spaces/${spaceId}/notification-settings`, { token })
        .then(setTopics)
        .catch(() => setError('Could not load this trip.'));
    }, [token, spaceId]),
  );

  async function toggle(key: keyof Omit<Topics, 'booking_changes'>, value: boolean) {
    if (!token || !spaceId || !topics) return;
    const next = { ...topics, [key]: value };
    setTopics(next);
    try {
      const { booking_changes: _ignored, ...body } = next;
      setTopics(await api<Topics>(`/travel-spaces/${spaceId}/notification-settings`, { method: 'PUT', token, body }));
    } catch {
      setTopics(topics);
      setError('Could not save that.');
    }
  }

  async function saveQuiet(clear: boolean) {
    if (!token || !prefs) return;
    setError(null);
    try {
      const body = clear ? { quiet_start: null, quiet_end: null } : { quiet_start: start.trim(), quiet_end: end.trim() };
      const next = await api<Preferences>('/preferences', { method: 'PUT', token, body });
      setPrefs(next);
      setStart(next.quiet_start ?? '');
      setEnd(next.quiet_end ?? '');
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? 'Use 24-hour times like 22:00, and set both start and end.' : 'Could not save quiet hours.');
    }
  }

  return (
    <Screen>
      <Title>Notifications</Title>
      {canAsk ? (
        <Button label="Turn on notifications on this phone" icon="bell.fill" onPress={() => router.push('/notify-prime' as never)} />
      ) : null}
      {error ? <ErrorNote message={error} /> : null}
      <Muted>Choose what each trip tells you about.</Muted>
      <View style={styles.chips}>
        {spaces.map((space) => (
          <Pressable key={space.id} onPress={() => setSpaceId(space.id)} style={[styles.chip, spaceId === space.id && styles.chipOn]}>
            <Text style={[styles.chipText, spaceId === space.id && { color: theme.onAccent }]}>{space.title}</Text>
          </Pressable>
        ))}
      </View>
      {topics ? (
        <Card>
          {ROWS.map((row) => (
            <View key={row.key} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{row.label}</Text>
                <Muted>{row.hint}</Muted>
              </View>
              <Switch value={topics[row.key]} onValueChange={(v) => void toggle(row.key, v)} trackColor={{ true: theme.moss }} />
            </View>
          ))}
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Booking changes</Text>
              <Muted>Always on, so you never miss a change to something booked</Muted>
            </View>
            <Switch value disabled trackColor={{ true: theme.moss }} />
          </View>
        </Card>
      ) : spaces.length === 0 ? (
        <Muted>Create or join a trip to set its notifications.</Muted>
      ) : null}
      <Card>
        <Text style={styles.label}>Quiet hours</Text>
        <Muted>Alerts that arrive in this window wait until it ends. They still appear in your inbox.</Muted>
        <Field label="From (24-hour)" value={start} onChangeText={(v) => { setStart(v); setSaved(false); }} placeholder="22:00" />
        <Field label="Until" value={end} onChangeText={(v) => { setEnd(v); setSaved(false); }} placeholder="07:00" />
        <Button label={saved ? 'Saved' : 'Save quiet hours'} onPress={() => void saveQuiet(false)} />
        {prefs?.quiet_start ? <Button label="Turn off quiet hours" tone="quiet" onPress={() => void saveQuiet(true)} /> : null}
      </Card>
    </Screen>
  );
}

const styles = createStyles(() => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  chipOn: { backgroundColor: theme.mossDeep, borderColor: theme.mossDeep },
  chipText: { color: theme.ink, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  label: { color: theme.ink, fontWeight: '700', fontSize: 16 },
}));
