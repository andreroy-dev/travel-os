import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DateField, dateFromIso, isoDate } from '@/components/DateField';
import { TripSuggestions } from '@/components/TripSuggestions';
import { Button, ErrorNote, Field, Screen, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { TravelSpace } from '@/lib/types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The next 12 months as "YYYY-MM" choices, for trips with no dates yet. */
function upcomingMonths() {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    return { value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}` };
  });
}

export default function NewSpaceScreen() {
  const { token } = useSession();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = Boolean(id);
  const [title, setTitle] = useState('');
  const [start, setStart] = useState<Date | null>(null);
  const [end, setEnd] = useState<Date | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token || !id) return;
    api<TravelSpace>(`/travel-spaces/${id}`, { token })
      .then((space) => {
        setTitle(space.title);
        setStart(dateFromIso(space.start_date));
        setEnd(dateFromIso(space.end_date));
        setMonth(space.approx_month ?? null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load this space.'));
  }, [token, id]);

  async function save() {
    if (!token) return;
    if (!title.trim()) {
      setError('Give the trip a name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api(editing ? `/travel-spaces/${id}` : '/travel-spaces', {
        token,
        method: editing ? 'PATCH' : 'POST',
        body: {
          title: title.trim(),
          start_date: start ? isoDate(start) : null,
          end_date: end ? isoDate(end) : null,
          approx_month: start ? null : month,
        },
      });
      router.back();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the trip.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: editing ? 'Edit trip' : 'New trip' }} />
      {!editing ? <TripSuggestions token={token} withSync /> : null}
      <Field label="Trip name" value={title} onChangeText={setTitle} placeholder="Lisbon with Sam" />
      <DateField label="Starts" value={start} onChange={setStart} placeholder="Not decided yet" />
      <DateField label="Ends" value={end} onChange={setEnd} placeholder="Not decided yet" minimumDate={start} />
      {!start ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Still planning? Pick a month</Text>
          <View style={styles.pills}>
            {upcomingMonths().map((item) => {
              const on = item.value === month;
              return (
                <Pressable key={item.value} onPress={() => setMonth(on ? null : item.value)} style={[styles.pill, on && styles.pillOn]}>
                  <Text style={[styles.pillText, on && styles.pillTextOn]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <ErrorNote message={error} />
      <Button label={editing ? 'Save changes' : 'Create trip'} onPress={save} busy={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { color: theme.muted, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    backgroundColor: '#fff',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pillOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  pillText: { color: theme.ink, fontWeight: '600' },
  pillTextOn: { color: '#fff' },
});
