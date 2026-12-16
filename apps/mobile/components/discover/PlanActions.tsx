import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles } from '@/components/theme';
import { Button, ErrorNote, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { clock } from '@/lib/dates';
import type { Booking, ItineraryItem } from '@/lib/types';

/** The itinerary item a tile was opened from: confirm it, attach the booking you made, or see it on the map. */
export type PlanRef = { id: string; space: string; status: string; bookingId: string | null; time: string | null; lat: number | null; lng: number | null };

export function planRef(item: ItineraryItem): PlanRef {
  return {
    id: item.id,
    space: item.travel_space_id ?? '',
    status: item.status,
    bookingId: item.booking_id,
    time: item.starts_at ? clock(item.starts_at, item.timezone) : null,
    lat: item.latitude,
    lng: item.longitude,
  };
}

export function PlanActions({ token, plan, onChange }: { token: string | null; plan: PlanRef; onChange: (next: Partial<PlanRef>) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState(false);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const booked = !!plan.bookingId;
  const [mine, setMine] = useState<Booking | null>(null);
  useEffect(() => {
    if (!token || !plan.bookingId) return;
    api<Booking>(`/bookings/${plan.bookingId}`, { token }).then(setMine).catch(() => {});
  }, [token, plan.bookingId]);
  const confirmed = plan.status === 'confirmed';

  async function toggle() {
    if (!token || busy) return;
    setBusy(true);
    setError(null);
    try {
      const row = await api<ItineraryItem>(`/itinerary/plans/${plan.id}`, { method: 'PATCH', token, body: { confirmed: !confirmed } });
      onChange({ status: row.status });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change this.');
    } finally {
      setBusy(false);
    }
  }

  function openPick() {
    setPick(true);
    if (token && bookings === null) {
      api<Booking[]>(`/bookings?travel_space_id=${plan.space}`, { token }).then(setBookings).catch(() => setBookings([]));
    }
  }

  async function attach(booking: Booking) {
    if (!token) return;
    try {
      const row = await api<ItineraryItem>(`/itinerary/plans/${plan.id}/booking`, { method: 'POST', token, body: { booking_id: booking.id } });
      onChange({ status: row.status, bookingId: row.booking_id });
      setPick(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not attach this booking.');
    }
  }

  const showMap = () => router.push(`/map?space=${plan.space}` as never);

  if (booked) {
    return (
      <View style={styles.wrap}>
        <View style={[styles.banner, styles.bannerBooked]}>
          <Text style={[styles.bannerText, styles.bannerTextBooked]}>Booked{plan.time ? ` · ${plan.time}` : ''}</Text>
        </View>
        {mine ? (
          <PressableScale accessibilityRole="button" accessibilityLabel="Open booking details" onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: mine.id } })} style={styles.option}>
            <Text style={styles.optionTitle}>Your booking · {mine.provider}</Text>
            <Muted>{[mine.category, mine.starts_at ? mine.starts_at.slice(0, 10) : null, mine.confirmation_reference ? `Ref ${mine.confirmation_reference}` : null].filter(Boolean).join(' · ')}</Muted>
            <Text style={styles.link}>Booking details ›</Text>
          </PressableScale>
        ) : null}
        <Button label="Show on map" variant="secondary" size="md" onPress={showMap} />
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <View style={[styles.banner, confirmed && styles.bannerConfirmed]}>
        <Text style={[styles.bannerText, confirmed && styles.bannerTextOn]}>
          {confirmed ? 'Confirmed · not booked yet' : 'Planned · not confirmed'}{plan.time ? ` · ${plan.time}` : ''}
        </Text>
      </View>
      <View style={styles.row}>
        <Button label={confirmed ? 'Confirmed ✓' : 'Confirm'} size="md" variant={confirmed ? 'secondary' : 'primary'} onPress={toggle} busy={busy} />
        <Button label="Confirm booking" size="md" variant="secondary" onPress={openPick} />
      </View>
      <ErrorNote message={error} />
      <Sheet visible={pick} title="Attach your booking" onClose={() => setPick(false)}>
        <View style={{ gap: 10 }}>
          <Muted>Pick the booking you made for this. The plan turns green and booked.</Muted>
          {bookings === null ? <Muted>Loading…</Muted> : null}
          {bookings?.length === 0 ? <Muted>No bookings on this trip yet. Add one from the Bookings tab, then come back.</Muted> : null}
          {bookings?.map((booking) => (
            <PressableScale key={booking.id} onPress={() => void attach(booking)} style={styles.option} accessibilityRole="button">
              <Text style={styles.optionTitle}>{booking.provider}</Text>
              <Muted>{[booking.category, booking.starts_at ? booking.starts_at.slice(0, 10) : null, booking.confirmation_reference].filter(Boolean).join(' · ')}</Muted>
            </PressableScale>
          ))}
        </View>
      </Sheet>
    </View>
  );
}

const styles = createStyles(() => ({
  wrap: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  banner: { borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.clay, paddingVertical: 6, paddingHorizontal: 10 },
  bannerConfirmed: { borderStyle: 'solid', borderColor: theme.moss, backgroundColor: theme.mossSoft },
  bannerBooked: { borderStyle: 'solid', borderColor: theme.moss, backgroundColor: theme.moss },
  bannerText: { color: theme.ink, fontWeight: '700', fontSize: 13 },
  bannerTextBooked: { color: theme.onAccent },
  bannerTextOn: { color: theme.moss },
  option: { backgroundColor: theme.card, borderRadius: 14, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 2 },
  link: { color: theme.moss, fontWeight: '700', fontSize: 13, marginTop: 4 },
  optionTitle: { color: theme.ink, fontWeight: '700', fontSize: 15 },
}));
