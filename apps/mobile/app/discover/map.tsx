import { goBack } from '@/lib/nav';
import * as Location from 'expo-location';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PhotoCarousel, Stars } from '@/components/discover/parts';
import { StyledMap, type MapArea, type Pin, type StyledMapHandle } from '@/components/discover/StyledMap';
import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Empty, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { getStash, km, money, priceLine, putStash, sourceLabel, unitPrice, type Listing, type SearchOut } from '@/lib/discover';
import { useSession } from '@/lib/session';
import { appleEta } from '@/modules/apple-place-card';

type Point = { latitude: number; longitude: number };
type Eta = { icon: SFSymbol; label: string; value: string };

// City scooter speed for the estimate (Apple has no scooter routing): about 22 km/h door to door.
const SCOOTER_KMH = 22;

function minutes(seconds: number) {
  const m = Math.max(1, Math.round(seconds / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** B5 "View on map": every result with a location as a price pin, the picked one as a card with travel times. */
export default function DiscoverMapScreen() {
  useScheme();
  const { id, selected: first } = useLocalSearchParams<{ id: string; selected?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const data = getStash(id);
  const map = useRef<StyledMapHandle>(null);
  const { token } = useSession();
  // "Search this area" replaces the list's results with the stays inside the visible map.
  const [found, setFound] = useState<Listing[] | null>(null);
  const [area, setArea] = useState<MapArea | null>(null);
  const [areaBusy, setAreaBusy] = useState(false);
  const [areaNote, setAreaNote] = useState<string | null>(null);
  const listings = useMemo(() => (found ?? data?.listings ?? []).filter((l) => l.latitude != null && l.longitude != null), [data, found]);
  const query = (data?.query ?? null) as Record<string, unknown> | null;
  const canSearchArea = !!token && !!query && (query.category === 'stay' || data?.context?.tab === 'stay');
  // Nothing is picked from the list's "View on map"; a stay's own "View on map" opens on that stay.
  const [selected, setSelected] = useState<string | null>(first ?? null);
  const [from, setFrom] = useState<{ point: Point; label: string } | null>(data?.context?.centre ? { point: data.context.centre, label: 'from the centre' } : null);
  const [etasFor, setEtasFor] = useState<{ key: string; rows: Eta[] }>({ key: '', rows: [] });

  const item = listings.find((l) => l.external_id === selected) ?? null;
  const pins: Pin[] = listings.map((l) => {
    const unit = unitPrice(l);
    return { id: l.external_id, label: unit != null ? money(unit, l.price_currency) : (l.rating ? `★ ${(l.rating > 5 ? l.rating / 2 : l.rating).toFixed(1)}` : '•'), latitude: l.latitude!, longitude: l.longitude! };
  });

  // Travel times start from where you are when location is already allowed, else from the city centre.
  useEffect(() => {
    let live = true;
    Location.getForegroundPermissionsAsync()
      .then(async (permission) => {
        if (!permission.granted) return;
        const here = await Location.getLastKnownPositionAsync();
        if (live && here) setFrom({ point: { latitude: here.coords.latitude, longitude: here.coords.longitude }, label: 'from you' });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const lat = item?.latitude;
  const lng = item?.longitude;
  useEffect(() => {
    if (lat == null || lng == null || !from) return;
    let live = true;
    const to = { latitude: lat, longitude: lng };
    const straight = km(from.point, to);
    Promise.all([appleEta(from.point, to, 'walking'), appleEta(from.point, to, 'automobile')]).then(([walk, drive]) => {
      if (!live) return;
      // Without Apple's answer, road distance is roughly 1.3 times the straight line.
      const roadKm = drive ? drive.meters / 1000 : straight * 1.3;
      const rows: Eta[] = [];
      rows.push({ icon: 'figure.walk', label: 'Walk', value: walk ? minutes(walk.seconds) : `~${minutes(((straight * 1.3) / 4.8) * 3600)}` });
      rows.push({ icon: 'scooter', label: 'Scooter', value: `~${minutes((roadKm / SCOOTER_KMH) * 3600)}` });
      rows.push({ icon: 'car', label: 'Drive', value: drive ? minutes(drive.seconds) : `~${minutes((roadKm / 30) * 3600)}` });
      setEtasFor({ key: `${lat},${lng}`, rows });
    });
    return () => {
      live = false;
    };
  }, [lat, lng, from]);

  const etas = etasFor.key === `${lat},${lng}` ? etasFor.rows : [];

  // Opened from a stay: after the map fits every pin, zoom to that stay. Closing it shows every pin again.
  useEffect(() => {
    if (!first) return;
    const timer = setTimeout(() => {
      const l = listings.find((x) => x.external_id === first);
      if (l) map.current?.focus({ id: l.external_id, label: '', latitude: l.latitude!, longitude: l.longitude! }, false);
    }, 900);
    return () => clearTimeout(timer);
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pick(pinId: string) {
    setSelected(pinId);
    const pin = pins.find((p) => p.id === pinId);
    if (pin) map.current?.focus(pin);
  }

  function unpick() {
    if (!selected) return;
    setSelected(null);
    map.current?.release();
  }

  function onArea(next: MapArea, byUser: boolean) {
    if (byUser) {
      setArea(next);
      setAreaNote(null);
    }
  }

  async function searchArea() {
    if (!area || !query || !token) return;
    // The radius reaches the nearer edge of the visible map, so results stay on screen.
    const halfHeightKm = (area.latitudeDelta * 111) / 2;
    const halfWidthKm = (area.longitudeDelta * 111 * Math.cos((area.latitude * Math.PI) / 180)) / 2;
    const radius = Math.round(Math.max(0.5, Math.min(halfHeightKm, halfWidthKm)) * 1000);
    const prefs = (query.preferences ?? {}) as Record<string, unknown>;
    const qs = new URLSearchParams({
      q: String(query.query ?? ''), category: 'stay', guests: String(query.guests ?? 1), rooms: String(query.rooms ?? 1),
      latitude: area.latitude.toFixed(5), longitude: area.longitude.toFixed(5), radius: String(radius),
    });
    if (query.start_date) qs.set('start', String(query.start_date));
    if (query.end_date) qs.set('end', String(query.end_date));
    if (prefs.currency) qs.set('currency', String(prefs.currency));
    setAreaBusy(true);
    try {
      const out = await api<SearchOut>(`/inventory/search?${qs}`, { token });
      const stays = out.listings.map((l) => ({ ...l, kind: 'stay' as const, category: l.category ?? 'stay' }));
      const placed = stays.filter((l) => l.latitude != null && l.longitude != null);
      if (!placed.length) {
        setAreaNote(query.start_date ? 'No stays with prices in this area. Try zooming out.' : 'Pick dates first to search an area.');
      } else {
        setFound(stays);
        setSelected(null);
        setAreaNote(null);
      }
      setArea(null);
    } catch (err) {
      setAreaNote(err instanceof ApiError ? err.message : 'Could not search this area.');
    } finally {
      setAreaBusy(false);
    }
  }

  function openDetail(listing: Listing) {
    const next = putStash({ ...data, listings: found ?? data?.listings, listing });
    router.push({ pathname: '/discover/listing', params: { id: next } });
  }

  function directions(listing: Listing) {
    // Apple Maps directions; the app is left for turn-by-turn.
    void Linking.openURL(`maps://?daddr=${listing.latitude},${listing.longitude}&q=${encodeURIComponent(listing.name)}`);
  }

  function google(listing: Listing) {
    const qs = new URLSearchParams({ api: '1', query: `${listing.name} ${listing.latitude},${listing.longitude}` });
    void Linking.openURL(`https://www.google.com/maps/search/?${qs}`);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.surface }}>
      {listings.length ? (
        <StyledMap ref={map} pins={pins} selected={selected} onSelect={pick} bottomInset={item ? 260 : 40} onArea={onArea} onMapPress={unpick} />
      ) : (
        <View style={{ padding: 20, paddingTop: insets.top + 70 }}>
          <Empty icon="map" title="No locations to show" body="These results did not come with a location." />
        </View>
      )}

      <View style={[styles.top, { top: insets.top + 8 }]} pointerEvents="box-none">
        <Pressable onPress={() => goBack()} style={styles.round} accessibilityRole="button" accessibilityLabel="Back to the list" hitSlop={8}>
          <SymbolView name="chevron.left" size={17} tintColor={theme.ink} />
        </Pressable>
        {data?.context ? (
          <View style={styles.chip}>
            <Text style={styles.chipTitle} numberOfLines={1}>
              {data.context.place}
            </Text>
            <Text style={styles.chipBody} numberOfLines={1}>
              {listings.length} on the map{found ? ' · this area' : ''} · {data.context.dates}
            </Text>
          </View>
        ) : null}
      </View>

      {canSearchArea && (area || areaBusy || areaNote) ? (
        <View style={[styles.areaRow, { top: insets.top + 62 }]} pointerEvents="box-none">
          {areaNote && !area && !areaBusy ? (
            <View style={styles.areaPill}>
              <Text style={styles.areaText}>{areaNote}</Text>
            </View>
          ) : (
            <PressableScale onPress={() => void searchArea()} disabled={areaBusy} style={styles.areaPill} accessibilityRole="button" accessibilityLabel="Search stays in this area">
              {areaBusy ? <ActivityIndicator size="small" color={theme.moss} /> : <SymbolView name="magnifyingglass" size={13} tintColor={theme.moss} />}
              <Text style={styles.areaText}>{areaBusy ? 'Searching this area…' : 'Search this area'}</Text>
            </PressableScale>
          )}
        </View>
      ) : null}

      {item ? (
        <View style={[styles.card, { bottom: insets.bottom + 12 }]}>
          <Pressable onPress={unpick} style={styles.close} accessibilityRole="button" accessibilityLabel="Close this stay and browse the map" hitSlop={10}>
            <SymbolView name="xmark" size={12} weight="bold" tintColor={theme.ink} />
          </Pressable>
          <PressableScale onPress={() => openDetail(item)} style={styles.cardTop} accessibilityRole="button" accessibilityLabel={`${item.name}. Open details`}>
            <View style={{ width: 92 }}>
              <PhotoCarousel images={(item.images ?? []).slice(0, 1)} height={92} radius={14} />
            </View>
            <View style={{ flex: 1, gap: 3, paddingRight: 26 }}>
              <Text style={styles.name} numberOfLines={2}>
                {item.name}
              </Text>
              <Stars item={item} />
              <Text style={styles.price} numberOfLines={1}>
                {priceLine(item) ?? 'Price on the provider'}
                {sourceLabel(item) ? <Text style={styles.muted}> · {sourceLabel(item)}</Text> : null}
              </Text>
            </View>
          </PressableScale>
          {etas.length ? (
            <View style={styles.etas} accessibilityLabel={`Travel times ${from?.label}`}>
              {etas.map((eta) => (
                <View key={eta.label} style={styles.eta}>
                  <SymbolView name={eta.icon} size={14} tintColor={theme.moss} />
                  <Text style={styles.etaValue}>{eta.value}</Text>
                </View>
              ))}
              <Text style={styles.muted}>{from?.label}</Text>
            </View>
          ) : null}
          <View style={styles.actions}>
            <Button label="Directions" icon="arrow.triangle.turn.up.right.diamond" size="sm" onPress={() => directions(item)} />
            <Button label="Open on Google Maps" variant="secondary" size="sm" onPress={() => google(item)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = createStyles(() => ({
  top: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: theme.floating, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.line },
  chip: { flex: 1, backgroundColor: theme.floating, borderRadius: 18, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 14, paddingVertical: 7 },
  chipTitle: { color: theme.ink, fontWeight: '800', fontSize: 15 },
  chipBody: { color: theme.muted, fontSize: 12 },
  card: { position: 'absolute', left: 12, right: 12, backgroundColor: theme.floating, borderRadius: 22, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 10 },
  cardTop: { flexDirection: 'row', gap: 12 },
  name: { color: theme.ink, fontWeight: '800', fontSize: 16 },
  price: { color: theme.ink, fontWeight: '700', fontSize: 14 },
  muted: { color: theme.muted, fontSize: 12, fontWeight: '400' },
  etas: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  eta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  etaValue: { color: theme.ink, fontWeight: '700', fontSize: 13 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  close: {
    position: 'absolute', top: 10, right: 10, zIndex: 2, width: 28, height: 28, borderRadius: 14,
    backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center',
  },
  areaRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  areaPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.floating, borderRadius: 999, borderWidth: 1, borderColor: theme.line,
    paddingHorizontal: 16, paddingVertical: 9, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 },
  },
  areaText: { color: theme.ink, fontWeight: '800', fontSize: 14 },
}));
