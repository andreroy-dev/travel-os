import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { ReturnLoop } from '@/components/ReturnLoop';
import { createStyles, useScheme } from '@/components/theme';
import { decisionState } from '@/components/TileDecision';
import { DECISION_KINDS } from '@/components/discover/sheets';
import { Badge, Button, Empty, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay } from '@/lib/dates';
import { useDecisionRole } from '@/lib/useDecisionRole';
import type { Slot } from '@/lib/types';

/** A trip's decisions, grouped by type: Stays, Flights, Activities, Restaurants. */
export default function DecisionsScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const { token, role, loadRole } = useDecisionRole(id);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [s] = await Promise.all([api<Slot[]>(`/travel-spaces/${id}/slots`, { token }), loadRole()]);
      setSlots(s);
      setError(null);
    } catch {
      setError('Could not load decisions.');
    }
  }, [id, token, loadRole]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function clearAll() {
    const count = slots?.length ?? 0;
    const booked = (slots ?? []).filter((s) => s.status === 'booked').length;
    const ok = await confirmAction(
      'Clear all decisions?',
      `This removes all ${count} decision${count === 1 ? '' : 's'} on this trip, with their options and votes.${booked ? ` ${booked} booked ${booked === 1 ? 'one stays' : 'ones stay'} on the itinerary and in Bookings.` : ''} It can't be undone.`,
      'Clear all',
    );
    if (!ok) return;
    setClearing(true);
    try {
      await api(`/travel-spaces/${id}/slots`, { method: 'DELETE', token });
      await load();
    } catch {
      setError('Could not clear the decisions.');
    } finally {
      setClearing(false);
    }
  }

  const canMake = role !== 'viewer';
  // Only stays, flights and activities need booking; a restaurant never does.
  const unbooked = (slots ?? []).filter((s) => s.status === 'decided' && s.kind !== 'restaurant');

  return (
    <Screen>
      <Title>Decisions</Title>
      <Muted>Questions for the group, like where to stay or eat. Add options, vote, confirm, then book.</Muted>
      <ErrorNote message={error} />
      {canMake ? <Button label="Make a decision" onPress={() => router.push({ pathname: '/decision/new', params: { space: id } } as never)} /> : null}
      {role === 'owner' && unbooked.length > 0 ? (
        <View style={styles.nudge}>
          <Text style={styles.nudgeTitle}>{unbooked.length === 1 ? `${unbooked[0].title} is confirmed but not booked` : `${unbooked.length} decisions are confirmed but not booked`}</Text>
          <Muted>Anyone can attach the booking once it is made.</Muted>
        </View>
      ) : null}
      {role === 'owner' && slots && slots.length > 0 ? <Button label="Clear all decisions" variant="danger" busy={clearing} onPress={() => void clearAll()} /> : null}
      <ReturnLoop token={token} travelSpaceId={id} onChanged={() => void load()} />
      {slots && slots.length === 0 ? (
        <Empty title="No decisions yet" body="Make a decision, then add stays, flights, activities or restaurants to it from Discover." />
      ) : null}
      {DECISION_KINDS.map((k) => {
        const rows = (slots ?? []).filter((s) => s.kind === k.kind);
        if (rows.length === 0) return null;
        return (
          <View key={k.kind} style={{ gap: 8 }}>
            <Text style={styles.group}>{k.label}</Text>
            {rows.map((slot) => {
              const state = decisionState(slot);
              const ref = slot.booking?.confirmation_reference;
              return (
                <PressableScale key={slot.id} onPress={() => router.push(`/decision/${slot.id}` as never)} style={styles.card} accessibilityLabel={`${slot.title}, ${state.label}`}>
                  <Text style={styles.title}>{slot.title}</Text>
                  <Muted>
                    {[slot.day ? prettyDay(slot.day) : null, slot.time, `${slot.options.length} ${slot.options.length === 1 ? 'option' : 'options'}`].filter(Boolean).join(' · ')}
                  </Muted>
                  <View style={styles.row}>
                    <Badge label={state.label} tone={state.tone} />
                    {slot.status === 'open' && slot.voters > 0 ? <Badge label={`${slot.voted} of ${slot.voters} voted`} tone="muted" /> : null}
                    {slot.status === 'open' && slot.voters > 0 && slot.voted >= slot.voters ? <Badge label="Owner to confirm" tone="clay" /> : null}
                    {slot.status === 'decided' && slot.kind !== 'restaurant' ? <Badge label="Not booked" tone="danger" /> : null}
                    {slot.status === 'booked' && ref ? <Badge label={`Ref ${ref}`} tone="muted" /> : null}
                  </View>
                </PressableScale>
              );
            })}
          </View>
        );
      })}
    </Screen>
  );
}

const styles = createStyles(() => ({
  group: { fontSize: 13, fontWeight: '800', color: theme.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  card: { backgroundColor: theme.card, borderRadius: 18, padding: 14, gap: 6, borderWidth: 1, borderColor: theme.line },
  title: { fontSize: 17, fontWeight: '800', color: theme.ink },
  row: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' },
  nudge: { backgroundColor: theme.coralSoft, borderRadius: 16, padding: 14, gap: 4 },
  nudgeTitle: { fontSize: 15, fontWeight: '800', color: theme.ink },
}));
