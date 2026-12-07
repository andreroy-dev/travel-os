import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { useScheme } from '@/components/theme';
import { TileCard, useTileDecisions } from '@/components/TileDecision';
import { SkeletonList } from '@/components/motion';
import { Empty, ErrorNote, LinkButton, Screen, Title } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import type { Slot } from '@/lib/types';

/** One suggested tile, opened from its itinerary day or the Decisions list. */
export default function DecisionScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [slot, setSlot] = useState<Slot | null>(null);
  const [gone, setGone] = useState(false);
  const t = useTileDecisions(slot?.travel_space_id);
  const { token, setError, loadRole } = t;

  const load = useCallback(async () => {
    if (!token || !id) return;
    try {
      setSlot(await api<Slot>(`/slots/${id}`, { token }));
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setGone(true);
      else setError('Could not load this suggestion.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, token]);

  useFocusEffect(useCallback(() => void load(), [load]));
  useFocusEffect(
    useCallback(() => {
      if (slot?.travel_space_id) void loadRole().catch(() => undefined);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [slot?.travel_space_id]),
  );

  return (
    <Screen>
      <Title>{slot ? slot.title : 'Suggestion'}</Title>
      <ErrorNote message={t.error} />
      {gone ? <Empty title="This suggestion was removed" body="It's no longer on the trip." /> : null}
      {!slot && !gone ? <SkeletonList /> : null}
      {slot ? (
        <TileCard slot={slot} role={t.role} meId={t.meId} busy={t.busy} token={token} actions={t.actionsFor(slot, load, () => router.back())} />
      ) : null}
      {slot ? <LinkButton label="All decisions for this trip" onPress={() => router.push(`/decisions/${slot.travel_space_id}` as never)} /> : null}
    </Screen>
  );
}
