/**
 * The trip calendar (Vyago redesign v1): the Calendar shortcut on the trip space opens this page directly.
 * Each night is coloured by where you sleep, with dots for plans; tapping a day opens the itinerary at it.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TripPageHeader } from '@/components/itinerary/parts';
import { useTrip } from '@/components/itinerary/useTrip';
import { SkeletonList } from '@/components/motion';
import { SpaceCalendar } from '@/components/SpaceCalendar';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { ErrorNote, theme } from '@/components/ui';
import { prettyDay } from '@/lib/dates';
import { tap } from '@/lib/haptics';
import { goBack } from '@/lib/nav';
import { useSession } from '@/lib/session';

export default function TripCalendarScreen() {
  useScheme();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = String(rawId);
  const { token } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const trip = useTrip(id, token);
  const { space, items, coverage, dayPlan } = trip;
  const dates = space?.start_date && space.end_date ? `${prettyDay(space.start_date)} – ${prettyDay(space.end_date)}` : '';
  const openItinerary = (day?: string) => {
    tap();
    router.push({ pathname: '/spaces/[id]/itinerary', params: day ? { id, day } : { id } } as never);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <TripPageHeader
        title="Calendar"
        sub={[space?.title, dates].filter(Boolean).join(' · ')}
        onBack={goBack}
        action={{ icon: 'list.bullet', label: 'Full itinerary', onPress: () => openItinerary() }}
      />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]}
        refreshControl={<RefreshControl refreshing={trip.refreshing} onRefresh={trip.load} tintColor={theme.muted} />}>
        <ErrorNote message={trip.error} />
        {!trip.loaded ? <SkeletonList count={3} /> : null}
        {trip.loaded && space?.start_date && space.end_date ? (
          <>
            <Text style={styles.hint}>Tap a day to open it in the itinerary.</Text>
            <SpaceCalendar
              start={space.start_date}
              end={space.end_date}
              items={items}
              coverage={coverage}
              stops={dayPlan?.stops ?? []}
              onPickDay={(day) => openItinerary(day)}
            />
          </>
        ) : null}
        {trip.loaded && !(space?.start_date && space.end_date) ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No dates yet</Text>
            <Text style={styles.emptyText}>Add start and end dates to this trip to see its calendar.</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: theme.paper },
  body: { paddingHorizontal: 16, paddingTop: 8, gap: 14 },
  hint: { ...text.detail, color: theme.muted },
  empty: { alignItems: 'center', gap: 8, backgroundColor: theme.card, borderRadius: radius.card, borderWidth: 1, borderColor: theme.line, padding: 24 },
  emptyTitle: { ...text.title, color: theme.ink },
  emptyText: { ...text.body, color: theme.muted, textAlign: 'center' },
}));
