import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Button, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import type { PendingBooking } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

/** Bookings found in the inbox that are not on an itinerary yet, with one-tap filing. */
export function PendingBookings({ token, onChanged }: { token: string | null; onChanged?: () => void }) {
  useScheme();
  const [rows, setRows] = useState<PendingBooking[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setRows(await api<PendingBooking[]>('/bookings/pending', { token }));
    } catch {
      setRows([]);
    }
  }, [token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function run(key: string, path: string, body: object = {}) {
    if (!token) return;
    setBusy(key);
    setError(null);
    try {
      await api(path, { method: 'POST', token, body: path.endsWith('/dismiss-pending') ? undefined : body });
      await load();
      onChanged?.();
    } catch {
      setError('Could not update that booking. Try again.');
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        {rows.length === 1 ? '1 booking is not on your itinerary' : `${rows.length} bookings are not on your itinerary`}
      </Text>
      {rows.map((row) => {
        const segment = row.details?.segments?.[0];
        const label =
          segment?.origin_code && segment?.destination_code
            ? `${segment.origin_code} → ${segment.destination_code}`
            : row.location_label ?? row.provider;
        return (
          <View key={row.id} style={styles.row}>
            <Text style={styles.name}>{label}</Text>
            <Text style={styles.meta}>
              {row.provider}
              {row.starts_at ? ` · ${prettyDay(row.starts_at, row.timezone)}` : ''}
            </Text>
            {(row.questions ?? []).map((question) => (
              <Text key={question} style={styles.question}>
                {question}
              </Text>
            ))}
            {row.party_size && row.trip_size ? (
              <Text style={styles.meta}>
                {row.party_size >= row.trip_size
                  ? `For all ${row.trip_size} people on the trip`
                  : `For ${row.party_size} of ${row.trip_size} people on the trip. Another booking is needed for the rest.`}
              </Text>
            ) : null}
            {row.suggested_space_id && (row.trip_size ?? 0) > 1 ? (
              <Button
                label="Add for everyone on the trip"
                tone="quiet"
                busy={busy === `e${row.id}`}
                onPress={() =>
                  void run(`e${row.id}`, `/bookings/${row.id}/add-to-itinerary`, {
                    travel_space_id: row.suggested_space_id,
                    for_everyone: true,
                  })
                }
              />
            ) : null}
            <Button
              label={row.suggested_space_title ? `Add to ${row.suggested_space_title}` : 'Add to a new trip'}
              busy={busy === row.id}
              onPress={() => void run(row.id, `/bookings/${row.id}/add-to-itinerary`)}
            />
            <PressableScale onPress={() => void run(`d${row.id}`, `/bookings/${row.id}/dismiss-pending`)}>
              <Text style={styles.link}>I&apos;ve sorted this</Text>
            </PressableScale>
          </View>
        );
      })}
      {rows.length > 1 ? (
        <Button label="Add all" tone="quiet" busy={busy === 'all'} onPress={() => void run('all', '/bookings/pending/add-all')} />
      ) : null}
      {error ? <Text style={styles.meta}>{error}</Text> : null}
    </View>
  );
}

const styles = createStyles(() => ({
  card: { backgroundColor: theme.coralSoft, borderRadius: 18, padding: 14, gap: 10 },
  title: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  row: { backgroundColor: theme.card, borderRadius: 14, padding: 12, gap: 8 },
  name: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  meta: { color: theme.muted },
  question: { color: theme.danger, fontSize: 13, fontWeight: '600' },
  link: { color: theme.moss, fontWeight: '700', textAlign: 'center' },
}));
