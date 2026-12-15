import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { addDays, prettyDay } from '@/lib/dates';
import type { TripConflict } from '@/lib/types';

function nightsLabel(conflict: TripConflict) {
  const last = addDays(conflict.end, -1);
  const n = `${conflict.nights} night${conflict.nights === 1 ? '' : 's'}`;
  return conflict.nights === 1 ? `${n}, ${prettyDay(conflict.start)}` : `${n}, ${prettyDay(conflict.start)} to ${prettyDay(last)}`;
}

/**
 * An alert above the itinerary for each place where a booked stay is in a different city
 * from the plan. "Change the nights" asks which is right: the booking (the plan changes to
 * match it) or the plan (then the booking needs changing, and the alert stays until it does).
 */
export function TripConflicts({
  token,
  spaceId,
  conflicts,
  onResolved,
}: {
  token: string | null;
  spaceId: string;
  conflicts: TripConflict[];
  onResolved: () => void;
}) {
  useScheme();
  const router = useRouter();
  const [open, setOpen] = useState<TripConflict | null>(null);
  const [planIsRight, setPlanIsRight] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!conflicts.length) return null;

  function close() {
    setOpen(null);
    setPlanIsRight(false);
    setError(null);
  }

  async function followBooking(conflict: TripConflict) {
    setBusy(true);
    setError(null);
    try {
      await api(`/travel-spaces/${spaceId}/cities/follow-booking`, {
        token,
        method: 'POST',
        body: { start: conflict.start, end: conflict.end },
      });
      close();
      onResolved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the itinerary.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      {conflicts.map((conflict) => (
        <View key={`${conflict.start}-${conflict.booked_city}`} style={styles.card}>
          <Text style={styles.title}>There's a conflict</Text>
          <Text style={styles.body}>
            Your itinerary has {conflict.planned_city} for {nightsLabel(conflict)}, but your booking for those nights is in{' '}
            {conflict.booked_city}.
          </Text>
          <PressableScale onPress={() => setOpen(conflict)} accessibilityLabel="Change the nights to fix the conflict">
            <Text style={styles.action}>Change the nights?</Text>
          </PressableScale>
        </View>
      ))}
      <Sheet visible={!!open} title="Which is right?" onClose={close} error={error}>
        {open ? (
          planIsRight ? (
            <View style={{ gap: 12 }}>
              <Text style={styles.body}>
                Then the booking is wrong. Change or cancel it so those nights are in {open.planned_city}. This alert goes away
                once the booking matches your itinerary.
              </Text>
              {open.booking_ids[0] ? (
                <Button
                  label="Open the booking"
                  onPress={() => {
                    const bookingId = open.booking_ids[0];
                    close();
                    router.push(`/bookings/${bookingId}` as never);
                  }}
                />
              ) : null}
              <Button label="Back" tone="quiet" onPress={() => setPlanIsRight(false)} />
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <Muted>{nightsLabel(open)}</Muted>
              <PressableScale
                disabled={busy}
                onPress={() => void followBooking(open)}
                style={styles.option}
                accessibilityLabel={`The booking is right: ${open.booked_city}`}>
                <Text style={styles.optionTitle}>{open.booked_city}, as booked</Text>
                <Muted>
                  {busy ? 'Changing the itinerary…' : `Change the itinerary: those nights move to ${open.booked_city}, and ${open.planned_city} gets fewer.`}
                </Muted>
              </PressableScale>
              <PressableScale
                disabled={busy}
                onPress={() => setPlanIsRight(true)}
                style={styles.option}
                accessibilityLabel={`The itinerary is right: ${open.planned_city}`}>
                <Text style={styles.optionTitle}>{open.planned_city}, as planned</Text>
                <Muted>Keep the itinerary. The booking needs changing.</Muted>
              </PressableScale>
            </View>
          )
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = createStyles(() => ({
  card: { backgroundColor: theme.warningSoft, borderRadius: 18, padding: 12, gap: 4 },
  title: { color: theme.warning, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  body: { color: theme.ink, fontSize: 15, lineHeight: 21 },
  action: { color: theme.moss, fontWeight: '700', marginTop: 4 },
  option: { borderWidth: 1, borderColor: theme.line, borderRadius: 16, padding: 14, gap: 4, backgroundColor: theme.card },
  optionTitle: { color: theme.ink, fontSize: 16, fontWeight: '700' },
}));
