/** Full-screen map of one day of a trip (board 12.4): the day's stops in order, with a card for each. */
import { SymbolView } from 'expo-symbols';
import { Stack, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { stopPoints, useNow } from '@/components/itinerary/PhaseDuring';
import { Segments } from '@/components/itinerary/Segments';
import { useTrip } from '@/components/itinerary/useTrip';
import { PressableScale } from '@/components/motion';
import { TripMap, type TripMapHandle } from '@/components/TripMap';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { ErrorNote, Muted, theme } from '@/components/ui';
import { addDays, deviceZone, prettyDay } from '@/lib/dates';
import { directionsUrl, openDirections } from '@/lib/directions';
import { tap } from '@/lib/haptics';
import { goBack } from '@/lib/nav';
import { useSession } from '@/lib/session';
import { phaseAt, todayPlan, zoneOn, type Stop } from '@/lib/tripPhase';

type Scope = 'day' | 'next' | 'city';

const PANEL = 232;

export function DayMap({ spaceId, day }: { spaceId: string; day: string }) {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { space, items, bookingById, cityByDate, loaded, error } = useTrip(spaceId, token);
  const now = useNow();
  const map = useRef<TripMapHandle>(null);
  const [scope, setScope] = useState<Scope>('day');
  const [selected, setSelected] = useState<string | null>(null);
  // Bumped to put every stop back on screen: the map fits its points when it mounts.
  const [fit, setFit] = useState(0);

  const today = space ? phaseAt(space, now, deviceZone()).today : null;
  const next = addDays(day, 1);
  const city = cityByDate.get(day)?.city || space?.destination_name || null;
  const nameOf = (date: string) => (date === today ? 'Today' : today && date === addDays(today, 1) ? 'Tomorrow' : prettyDay(date));

  const stops = useMemo<Stop[]>(() => {
    const stopsOn = (d: string) => todayPlan(items, bookingById, d, now, zoneOn(space, items, d, deviceZone())).stops;
    if (scope !== 'city') return stopsOn(scope === 'day' ? day : next);
    const dates = [...new Set(items.map((i) => i.starts_on).filter((d): d is string => Boolean(d)))]
      .filter((d) => (cityByDate.get(d)?.city || space?.destination_name || null) === city)
      .sort();
    return dates.flatMap(stopsOn);
  }, [scope, items, bookingById, cityByDate, space, city, day, next, now]);

  const points = useMemo(() => stopPoints(stops), [stops]);
  const orderOf = new Map(points.map((p) => [p.id, p.order]));
  const last = space?.end_date;
  const options = [
    { value: 'day' as const, label: nameOf(day) },
    ...(!last || next <= last ? [{ value: 'next' as const, label: nameOf(next) }] : []),
    { value: 'city' as const, label: city ? `All ${city}` : 'Whole trip' },
  ];
  const where = scope === 'city' ? (city ? `in ${city}` : 'on this trip') : nameOf(scope === 'day' ? day : next).replace(/^T/, 't');
  const heading = `${stops.length} ${stops.length === 1 ? 'stop' : 'stops'} ${/^\d/.test(where) ? `on ${where}` : where}`;

  function choose(id: string) {
    const point = points.find((p) => p.id === id);
    setSelected(id);
    if (point) map.current?.focus(point);
  }

  return (
    <View style={styles.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <TripMap key={`${scope}:${fit}`} ref={map} points={points} selected={selected} onSelect={choose} bottomInset={PANEL + insets.bottom} />
      <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <PressableScale onPress={goBack} hitSlop={6} accessibilityRole="button" accessibilityLabel="Back" style={styles.round}>
          <SymbolView name="chevron.left" size={17} tintColor={theme.ink} fallback={<Text style={styles.glyph}>‹</Text>} />
        </PressableScale>
        <Segments
          options={options}
          value={scope}
          onChange={(value) => {
            setScope(value);
            setSelected(null);
          }}
          style={styles.segments}
        />
        <PressableScale
          onPress={() => {
            tap();
            setSelected(null);
            setFit((n) => n + 1);
          }}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Show every stop"
          style={styles.round}>
          <SymbolView name="scope" size={18} tintColor={theme.ink} fallback={<Text style={styles.glyph}>◎</Text>} />
        </PressableScale>
      </View>
      <View style={[styles.panel, { paddingBottom: insets.bottom + 14 }]}>
        <View style={styles.handle} />
        <View style={styles.inset}>
          <Text style={styles.heading} accessibilityRole="header">
            {loaded ? heading : 'Loading stops'}
          </Text>
          <ErrorNote message={error} />
          {loaded && !stops.length ? <Muted>Nothing is planned here yet.</Muted> : null}
        </View>
        {stops.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
            {stops.map((stop) => {
              const order = orderOf.get(stop.item.id);
              const target = { title: stop.item.title, latitude: stop.item.latitude, longitude: stop.item.longitude, address: stop.item.location_label };
              const current = stop.state === 'now';
              const when = [current ? 'Now' : null, scope === 'city' && stop.item.starts_on ? prettyDay(stop.item.starts_on) : null, stop.time || null].filter(Boolean).join(' · ') || 'Any time';
              return (
                <View key={stop.item.id} style={[styles.card, selected === stop.item.id && { borderColor: theme.mint }, current && { borderColor: theme.clay }, stop.state === 'done' && { opacity: 0.6 }]}>
                  <PressableScale
                    onPress={() => {
                      tap();
                      if (order) choose(stop.item.id);
                      else if (stop.item.booking_id) router.push({ pathname: '/bookings/[id]', params: { id: stop.item.booking_id } });
                    }}
                    disabled={!order && !stop.item.booking_id}
                    accessibilityRole="button"
                    accessibilityLabel={`${order ? `Stop ${order}, ` : ''}${stop.item.title}, ${when}${order ? '' : ', not on the map'}`}
                    style={{ gap: 6 }}>
                    <View style={styles.cardHead}>
                      <View style={[styles.number, { backgroundColor: current ? theme.clay : theme.mint }]}>
                        <Text style={[styles.numberText, { color: current ? theme.coralInk : theme.mintInk }]}>{order ?? '–'}</Text>
                      </View>
                      <Text style={[styles.when, current && { color: theme.clayDeep }]} numberOfLines={1}>
                        {when}
                      </Text>
                    </View>
                    <Text style={styles.title} numberOfLines={2}>
                      {stop.item.title}
                    </Text>
                  </PressableScale>
                  {directionsUrl(target) ? (
                    <PressableScale onPress={() => void openDirections(target)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Directions to ${stop.item.title}`} style={[styles.go, current && { backgroundColor: theme.mint }]}>
                      <SymbolView name="figure.walk" size={14} tintColor={current ? theme.mintInk : theme.ink} />
                      <Text style={[styles.goText, current && { color: theme.mintInk }]}>Directions</Text>
                    </PressableScale>
                  ) : (
                    <Text style={styles.off}>No address yet</Text>
                  )}
                </View>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  page: { flex: 1, backgroundColor: theme.paper },
  top: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  glyph: { fontSize: 20, color: theme.ink },
  segments: { flex: 1, backgroundColor: theme.surface2 },
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: 130, backgroundColor: theme.paper, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 10, gap: 12 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: theme.line },
  inset: { paddingHorizontal: 16, gap: 6 },
  heading: { ...text.section, color: theme.ink },
  cards: { paddingHorizontal: 16, gap: 10 },
  card: { width: 176, justifyContent: 'space-between', gap: 10, padding: 12, borderRadius: radius.card, borderWidth: 1.5, borderColor: theme.line, backgroundColor: theme.card },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  number: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  numberText: { ...text.label },
  when: { ...text.label, flex: 1, color: theme.muted },
  title: { ...text.row, color: theme.ink },
  go: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: theme.surface2 },
  goText: { ...text.label, color: theme.ink },
  off: { ...text.label, color: theme.muted },
}));
