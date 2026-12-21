import { goBack } from '@/lib/nav';
import * as Location from 'expo-location';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DayMap } from '@/components/itinerary/DayMap';
import { PressableScale } from '@/components/motion';
import { type MapPoint, pinColor, TripMap, type TripMapHandle } from '@/components/TripMap';
import { Button, ErrorNote, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { openDirections } from '@/lib/directions';
import { tap } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { mapMode, mapPointsPath, missedLabel, pinSubtitle } from '@/lib/tripMap';
import type { TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type Unlocated = { id: string; kind: string; title: string; query: string; lookup?: boolean; day?: number | null };

const filters = [
  ['all', 'Everything'],
  ['booking', 'Itinerary'],
  ['place', 'Saved'],
  ['photo', 'Photos'],
] as const;

const kindLabel: Record<string, string> = { booking: 'Booking', item: 'Itinerary', place: 'Saved place', photo: 'Photo' };

/** `?space=&day=` opens one day of a trip; otherwise the map of everything on the trip. */
export default function MapScreen() {
  const { space, day } = useLocalSearchParams<{ space?: string; day?: string }>();
  return space && day ? <DayMap spaceId={space} day={day} /> : <TripMapScreen />;
}

function TripMapScreen() {
  useScheme();
  const { space, mode: modeParam } = useLocalSearchParams<{ space?: string; mode?: string }>();
  const itineraryOnly = mapMode(space, modeParam) === 'itinerary' && Boolean(space);
  const { token } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const map = useRef<TripMapHandle>(null);
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [spaceId, setSpaceId] = useState<string | null>(space ?? null);
  const [points, setPoints] = useState<MapPoint[]>([]);
  const [unlocated, setUnlocated] = useState<Unlocated[]>([]);
  const [filter, setFilter] = useState<(typeof filters)[number][0]>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pinning, setPinning] = useState<string | null>(null);
  const [centre, setCentre] = useState<{ latitude: number; longitude: number } | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    const trips = (await api<TravelSpace[]>('/travel-spaces', { token })).filter((trip) => trip.status !== 'archived');
    setSpaces(trips);
    // Opened from a trip: that trip, nothing else. Opened on its own: the first trip with a picker.
    const chosen = itineraryOnly ? space ?? null : spaceId && trips.some((trip) => trip.id === spaceId) ? spaceId : trips[0]?.id ?? null;
    setSpaceId(chosen);
    const data = await api<{ points: MapPoint[]; unlocated: Unlocated[] }>(
      mapPointsPath(chosen, itineraryOnly ? 'itinerary' : 'all'),
      { token },
    );
    setPoints(data.points);
    setUnlocated(data.unlocated ?? []);
    setError(null);
  }, [spaceId, token, itineraryOnly, space]);

  useFocusEffect(
    useCallback(() => {
      load().catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load the map.'));
    }, [load]),
  );

  // The map opens on the trip's main city, found on the phone (Apple's geocoder, free), as Discover does.
  const city = spaces.find((trip) => trip.id === spaceId)?.destination_name ?? null;
  useEffect(() => {
    setCentre(null);
    if (!city) return;
    let live = true;
    Location.geocodeAsync(city)
      .then((found) => live && found[0] && setCentre({ latitude: found[0].latitude, longitude: found[0].longitude }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [city]);

  /** Look up addresses on the phone and save the coordinates, so every module gets the pin. */
  async function pinAll(auto = false) {
    if (!token || unlocated.filter((item) => item.lookup !== false).length === 0) return;
    setError(null);
    try {
      if (Platform.OS === 'android') {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') {
          if (!auto) setError('Android needs location access to look up addresses. Nothing else uses it.');
          return;
        }
      }
      let found = 0;
      for (const item of unlocated.filter((entry) => entry.lookup !== false)) {
        setPinning(`Finding ${item.title}…`);
        const result = await Location.geocodeAsync(item.query).catch(() => []);
        const spot = result[0];
        if (!spot) continue;
        const body = { latitude: spot.latitude, longitude: spot.longitude };
        if (item.kind === 'booking') await api(`/bookings/${item.id}`, { method: 'PATCH', token, body });
        else if (item.kind === 'item') await api(`/itinerary-items/${item.id}/location`, { method: 'PATCH', token, body });
        else await api(`/saved-places/${item.id}/location`, { method: 'PATCH', token, body });
        found += 1;
      }
      await load();
      if (found === 0 && !auto) setError('None of those could be found from their address. Edit the address and try again.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not pin those on the map.');
    } finally {
      setPinning(null);
    }
  }

  // Opening the map pins whatever the itinerary has an address for but no coordinates yet, once per set of items.
  const tried = useRef('');
  useEffect(() => {
    const key = unlocated.map((item) => item.id).join(',');
    if (!key || tried.current === key || pinning) return;
    tried.current = key;
    void pinAll(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocated]);

  const visible = itineraryOnly ? points : points.filter((point) => filter === 'all' || point.kind === filter);
  const current = visible.find((point) => point.id === selected) ?? null;

  function choose(point: MapPoint) {
    tap();
    setSelected(point.id);
    map.current?.focus(point);
  }

  function directions(point: MapPoint) {
    void openDirections(point);
  }

  function open(point: MapPoint) {
    if (point.kind === 'booking') router.push({ pathname: '/bookings/[id]', params: { id: point.id } });
    else if (point.kind === 'item' && spaceId) router.push(`/spaces/${spaceId}`);
    else if (point.kind === 'photo' && spaceId) router.push({ pathname: '/memories/[id]', params: { id: spaceId } });
    else if (spaceId) router.push(`/spaces/${spaceId}`);
  }

  return (
    <View style={styles.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.mapArea}>
        <TripMap ref={map} points={visible} selected={selected} centre={centre} onSelect={(id) => setSelected(id)} />
        <View style={[styles.overlay, { paddingTop: insets.top + 8 }]}>
          <View style={styles.topRow}>
            <PressableScale onPress={() => goBack()} style={styles.round}>
              <Text style={styles.roundLabel}>‹</Text>
            </PressableScale>
            {itineraryOnly ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>{spaces.find((trip) => trip.id === spaceId)?.title ?? 'Itinerary'} · Itinerary</Text>
              </View>
            ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {spaces.map((trip) => (
                <PressableScale
                  key={trip.id}
                  onPress={() => {
                    setSelected(null);
                    setSpaceId(trip.id);
                  }}
                  style={[styles.chip, spaceId === trip.id && styles.chipDark]}>
                  <Text style={[styles.chipText, spaceId === trip.id && styles.chipTextOn]}>{trip.title}</Text>
                </PressableScale>
              ))}
            </ScrollView>
            )}
          </View>
          {itineraryOnly ? null : (
          <View style={styles.chips}>
            {filters.map(([value, label]) => (
              <PressableScale
                key={value}
                onPress={() => {
                  tap();
                  setFilter(value);
                }}
                style={[styles.chip, filter === value && styles.chipOn]}>
                <Text style={[styles.chipText, filter === value && styles.chipTextOn]}>{label}</Text>
              </PressableScale>
            ))}
          </View>
          )}
        </View>
      </View>

      <ScrollView style={styles.panel} contentContainerStyle={[styles.panelBody, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.handle} />
        <ErrorNote message={error} />
        {current ? (
          <View style={styles.selected}>
            <Text style={[styles.kind, { color: pinColor[current.kind] }]}>{kindLabel[current.kind] ?? current.kind}</Text>
            <Text style={styles.title}>{current.title}</Text>
            <Muted>{itineraryOnly ? pinSubtitle(current) : current.subtitle}</Muted>
            {current.address ? <Muted>{current.address}</Muted> : null}
            <View style={styles.actions}>
              <View style={{ flex: 1 }}>
                <Button label="Directions" onPress={() => directions(current)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="Open" tone="quiet" onPress={() => open(current)} />
              </View>
            </View>
          </View>
        ) : null}
        {unlocated.length > 0 ? (
          <View style={styles.pinCard}>
            <Text style={styles.title}>
              {itineraryOnly ? missedLabel(unlocated.length) : `${unlocated.length} ${unlocated.length === 1 ? 'item isn’t' : 'items aren’t'} on the map yet`}
            </Text>
            {itineraryOnly ? (
              unlocated.map((item) => (
                <Muted key={item.id}>
                  {item.day ? `Day ${item.day} · ` : ''}{item.title}{item.lookup === false ? ' (add an address)' : ''}
                </Muted>
              ))
            ) : (
              <Muted>{unlocated.slice(0, 3).map((item) => item.title).join(' · ')}{unlocated.length > 3 ? ' …' : ''}</Muted>
            )}
            {unlocated.some((item) => item.lookup !== false) ? (
              <Button label={pinning ?? 'Try finding them again'} onPress={() => pinAll()} busy={pinning !== null} />
            ) : null}
          </View>
        ) : null}
        <Text style={styles.section}>
          {visible.length} {visible.length === 1 ? 'pin' : 'pins'}
        </Text>
        {visible.length === 0 ? <Muted>Nothing with a location in this view yet.</Muted> : null}
        {visible.map((point) => (
          <PressableScale key={point.id} onPress={() => choose(point)} style={[styles.row, selected === point.id && styles.rowOn]}>
            {point.order != null ? (
              <View style={[styles.dot, styles.num]}>
                <Text style={styles.numText}>{point.order}</Text>
              </View>
            ) : (
              <View style={[styles.dot, { backgroundColor: pinColor[point.kind] ?? theme.moss }]} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{point.title}</Text>
              <Muted>{itineraryOnly ? pinSubtitle(point) : point.subtitle}</Muted>
            </View>
          </PressableScale>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = createStyles(() => ({
  page: { flex: 1, backgroundColor: theme.paper },
  mapArea: { height: '58%' },
  overlay: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 14, gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.card,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: theme.shadow,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  roundLabel: { fontSize: 24, color: theme.ink, lineHeight: 26 },
  chips: { flexDirection: 'row', gap: 6 },
  chip: {
    backgroundColor: theme.floating,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    shadowColor: theme.shadow,
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  chipOn: { backgroundColor: theme.moss },
  chipDark: { backgroundColor: theme.ink },
  chipText: { color: theme.ink, fontWeight: '700', fontSize: 13 },
  chipTextOn: { color: theme.onAccent },
  panel: { flex: 1, marginTop: -18, backgroundColor: theme.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  panelBody: { padding: 16, gap: 10 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: theme.line, marginBottom: 4 },
  selected: { backgroundColor: theme.card, borderRadius: 24, padding: 14, gap: 4 },
  kind: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  title: { color: theme.ink, fontSize: 17, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  pinCard: { backgroundColor: theme.coralSoft, borderRadius: 24, padding: 14, gap: 6 },
  section: { color: theme.muted, fontWeight: '700', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: 18, padding: 12 },
  rowOn: { borderWidth: 1.5, borderColor: theme.moss },
  dot: { width: 12, height: 12, borderRadius: 6 },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: theme.moss, alignItems: 'center', justifyContent: 'center' },
  numText: { color: theme.onAccent, fontWeight: '800', fontSize: 13 },
  rowTitle: { color: theme.ink, fontWeight: '600', fontSize: 15 },
}));
