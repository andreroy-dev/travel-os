import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Sheet } from '@/components/Sheet';
import { Button, ErrorNote, Field, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { loadGmail } from '@/lib/gmail';
import type { TripSuggestion } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

/**
 * "You have bookings for Vienna. Create a travel space?" Appears whenever unfiled bookings
 * cluster into a likely trip. With `withSync` it also offers Gmail sync, so a brand-new
 * traveller can start from their inbox instead of an empty form.
 */
export function TripSuggestions({
  token,
  reloadKey = 0,
  withSync,
  onCreated,
}: {
  token: string | null;
  reloadKey?: number;
  withSync?: boolean;
  onCreated?: () => void;
}) {
  useScheme();
  const router = useRouter();
  const [items, setItems] = useState<TripSuggestion[]>([]);
  const [gmailConnected, setGmailConnected] = useState<boolean | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [naming, setNaming] = useState<TripSuggestion | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setItems(await api<TripSuggestion[]>('/trips/suggestions', { token }));
    } catch {
      setItems([]);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
      // reloadKey re-runs this after a sync elsewhere on the screen
    }, [load, reloadKey]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    if (!withSync || !token) return;
    loadGmail(token)
      .then((gmail) => setGmailConnected(gmail.status === 'connected'))
      .catch(() => setGmailConnected(false));
  }, [withSync, token]);

  async function sync() {
    if (!token) return;
    setSyncing(true);
    setError(null);
    setNote(null);
    try {
      const results = await api<{ status: string }[]>('/integrations/gmail/sync', { method: 'POST', token, body: {} });
      const found = results.filter((item) => item.status === 'imported').length;
      const fresh = await api<TripSuggestion[]>('/trips/suggestions', { token });
      setItems(fresh);
      if (fresh.length === 0) {
        setNote(found ? 'Found your bookings, and they already fit your trips.' : 'No new bookings found in Gmail.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gmail sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  function start(item: TripSuggestion) {
    setNaming(item);
    setName(item.suggested_title);
    setError(null);
  }

  // The name is all we ask here; the full new-trip form collects the rest (destination, the
  // trip's own dates, currency, invites). The booking's dates are a floor, not the trip's length.
  function next() {
    if (!naming || !name.trim()) return;
    const item = naming;
    setNaming(null);
    router.push({
      pathname: '/new-space',
      params: {
        bookings: item.booking_ids.join(','),
        title: name.trim(),
        place: item.destination ?? '',
        booked_from: item.start_date ?? '',
        booked_to: item.end_date ?? '',
        headline: item.headline,
      },
    });
  }

  if (!withSync && items.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      {withSync && gmailConnected !== null ? (
        <Button
          label={syncing ? 'Reading your inbox…' : gmailConnected ? 'Sync Gmail and suggest a trip' : 'Connect Gmail to find your trips'}
          tone={items.length ? 'quiet' : 'primary'}
          busy={syncing}
          onPress={() => (gmailConnected ? void sync() : router.push('/gmail'))}
        />
      ) : null}
      {note ? <Text style={styles.meta}>{note}</Text> : null}
      {withSync && !naming ? <ErrorNote message={error} /> : null}
      {items.map((item) => (
        <View key={item.booking_ids.join('-')} style={styles.card}>
          <Text style={styles.title}>{item.headline}</Text>
          <Text style={styles.meta}>
            {item.start_date ? prettyDay(item.start_date) : ''}
            {item.end_date && item.end_date !== item.start_date ? ` → ${prettyDay(item.end_date)}` : ''}
          </Text>
          <Text style={styles.ask}>Would you like to create a travel space for it?</Text>
          <Button label="Yes, create it" onPress={() => start(item)} />
        </View>
      ))}
      <Sheet visible={naming !== null} title="Name your trip" onClose={() => setNaming(null)}>
        <Text style={styles.meta}>
          {naming?.headline}. Next, set where and when the whole trip is. It can run longer than the booking.
        </Text>
        <Field label="Trip name" value={name} onChangeText={setName} placeholder="Vienna with Sam" />
        <ErrorNote message={error} />
        <Button label="Continue" onPress={next} />
      </Sheet>
    </View>
  );
}

const styles = createStyles(() => ({
  card: { backgroundColor: theme.coralSoft, borderRadius: 18, padding: 14, gap: 8 },
  title: { color: theme.ink, fontSize: 17, fontWeight: '700' },
  ask: { color: theme.ink },
  meta: { color: theme.muted },
}));
