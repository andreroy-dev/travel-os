import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Text, View } from 'react-native';

import { Button, ErrorNote, Muted, SwitchRow, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { createStyles, useScheme } from '@/components/theme';

type Match = {
  slot_id: string;
  slot_title: string;
  space_title: string;
  option_id: string;
  option_title: string;
  booking_id: string;
  booking_provider: string;
  booking_reference: string | null;
  booking_starts_on: string | null;
  reasons: string[];
};
type Prompt = {
  slot_id: string;
  slot_title: string;
  space_title: string;
  option_id: string;
  option_title: string;
  provider: string | null;
};

/**
 * The booking return loop. A confirmation that looks like a decision option is offered with one
 * tap ("This is the booking for X"); a provider link followed without a confirmation yet asks
 * "Did you book?". Nothing is linked without a tap. Asked again when the app comes back to the front.
 */
export function ReturnLoop({ token, travelSpaceId, onChanged }: { token: string | null; travelSpaceId?: string; onChanged?: () => void }) {
  useScheme();
  const [matches, setMatches] = useState<Match[]>([]);
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [split, setSplit] = useState(true);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const out = await api<{ matches: (Match & { travel_space_id: string })[]; prompts: (Prompt & { travel_space_id: string })[] }>('/return-loop', { token });
      const mine = <T extends { travel_space_id: string }>(rows: T[]) => (travelSpaceId ? rows.filter((r) => r.travel_space_id === travelSpaceId) : rows);
      setMatches(mine(out.matches));
      setPrompts(mine(out.prompts));
    } catch {
      setMatches([]);
      setPrompts([]);
    }
  }, [token, travelSpaceId]);

  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state === 'active' && void load());
    return () => sub.remove();
  }, [load]);

  async function post(key: string, path: string, body?: object) {
    setBusy(key);
    setError(null);
    try {
      await api(path, { method: 'POST', token, body: body ?? {} });
      await load();
      onChanged?.();
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That did not work. Try again.');
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (matches.length === 0 && prompts.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      <ErrorNote message={error} />
      {matches.map((m) => (
        <View key={m.booking_id} style={styles.card}>
          <Text style={styles.title}>This looks like the booking for {m.option_title}</Text>
          <Muted>
            {[m.booking_provider, m.booking_reference ? `ref ${m.booking_reference}` : null, m.booking_starts_on ? prettyDay(m.booking_starts_on) : null, m.space_title]
              .filter(Boolean)
              .join(' · ')}
          </Muted>
          <Muted>Matched on {m.reasons.join(', ')}.</Muted>
          <SwitchRow title="Split the expense with the group" value={split} onChange={setSplit} />
          <Button
            label="Yes, this is it"
            busy={busy === m.booking_id}
            onPress={() => void post(m.booking_id, `/slots/${m.slot_id}/confirm-booking`, { booking_id: m.booking_id, option_id: m.option_id, split })}
          />
        </View>
      ))}
      {prompts.map((p) => (
        <View key={p.option_id} style={styles.card}>
          <Text style={styles.title}>Did you book {p.option_title}?</Text>
          <Muted>{`You opened ${p.provider ?? 'the provider'} for ${p.slot_title} on ${p.space_title}.`}</Muted>
          {hint === p.option_id ? (
            <Muted>Forward the confirmation email to your Vyago address, or let the next Gmail sync pick it up. It will be matched here for you to confirm.</Muted>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button label="Yes, I booked" tone="quiet" onPress={() => setHint(p.option_id)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label="Not yet"
                tone="quiet"
                busy={busy === p.option_id}
                onPress={() => void post(p.option_id, `/slots/${p.slot_id}/options/${p.option_id}/not-booked`)}
              />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = createStyles(() => ({
  card: { backgroundColor: theme.card, borderRadius: 18, padding: 14, gap: 8, borderWidth: 1, borderColor: theme.clay },
  title: { fontSize: 16, fontWeight: '800', color: theme.ink },
}));
