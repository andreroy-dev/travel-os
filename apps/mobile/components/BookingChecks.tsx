import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { ErrorNote, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { addDays, prettyDay } from '@/lib/dates';
import { TravelWindowSheet } from '@/components/TravelWindowSheet';
import { useCurrentTrip } from '@/lib/currentTrip';
import type { BookingClash, BookingRef, GapPerson, PeopleGap, TravelWindow } from '@/lib/types';

const RIDE_WORD: Record<string, string> = { flight: 'flight', train: 'train', bus: 'bus', ferry: 'ferry' };

function names(people: (GapPerson | string)[]) {
  const list = people.map((p) => (typeof p === 'string' ? p : p.name));
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

function nightsText(start: string, end: string, nights: number) {
  if (nights <= 1) return `the night of ${prettyDay(start)}`;
  return `${nights} nights, ${prettyDay(start)} to ${prettyDay(addDays(end, -1))}`;
}

function oneOrAnother(cities: string[]) {
  if (cities.length === 2) return `one booking that says ${cities[0]}, and another one that says ${cities[1]}`;
  return `bookings that say ${names(cities)}`;
}

/**
 * Checks on the bookings themselves, shown above the itinerary:
 * - clashes: the same person has stays in two towns on one night (Munich and Berlin both on 30 Dec);
 * - people gaps (group trips): a stay or ride covers some members and not the others.
 * A gap can be fixed by adding the missing people to the booking, or hidden with "Not needed".
 */
export function BookingChecks({
  token,
  spaceId,
  clashes,
  gaps,
  group,
  myWindow,
  onChanged,
}: {
  token: string | null;
  spaceId: string;
  clashes: BookingClash[];
  gaps: PeopleGap[];
  group: boolean;
  myWindow?: TravelWindow | null;
  onChanged: () => void;
}) {
  useScheme();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [windowOpen, setWindowOpen] = useState(false);
  const [, setCurrentTrip] = useCurrentTrip();

  if (!clashes.length && !gaps.length) return null;

  const open = (ref: BookingRef) => router.push(`/bookings/${ref.id}` as never);

  function findIn(gap: PeopleGap) {
    setCurrentTrip(spaceId);
    router.push({ pathname: '/(tabs)/discover', params: { tab: gap.kind === 'stay' ? 'stay' : 'flight' } } as never);
  }

  async function addPeople(gap: PeopleGap) {
    const booking = gap.bookings[0];
    if (!booking) return;
    setBusy(gap.key);
    setError(null);
    try {
      const ids = [...gap.covered, ...gap.missing].map((p) => p.user_id);
      await api(`/bookings/${booking.id}`, { method: 'PATCH', token, body: { traveller_ids: ids } });
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the booking.');
    } finally {
      setBusy(null);
    }
  }

  async function notNeeded(gap: PeopleGap) {
    setBusy(gap.key);
    setError(null);
    try {
      await api(`/travel-spaces/${spaceId}/prompts/dismiss`, { method: 'POST', token, body: { kind: 'people', key: gap.key } });
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not hide that alert.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      {clashes.map((clash) => (
        <View key={`clash-${clash.start}-${clash.booking_ids.join('-')}`} style={styles.card}>
          <Text style={styles.title}>There's a conflict in bookings</Text>
          <Text style={styles.body}>
            {`We have ${oneOrAnother(clash.cities)}, both for ${nightsText(clash.start, clash.end, clash.nights)}`}
            {group && clash.travellers.length ? ` (${names(clash.travellers)})` : ''}. Which one is right? Change or cancel the
            other.
          </Text>
          <View style={styles.actions}>
            {clash.bookings.map((ref) => (
              <PressableScale key={ref.id} onPress={() => open(ref)} accessibilityLabel={`Open the ${ref.city ?? ref.provider} booking`}>
                <Text style={styles.action}>{`Open ${ref.city ?? ref.provider}`}</Text>
              </PressableScale>
            ))}
          </View>
        </View>
      ))}
      {gaps.map((gap) => {
        const what = gap.kind === 'stay' ? 'stay' : RIDE_WORD[gap.category] ?? 'ride';
        const where = gap.city ? (gap.kind === 'stay' ? ` in ${gap.city}` : ` to ${gap.city}`) : '';
        const when = gap.kind === 'stay' ? nightsText(gap.start, gap.end, gap.nights) : prettyDay(gap.start);
        const single = gap.bookings.length === 1 ? gap.bookings[0] : null;
        const you = Boolean(gap.you_missing);
        return (
          <View key={`gap-${gap.key}`} style={styles.card}>
            <Text style={styles.title}>
              {you ? `You have no ${what} booked` : `${names(gap.missing)} ${gap.missing.length === 1 ? 'has' : 'have'} no ${what}`}
            </Text>
            <Text style={styles.body}>
              {you
                ? `${names(gap.covered)} ${gap.covered.length === 1 ? 'has' : 'have'} a ${what}${where} booked (${when}), but you don't have one. Do you want to add a booking, or ${gap.kind === 'stay' ? 'find stays' : 'find flights'}?`
                : `There's a ${what}${where} booked for ${names(gap.covered)} (${when}), but no ${what} for ${names(gap.missing)}.`}
            </Text>
            <View style={styles.actions}>
              <PressableScale
                onPress={() => router.push({ pathname: '/new-booking', params: { space: spaceId } } as never)}
                accessibilityLabel="Add a booking">
                <Text style={styles.action}>Add a booking</Text>
              </PressableScale>
              {you ? (
                <PressableScale onPress={() => findIn(gap)} accessibilityLabel={gap.kind === 'stay' ? 'Find stays' : 'Find flights'}>
                  <Text style={styles.action}>{gap.kind === 'stay' ? 'Find stays' : 'Find flights'}</Text>
                </PressableScale>
              ) : null}
              {single ? (
                <PressableScale
                  disabled={busy === gap.key}
                  onPress={() => void addPeople(gap)}
                  accessibilityLabel={`Add ${you ? 'me' : names(gap.missing)} to ${single.provider}`}>
                  <Text style={styles.action}>{`Add ${you ? 'me' : names(gap.missing)} to ${single.provider}`}</Text>
                </PressableScale>
              ) : (
                gap.bookings.map((ref) => (
                  <PressableScale key={ref.id} onPress={() => open(ref)} accessibilityLabel={`Open ${ref.provider}`}>
                    <Text style={styles.action}>{`Open ${ref.provider}`}</Text>
                  </PressableScale>
                ))
              )}
              {you ? (
                <PressableScale onPress={() => setWindowOpen(true)} accessibilityLabel="I join later or leave earlier">
                  <Text style={styles.action}>I join later / leave earlier</Text>
                </PressableScale>
              ) : null}
              <PressableScale disabled={busy === gap.key} onPress={() => void notNeeded(gap)} accessibilityLabel="Not needed, hide this alert">
                <Text style={styles.quiet}>Not needed</Text>
              </PressableScale>
            </View>
          </View>
        );
      })}
      <TravelWindowSheet
        visible={windowOpen}
        token={token}
        spaceId={spaceId}
        initial={myWindow}
        onClose={() => setWindowOpen(false)}
        onSaved={onChanged}
      />
      <ErrorNote message={error} />
    </View>
  );
}

const styles = createStyles(() => ({
  card: { backgroundColor: theme.warningSoft, borderRadius: 18, padding: 12, gap: 4 },
  title: { color: theme.warning, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  body: { color: theme.ink, fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6, marginTop: 4 },
  action: { color: theme.moss, fontWeight: '700' },
  quiet: { color: theme.muted, fontWeight: '600' },
}));
