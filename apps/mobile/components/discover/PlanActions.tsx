import { SymbolView } from 'expo-symbols';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles } from '@/components/theme';
import { Button, ErrorNote, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { clock, prettyDay } from '@/lib/dates';
import type { Booking, ItineraryItem } from '@/lib/types';

/** The itinerary item a tile was opened from: confirm it, attach the booking you made, or see it on the map. */
export type PlanRef = {
  id: string;
  space: string;
  status: string;
  bookingId: string | null;
  time: string | null;
  lat: number | null;
  lng: number | null;
  /** The plan's day (YYYY-MM-DD), shown in the place page's status bar. */
  day?: string | null;
  title?: string;
};

export function planRef(item: ItineraryItem): PlanRef {
  return {
    id: item.id,
    space: item.travel_space_id ?? '',
    status: item.status,
    bookingId: item.booking_id,
    time: item.starts_at ? clock(item.starts_at, item.timezone) : null,
    lat: item.latitude,
    lng: item.longitude,
    day: item.starts_on,
    title: item.title,
  };
}

export function PlanActions({
  token,
  plan,
  onChange,
  pickOpen,
  onPickChange,
}: {
  token: string | null;
  plan: PlanRef;
  onChange: (next: Partial<PlanRef>) => void;
  /** Lets the screen's footer open the attach sheet (redesign: "Attach booking" lives in the footer). */
  pickOpen?: boolean;
  onPickChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ownPick, setOwnPick] = useState(false);
  const pick = pickOpen ?? ownPick;
  const setPick = (open: boolean) => (onPickChange ? onPickChange(open) : setOwnPick(open));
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
  }

  useEffect(() => {
    if (!pick || !token || bookings !== null) return;
    api<Booking[]>(`/bookings?travel_space_id=${plan.space}`, { token }).then(setBookings).catch(() => setBookings([]));
  }, [pick, token, bookings, plan.space]);

  const when = [plan.day ? prettyDay(plan.day) : null, plan.time].filter(Boolean).join(' · ');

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

  const showMap = () => router.push(`/map?space=${plan.space}&mode=itinerary` as never);

  if (booked) {
    return (
      <View style={styles.wrap}>
        <View style={[styles.banner, styles.bannerBooked]} accessibilityLabel={`Booked${when ? `, ${when}` : ''}`}>
          <SymbolView name="checkmark" size={13} tintColor={theme.mintInk} />
          <Text style={[styles.bannerText, styles.bannerTextBooked]}>Booked{when ? ` · ${when}` : ''}</Text>
        </View>
        {mine ? (
          <PressableScale accessibilityRole="button" accessibilityLabel="Open booking details" onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: mine.id } })} style={styles.option}>
            <View style={styles.cardHead}>
              <Text style={styles.eyebrow}>YOUR BOOKING · {mine.provider.toUpperCase()}</Text>
              <SymbolView name="lock" size={13} tintColor={theme.muted} />
            </View>
            <Text style={styles.optionTitle}>{[mine.location_label, mine.category].filter(Boolean).join(' · ')}</Text>
            <Muted>{[mine.category, mine.starts_at ? mine.starts_at.slice(0, 10) : null, mine.confirmation_reference ? `Ref ${mine.confirmation_reference}` : null].filter(Boolean).join(' · ')}</Muted>
            <Text style={styles.link}>Booking details ›</Text>
          </PressableScale>
        ) : null}
        {onPickChange ? null : <Button label="Show on map" variant="secondary" size="md" onPress={showMap} />}
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <View style={[styles.banner, confirmed && styles.bannerConfirmed]}>
        <Text style={[styles.bannerText, confirmed && styles.bannerTextOn]}>
          {confirmed ? 'Confirmed' : 'Planned'}{when ? ` · ${when}` : ''} · Not booked
        </Text>
      </View>
      <View style={styles.row}>
        <Button label={confirmed ? 'Confirmed ✓' : 'Confirm'} size="md" variant={confirmed ? 'secondary' : 'primary'} onPress={toggle} busy={busy} />
        {onPickChange ? null : <Button label="Confirm booking" size="md" variant="secondary" onPress={openPick} />}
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
  banner: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.clay, paddingVertical: 6, paddingHorizontal: 10 },
  bannerConfirmed: { borderStyle: 'solid', borderColor: theme.moss, backgroundColor: theme.mossSoft },
  bannerBooked: { borderStyle: 'solid', borderColor: theme.mint, backgroundColor: theme.mint },
  bannerText: { color: theme.ink, fontWeight: '700', fontSize: 13 },
  bannerTextBooked: { color: theme.mintInk },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { color: theme.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  bannerTextOn: { color: theme.moss },
  option: { backgroundColor: theme.card, borderRadius: 18, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 2 },
  link: { color: theme.moss, fontWeight: '700', fontSize: 13, marginTop: 4 },
  optionTitle: { color: theme.ink, fontWeight: '700', fontSize: 15 },
}));
