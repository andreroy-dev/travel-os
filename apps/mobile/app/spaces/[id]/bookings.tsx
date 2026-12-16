/**
 * Every booking on one trip (Vyago redesign v1): the Bookings shortcut on the trip space opens this page
 * directly. Grouped by kind, each row shows what it is, when, the provider and reference, and whether it
 * is on the itinerary yet. Add booking and Import from Gmail live at the top (spec: "Add booking and
 * Import go under the More menu and the Bookings shortcut").
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RowChip, RowTile, StatusLabel, TripPageHeader, kindIcon } from '@/components/itinerary/parts';
import { useTrip } from '@/components/itinerary/useTrip';
import { PressableScale, SkeletonList } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { ErrorNote, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { bookingSections, isTravel, kindLabel } from '@/lib/bookingFields';
import { clock, localDay, prettyDay } from '@/lib/dates';
import { success, tap } from '@/lib/haptics';
import { goBack } from '@/lib/nav';
import { useSession } from '@/lib/session';
import type { Booking, IngestResult } from '@/lib/types';

function when(booking: Booking) {
  const startDay = booking.starts_at ? localDay(booking.starts_at, booking.timezone) : '';
  const endDay = booking.ends_at ? localDay(booking.ends_at, booking.end_timezone ?? booking.timezone) : '';
  const startTime = booking.starts_at && isTravel(booking.category) ? clock(booking.starts_at, booking.timezone) : '';
  if (startDay && endDay && endDay !== startDay) return `${prettyDay(startDay)} → ${prettyDay(endDay)}`;
  return [startDay ? prettyDay(startDay) : '', startTime].filter(Boolean).join(' · ');
}

export default function TripBookingsScreen() {
  useScheme();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = String(rawId);
  const { token } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const trip = useTrip(id, token);
  const { space, bookings, items } = trip;
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2400);
    return () => clearTimeout(timer);
  }, [notice]);

  const onItinerary = new Set(items.map((item) => item.booking_id).filter(Boolean));
  const sorted = [...bookings].sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''));
  const sections = bookingSections
    .map((section) => ({ ...section, rows: sorted.filter((b) => section.categories.includes(b.category)) }))
    .filter((section) => section.rows.length > 0);
  const dates = space?.start_date && space.end_date ? `${prettyDay(space.start_date)} – ${prettyDay(space.end_date)}` : '';

  async function syncMail() {
    if (!token) return;
    tap();
    setSyncing(true);
    trip.setError(null);
    try {
      const results = await api<IngestResult[]>(`/integrations/gmail/sync?travel_space_id=${id}`, { method: 'POST', token, body: {} });
      const filed = results.filter((r) => r.status === 'imported' && r.booking_id).length;
      await trip.load();
      if (filed === 0) trip.setError('No bookings from the past year matched these dates.');
      else {
        success();
        setNotice(filed === 1 ? 'Filed 1 booking.' : `Filed ${filed} bookings.`);
      }
    } catch (err) {
      trip.setError(err instanceof ApiError ? err.message : 'Gmail sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  const addBooking = () => {
    tap();
    router.push({ pathname: '/new-booking', params: { space: id } } as never);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <TripPageHeader
        title="Bookings"
        sub={[space?.title, dates].filter(Boolean).join(' · ')}
        onBack={goBack}
        action={{ icon: 'plus', label: 'Add booking', onPress: addBooking }}
      />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]}
        refreshControl={<RefreshControl refreshing={trip.refreshing} onRefresh={trip.load} tintColor={theme.muted} />}>
        <ErrorNote message={trip.error} />
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <View style={styles.actions}>
          <PressableScale accessibilityRole="button" onPress={addBooking} style={[styles.action, styles.actionMain]}>
            <SymbolView name="plus" size={16} tintColor={theme.onAccent} />
            <Text style={[styles.actionText, { color: theme.onAccent }]}>Add booking</Text>
          </PressableScale>
          {trip.gmail === 'connected' ? (
            <PressableScale accessibilityRole="button" onPress={() => void syncMail()} disabled={syncing} style={styles.action}>
              <SymbolView name="envelope" size={16} tintColor={theme.ink} />
              <Text style={styles.actionText}>{syncing ? 'Importing…' : 'Import from Gmail'}</Text>
            </PressableScale>
          ) : (
            <PressableScale accessibilityRole="button" onPress={() => router.push('/gmail' as never)} style={styles.action}>
              <SymbolView name="envelope" size={16} tintColor={theme.ink} />
              <Text style={styles.actionText}>Connect Gmail</Text>
            </PressableScale>
          )}
        </View>

        {!trip.loaded ? <SkeletonList count={4} /> : null}

        {trip.loaded && sections.length === 0 ? (
          <View style={styles.empty}>
            <SymbolView name="doc.text" size={28} tintColor={theme.muted} />
            <Text style={styles.emptyTitle}>No bookings on this trip yet</Text>
            <Text style={styles.emptyText}>Add one by hand, or import your confirmation emails and Vyago files them here.</Text>
          </View>
        ) : null}

        {sections.map((section) => (
          <View key={section.label} style={styles.section}>
            <Text style={styles.sectionLabel}>{`${section.label.toUpperCase()} · ${section.rows.length}`}</Text>
            <View style={styles.card}>
              {section.rows.map((booking, index) => {
                const cancelled = (booking.status ?? '').toLowerCase().includes('cancel');
                const detail = [isTravel(booking.category) ? kindLabel(booking.category) : null, booking.provider, booking.confirmation_reference ? `Ref ${booking.confirmation_reference}` : null]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <PressableScale
                    key={booking.id}
                    accessibilityLabel={`${booking.location_label || booking.provider}, ${when(booking)}`}
                    onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: booking.id } })}
                    style={[styles.row, index < section.rows.length - 1 && styles.rowLine]}>
                    <RowTile icon={kindIcon(booking.category)} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.rowTitle} numberOfLines={2}>{booking.location_label || booking.provider || 'Booking'}</Text>
                      <Text style={styles.rowWhen} numberOfLines={1}>{when(booking)}</Text>
                      {detail ? <Text style={styles.rowDetail} numberOfLines={1}>{detail}</Text> : null}
                      <View style={styles.chips}>
                        {cancelled ? <RowChip label="Cancelled" /> : <StatusLabel status="booked" />}
                        {!cancelled && !onItinerary.has(booking.id) ? <RowChip label="Not on itinerary" tone="coral" /> : null}
                        {booking.price_amount ? <RowChip label={`${booking.price_currency ? `${booking.price_currency} ` : ''}${booking.price_amount}`} /> : null}
                      </View>
                    </View>
                    <SymbolView name="chevron.right" size={12} tintColor={theme.muted} />
                  </PressableScale>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: theme.paper },
  body: { paddingHorizontal: 16, paddingTop: 8, gap: 18 },
  notice: { ...text.label, color: theme.mint },
  actions: { flexDirection: 'row', gap: 10 },
  action: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 46,
    borderRadius: radius.pill, borderWidth: 1, borderColor: theme.line2, backgroundColor: theme.card,
  },
  actionMain: { backgroundColor: theme.mint, borderColor: theme.mint },
  actionText: { ...text.label, color: theme.ink },
  section: { gap: 8 },
  sectionLabel: { ...text.eyebrow, color: theme.muted },
  card: { backgroundColor: theme.card, borderRadius: radius.card, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: theme.line },
  rowTitle: { ...text.row, color: theme.ink },
  rowWhen: { ...text.detail, fontWeight: '700', color: theme.ink },
  rowDetail: { ...text.detail, color: theme.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 3 },
  empty: { alignItems: 'center', gap: 8, backgroundColor: theme.card, borderRadius: radius.card, borderWidth: 1, borderColor: theme.line, padding: 24 },
  emptyTitle: { ...text.title, color: theme.ink, textAlign: 'center' },
  emptyText: { ...text.body, color: theme.muted, textAlign: 'center' },
}));
