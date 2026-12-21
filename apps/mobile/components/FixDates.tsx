import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Button, ErrorNote, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { patchTrip } from '@/lib/tripDates';
import { createStyles, useScheme } from '@/components/theme';

type Suggestion = {
  suggestion: { start_date: string; end_date: string; bookings: number } | null;
  current?: { start_date: string | null; end_date: string | null };
};

/**
 * Shown when a live booking falls outside the trip's dates: offers to stretch the trip just
 * enough to cover it. A booking never shrinks a trip (the trip can be longer than its bookings).
 * Owner only; nothing changes until the person taps.
 */
export function FixDates({ token, spaceId, version, onFixed }: { token: string | null; spaceId: string; version: string; onFixed: () => void }) {
  useScheme();
  const [data, setData] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api<Suggestion>(`/travel-spaces/${spaceId}/date-suggestion`, { token })
      .then(setData)
      .catch(() => setData(null)); // not the owner, or offline: nothing to offer
  }, [token, spaceId, version]);

  const s = data?.suggestion;
  if (!s) return null;
  const cur = data?.current;
  const was = cur?.start_date && cur.end_date ? `${prettyDay(cur.start_date)} → ${prettyDay(cur.end_date)}` : 'no dates';

  async function apply() {
    if (!s || !token) return;
    setBusy(true);
    setError(null);
    try {
      if (!(await patchTrip(spaceId, token, { start_date: s.start_date, end_date: s.end_date }))) return;
      setData(null);
      onFixed();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the dates.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{s.bookings === 1 ? 'A booking falls outside this trip' : `${s.bookings} bookings fall outside this trip`}</Text>
      <Muted>{`The trip runs ${was}. Stretch it to ${prettyDay(s.start_date)} → ${prettyDay(s.end_date)} so everything fits?`}</Muted>
      <ErrorNote message={error} />
      <Button label={`Extend to ${prettyDay(s.start_date)} → ${prettyDay(s.end_date)}`} busy={busy} onPress={() => void apply()} />
    </View>
  );
}

const styles = createStyles(() => ({
  card: { backgroundColor: theme.coralSoft, borderRadius: 18, padding: 14, gap: 8 },
  title: { fontWeight: '800', fontSize: 16, color: theme.ink },
}));
