import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { ReturnLoop } from '@/components/ReturnLoop';
import { TileCard, useTileDecisions } from '@/components/TileDecision';
import { Button, Empty, ErrorNote, LinkButton, Muted, Screen, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import type { Slot } from '@/lib/types';
import { useScheme } from '@/components/theme';

export default function DecisionsScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const t = useTileDecisions(id);
  const { token, setError } = t;

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [s] = await Promise.all([api<Slot[]>(`/travel-spaces/${id}/slots`, { token }), t.loadRole()]);
      setSlots(s);
      setError(null);
    } catch {
      setError('Could not load decisions.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function clearAll() {
    if (!(await confirmAction('Clear decisions', 'Remove every suggestion that is not booked? Booked ones stay.', 'Clear'))) return;
    try {
      await api(`/travel-spaces/${id}/slots`, { method: 'DELETE', token });
      await load();
    } catch {
      setError('Could not clear the decisions.');
    }
  }

  const open = (slots ?? []).filter((s) => s.status === 'open');
  const rest = (slots ?? []).filter((s) => s.status !== 'open');

  return (
    <Screen>
      <Title>Decisions</Title>
      <Muted>Tiles suggested from Discover for a day of the trip. Say yes and they go on the itinerary.</Muted>
      <ErrorNote message={t.error} />
      <ReturnLoop token={token} travelSpaceId={id} onChanged={() => void load()} />
      {slots && slots.length === 0 ? (
        <Empty title="Nothing suggested yet" body="Find a stay, flight, place to eat or thing to do in Discover and tap Suggest to send it here." />
      ) : null}
      {slots && slots.length === 0 && t.role !== 'viewer' ? (
        <Button label="Go to Discover" onPress={() => router.push('/(tabs)/discover' as never)} />
      ) : null}
      {[...open, ...rest].map((slot) => (
        <TileCard
          key={slot.id}
          slot={slot}
          role={t.role}
          meId={t.meId}
          busy={t.busy}
          token={token}
          actions={t.actionsFor(slot, load)}
          compact={{ onPress: () => router.push(`/decision/${slot.id}` as never) }}
        />
      ))}
      {t.role === 'owner' && (slots ?? []).some((s) => s.status !== 'booked') ? (
        <View style={{ alignItems: 'flex-start' }}>
          <LinkButton label="Clear all decisions" onPress={() => void clearAll()} />
        </View>
      ) : null}
    </Screen>
  );
}
