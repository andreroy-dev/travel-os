import * as Location from 'expo-location';
import { SymbolView } from 'expo-symbols';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Dropdown } from '@/components/Dropdown';
import {
  FlightResult,
  OfflineResults,
  ProviderErrorBanner,
  ResultCard,
  ResultSkeleton,
} from '@/components/discover/parts';
import { CABINS, DEFAULT_PARTY, FilterSheet, PartySheet, SortSheet, type Party } from '@/components/discover/sheets';
import { FloatingToast, PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Chip, Empty, ErrorNote, IconButton, Muted, Screen, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { loadCached } from '@/lib/cache';
import { useCurrentTrip } from '@/lib/currentTrip';
import { SlowSearch, useSlow } from '@/components/discover/SlowSearch';
import { addDays, prettyDay } from '@/lib/dates';
import {
  NO_FILTERS,
  TABS,
  applyFilters,
  distanceTo,
  filterCount,
  listingKey,
  providerLabel,
  putStash,
  savedCategory,
  sortListings,
  sortsFor,
  tabOf,
  type Filters,
  type Listing,
  type ProviderCard,
  type SearchOut,
  type SortKey,
  type TabKey,
} from '@/lib/discover';
import { useOnline } from '@/lib/online';
import { useSession } from '@/lib/session';
import { bookableDates, tripTargets, type SearchTarget } from '@/lib/tripTargets';
import type { StayCoverage, TravelSpace, TripCity, TripDays, TripStop } from '@/lib/types';

type SavedListing = { id: string; name: string; url: string; category: string; travel_space_id: string | null; notes: string | null; city?: string | null };
type GapRow = { space: string; spaceId: string; start: string; end: string; nights: number };
type Results = {
  live: Listing[];
  cards: (ProviderCard & { target: string })[];
  failed: Record<string, string>;
  queries: Record<string, Record<string, unknown> | null>;
  searchedAt: string;
};
const EMPTY: Results = { live: [], cards: [], failed: {}, queries: {}, searchedAt: '' };

export default function DiscoverScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const online = useOnline();
  const [gaps, setGaps] = useState<GapRow[]>([]);
  const [saved, setSaved] = useState<SavedListing[]>([]);
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [origin, setOrigin] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  // The account's home currency; undefined until Settings are read, so the first search is already in it.
  const [homeCurrency, setHomeCurrency] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // What is searched.
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<TabKey>('stay');
  // A link from an alert ("Find flights") opens on that tab.
  useEffect(() => {
    if (params.tab && ['flight', 'stay', 'food', 'activity'].includes(params.tab)) setTab(params.tab as TabKey);
  }, [params.tab]);
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [party, setParty] = useState<Party>(DEFAULT_PARTY);
  // null follows the next trip; '' searches anywhere (typed places only).
  const [tripId, setTripId] = useCurrentTrip();
  const [cityKey, setCityKey] = useState('');
  const [stopsFor, setStopsFor] = useState<{ key: string; stops: TripStop[] }>({ key: '', stops: [] });
  // How results are shown. Sorting and filtering run on the phone.
  const [sort, setSort] = useState<SortKey>('best');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [results, setResults] = useState<Results>(EMPTY);
  const [fromCache, setFromCache] = useState(false);
  const [searching, setSearching] = useState(false);
  // A search that runs past a second swaps the dimmed results for a loading screen.
  const slow = useSlow(searching);
  const [retry, setRetry] = useState(0);
  const [dismissed, setDismissed] = useState('');
  const [centres, setCentres] = useState<Record<string, { latitude: number; longitude: number }>>({});
  // Sheets.
  const [sheet, setSheet] = useState<'party' | 'sort' | 'filter' | 'gaps' | 'saved' | null>(null);
  // The tab the results on screen belong to. Until a new tab's search lands, the old results are hidden.
  const [shownTab, setShownTab] = useState<TabKey>(tab);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [all, listings] = await Promise.all([
        loadCached(`discover:spaces:${token}`, () => api<TravelSpace[]>('/travel-spaces', { token })),
        loadCached(`discover:saved:${token}`, () => api<SavedListing[]>('/saved-listings', { token })),
      ]);
      setSpaces(all.filter((space) => space.status !== 'archived'));
      setSaved(listings);
      api<{ nearest_airport: string | null; home_country: string | null; home_currency: string | null }>('/preferences', { token })
        .then((p) => {
          setOrigin(p.nearest_airport);
          setCountry(p.home_country);
          setHomeCurrency(p.home_currency ?? '');
        })
        .catch(() => setHomeCurrency((c) => c ?? ''));
      const dated = all.filter((space) => space.start_date && space.end_date && space.status !== 'archived');
      const coverage = await Promise.all(dated.map((space) => api<StayCoverage>(`/travel-spaces/${space.id}/coverage`, { token }).catch(() => null)));
      const rows: GapRow[] = [];
      dated.forEach((space, index) => {
        for (const gap of coverage[index]?.gaps ?? []) rows.push({ space: space.title, spaceId: space.id, start: gap.start, end: gap.end, nights: gap.nights });
      });
      setGaps(rows);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load Discover.');
    }
  }, [token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  // Discover searches one trip at a time: the next one unless another is picked.
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = spaces
    .filter((space) => space.destination_name && (!space.end_date || space.end_date >= today))
    .sort((a, b) => (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999'));
  const trip = tripId === '' ? null : ((tripId ? upcoming.find((space) => space.id === tripId) : null) ?? upcoming[0] ?? null);
  const tripKey = trip ? `${trip.id}:${trip.start_date}:${trip.end_date}` : '';
  // The trip is shared with Home: a change from either screen starts with all cities and the trip's dates.
  const lastTrip = useRef<string | null | undefined>(undefined);
  const keepDates = useRef(false);
  useEffect(() => {
    const id = trip?.id ?? '';
    if (lastTrip.current !== undefined && lastTrip.current !== id) {
      setCityKey('');
      if (!keepDates.current) setParty((p) => ({ ...p, start: null, end: null }));
    }
    keepDates.current = false;
    lastTrip.current = id;
  }, [trip?.id]);
  // Travellers follow the trip: the owner plus everyone joined or invited, so a solo trip searches for one.
  const tripTravellers = trip?.travellers;
  useEffect(() => {
    if (tripTravellers) setParty((p) => (p.guests === tripTravellers ? p : { ...p, guests: tripTravellers }));
  }, [trip?.id, tripTravellers]);
  useEffect(() => {
    if (!token || !trip?.id) return;
    let live = true;
    // The day plan needs trip dates; the saved cities do not, so a trip with cities but no dates yet still lists them.
    const fromCities = () =>
      api<TripCity[]>(`/travel-spaces/${trip.id}/cities`, { token }).then((all) => {
        const seen = new Set<string>();
        return all
          .filter((c) => !seen.has(c.name.toLowerCase()) && seen.add(c.name.toLowerCase()))
          .map<TripStop>((c) => ({ name: c.name, country_code: c.country_code, source: c.source, city_id: c.id, arrive_on: c.arrive_on, leave_on: c.leave_on, nights: c.nights ?? null }));
      });
    const load = trip.start_date && trip.end_date ? api<TripDays>(`/travel-spaces/${trip.id}/days`, { token }).then((plan) => plan.stops ?? []) : Promise.resolve<TripStop[]>([]);
    load
      .then((found) => (found.length ? found : fromCities()))
      .then((found) => live && setStopsFor({ key: tripKey, stops: found }))
      .catch(() => {});
    return () => {
      live = false;
    };
    // tripKey stands in for the trip, so a reload with the same dates does not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, tripKey]);
  const stops = stopsFor.key === tripKey ? stopsFor.stops : [];
  const tripGaps = trip ? gaps.filter((gap) => gap.spaceId === trip.id) : [];
  const cities = trip ? tripTargets(trip, stops, tripGaps, today) : [];
  // Opening a trip starts on its first city; "All cities" is a choice, not the default.
  const activeKey = cityKey === 'all' ? 'all' : cities.some((city) => city.key === cityKey) ? cityKey : (cities[0]?.key ?? 'all');
  const picked = activeKey === 'all' ? cities.slice(0, 4) : cities.filter((city) => city.key === activeKey);
  const typed = query.trim();
  const tripDates = picked[0]?.start ? { start: picked[0].start, end: picked[0].end } : trip ? bookableDates(trip.start_date, trip.end_date, today) : null;
  // Dates picked in the dates sheet replace the trip's for every city searched.
  const baseTargets: SearchTarget[] = typed
    ? [{ key: 'typed', place: typed, country: null, label: typed, start: tripDates?.start ?? null, end: tripDates?.end ?? null }]
    : picked;
  const targets = party.start ? baseTargets.map((t) => ({ ...t, start: party.start, end: party.end })) : baseTargets;
  const targetsKey = JSON.stringify(targets);
  const info = tabOf(tab);
  const flight = tab === 'flight';
  const liveFlights = !flight || party.cabin === 'economy';
  const searchable = homeCurrency !== undefined && targets.length > 0 && (!flight || !!origin) && (tab !== 'ground' || !!from.trim() || !!country);
  const searchKey = `${tab}|${targetsKey}|${party.guests}|${party.rooms}|${party.tripType}|${origin}|${country}|${from}|${homeCurrency}|${retry}`;

  useEffect(() => {
    if (!token || !searchable) return;
    const timer = setTimeout(async () => {
      setSearching(true);
      const one = async (target: SearchTarget) => {
        const kind = info.kind;
        const q = kind === 'stay' || kind === 'flight' || kind === 'ground' ? target.place : info.term ? `${info.term} in ${target.label}` : target.label;
        const qs = new URLSearchParams({ q, category: kind, guests: String(party.guests), rooms: String(party.rooms) });
        if (homeCurrency) qs.set('currency', homeCurrency);
        if (kind === 'ground') {
          if (from.trim()) qs.set('origin', from.trim());
          if (country) qs.set('country', country);
        } else {
          if (kind === 'flight' && origin) qs.set('origin', origin);
          // The country tells "Goa" (India) from GOA (Genoa) when flights are looked up.
          if (target.country) qs.set('country', target.country);
        }
        if (target.start) qs.set('start', target.start);
        // One-way flights leave the end date out; Aviasales then searches one way.
        if (target.end && !(kind === 'flight' && party.tripType === 'one_way')) qs.set('end', target.end);
        const out = await api<SearchOut>(`/inventory/search?${qs}`, { token });
        return { target: target.key, kind, out };
      };
      // Flights and trains go to the first city picked; everything else searches every city.
      const jobs = info.kind === 'flight' || info.kind === 'ground' ? targets.slice(0, 1) : targets;
      try {
        // The last good answer for this search is kept on the phone, for offline (B11).
        const next = await loadCached<Results>(`discover:results:${searchKey.replace(/\|\d+$/, '')}`, async () => {
          const settled = await Promise.allSettled(jobs.map(one));
          if (settled.every((r) => r.status === 'rejected')) throw (settled[0] as PromiseRejectedResult).reason;
          const out: Results = { live: [], cards: [], failed: {}, queries: {}, searchedAt: new Date().toISOString() };
          for (const result of settled) {
            if (result.status !== 'fulfilled') continue;
            const { target, kind, out: found } = result.value;
            out.live.push(...found.listings.map((item) => ({ ...item, kind, category: item.category ?? kind, target })));
            for (const card of found.cards) {
              if (!out.cards.some((c) => c.provider_id === card.provider_id && c.target === target)) out.cards.push({ ...card, target });
            }
            Object.assign(out.failed, found.errors ?? {});
            out.queries[target] = found.query ?? null;
          }
          return out;
        });
        setResults(next);
        setShownTab(tab);
        setFromCache(Date.now() - new Date(next.searchedAt).getTime() > 60_000);
        setError(null);
      } catch (err) {
        setResults(EMPTY);
        setShownTab(tab);
        setError(err instanceof ApiError ? err.message : online ? 'Could not search right now.' : null);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
    // searchKey stands in for everything the search reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, searchKey, searchable]);

  // "Closest" measures from each city's centre, found on the phone (Apple's geocoder, free).
  const labels = targets.map((t) => t.label).join('|');
  useEffect(() => {
    let live = true;
    for (const target of targets) {
      if (centres[target.label]) continue;
      Location.geocodeAsync(target.label)
        .then((found) => {
          if (live && found[0]) setCentres((c) => ({ ...c, [target.label]: { latitude: found[0].latitude, longitude: found[0].longitude } }));
        })
        .catch(() => {});
    }
    return () => {
      live = false;
    };
    // labels stands in for targets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labels]);
  const centreOf = (item: Listing) => {
    const target = targets.find((t) => t.key === item.target);
    return target ? (centres[target.label] ?? null) : null;
  };

  // Switching tabs shows the loader straight away, not the last tab's results.
  const stale = searchable && shownTab !== tab;
  const all = useMemo(() => (liveFlights && searchable && !stale ? results.live : []), [results.live, liveFlights, searchable, stale]);
  const singleCentre = targets.length === 1 ? (centres[targets[0].label] ?? null) : null;
  const shown = useMemo(() => sortListings(applyFilters(all, filters), sort, singleCentre), [all, filters, sort, singleCentre]);
  // A search that no longer applies (no place, no airport) shows nothing, without clearing state in an effect.
  const res = searchable && !stale ? results : EMPTY;
  const loading = slow || stale;
  const providerCount = new Set([...res.live.map((l) => l.provider), ...res.cards.map((c) => c.provider_id)]).size;
  const failedNames = Object.keys(res.failed).map(providerLabel);
  const errorKey = `${searchKey}:${failedNames.join(',')}`;
  const savedUrls = new Set(saved.map((s) => s.url));
  const filtersOn = filterCount(filters);
  const sortLabel = sortsFor(tab).find((s) => s.key === sort)?.label ?? 'Best match';
  const place = targets.map((t) => t.label).join(', ');
  const openNights = tripGaps.reduce((total, gap) => total + gap.nights, 0);
  const firstDates = targets[0];
  const currency = all.find((l) => l.price_currency)?.price_currency ?? (homeCurrency || 'USD');
  const mappable = shown.filter((l) => l.latitude != null && l.longitude != null);


  function subtitle() {
    const dates = firstDates?.start
      ? flight && party.tripType === 'one_way'
        ? prettyDay(firstDates.start)
        : `${prettyDay(firstDates.start)}${firstDates.end ? ` to ${prettyDay(firstDates.end)}` : ''}`
      : 'Add dates';
    if (flight) return `${dates} · ${party.guests} traveller${party.guests === 1 ? '' : 's'} · ${CABINS.find((c) => c.value === party.cabin)?.label}`;
    if (tab === 'stay') return `${dates} · ${party.guests} guest${party.guests === 1 ? '' : 's'} · ${party.rooms} room${party.rooms === 1 ? '' : 's'}`;
    return `${dates} · ${party.guests} ${party.guests === 1 ? 'person' : 'people'}`;
  }

  function context() {
    return { place, dates: subtitle(), party: subtitle(), centre: singleCentre, tab };
  }

  function openDetail(item: Listing) {
    const id = putStash({ listing: item, listings: shown, cards: res.cards, query: res.queries[item.target ?? ''] ?? null, context: context() });
    router.push({ pathname: '/discover/listing', params: { id } });
  }

  function openFlight(item: Listing) {
    const id = putStash({ listing: item, listings: shown, cards: res.cards, query: res.queries[item.target ?? ''] ?? null, context: context() });
    router.push({ pathname: '/discover/flight', params: { id } });
  }

  function openProviders() {
    const id = putStash({ cards: res.cards, listings: shown, context: context() });
    router.push({ pathname: '/discover/providers', params: { id } });
  }

  function openMap() {
    const id = putStash({ listings: mappable, cards: res.cards, query: res.queries[targets[0]?.key ?? ''] ?? null, context: context() });
    router.push({ pathname: '/discover/map', params: { id } });
  }

  async function toggleSave(item: Listing) {
    if (!token || !item.booking_url) return;
    const existing = saved.find((s) => s.url === item.booking_url);
    try {
      if (existing) {
        await api(`/saved-listings/${existing.id}`, { method: 'DELETE', token });
        setSaved((list) => list.filter((s) => s.id !== existing.id));
      } else {
        const created = await api<SavedListing>('/saved-listings', {
          token,
          body: {
            name: item.name.slice(0, 200), url: item.booking_url, category: savedCategory(item), travel_space_id: trip?.id ?? null,
            city: targets.find((t) => t.key === item.target)?.place ?? targets[0]?.place ?? null,
          },
        });
        setSaved((list) => [created, ...list]);
        setNotice('Saved. Tap the bookmark at the top to see it.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save that.');
    }
  }

  async function removeSaved(listing: SavedListing) {
    if (!token) return;
    try {
      await api(`/saved-listings/${listing.id}`, { method: 'DELETE', token });
      setSaved((list) => list.filter((s) => s.id !== listing.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove that.');
    }
  }

  async function openSaved(listing: SavedListing) {
    if (!token) return;
    try {
      const opened = await api<{ url: string }>(`/saved-listings/${listing.id}/open`, { method: 'POST', token, body: {} });
      await Linking.openURL(opened.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open that link.');
    }
  }

  function widenDates() {
    const start = firstDates?.start;
    const end = firstDates?.end;
    if (!start) return;
    const earliest = new Date().toISOString().slice(0, 10);
    const widened = addDays(start, -3);
    setParty({ ...party, start: widened < earliest ? earliest : widened, end: end ? addDays(end, 3) : null });
  }

  const title = place ? `${info.label} in ${typed || targets[0]?.label}` : 'Discover';
  // Saved links belong to a trip and a city: Goa's stays never show while Nuremberg is picked.
  // Links saved before cities were kept show for their whole trip.
  const savedCities = new Set((typed ? [typed] : activeKey === 'all' ? cities.map((c) => c.place) : picked.map((c) => c.place)).map((c) => c.toLowerCase()));
  const visibleSaved = saved.filter((s) => {
    if ((s.travel_space_id ?? null) !== (trip?.id ?? null)) return false;
    if (s.city && savedCities.size && !savedCities.has(s.city.toLowerCase())) return false;
    return true;
  });
  const savedPlace = typed || (picked.length === 1 ? picked[0].place : trip?.title) || 'Anywhere';

  return (
    <>
      <Screen compactTitle="Discover" safeTop onRefresh={load}>
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.title} numberOfLines={2} accessibilityRole="header">
              {title}
            </Text>
            {place ? (
              <PressableScale
                onPress={() => setSheet('party')}
                style={styles.subtitle}
                accessibilityRole="button"
                accessibilityLabel={`${subtitle()}. Change dates and ${flight ? 'travellers' : 'guests'}`}>
                <Text style={styles.subtitleText} numberOfLines={1}>
                  {subtitle()}
                </Text>
                <SymbolView name="chevron.down" size={11} tintColor={theme.moss} />
              </PressableScale>
            ) : null}
          </View>
          <Pressable
            onPress={() => setSheet('saved')}
            style={styles.round}
            accessibilityRole="button"
            accessibilityLabel={visibleSaved.length ? `Saved for ${savedPlace}, ${visibleSaved.length}` : `Saved for ${savedPlace}`}>
            <SymbolView name={visibleSaved.length ? 'bookmark.fill' : 'bookmark'} tintColor={theme.ink} size={18} />
            {visibleSaved.length ? (
              <View style={[styles.dot, { backgroundColor: theme.moss }]} pointerEvents="none">
                <Text style={[styles.dotText, { color: theme.onAccent }]}>{visibleSaved.length > 99 ? '99+' : visibleSaved.length}</Text>
              </View>
            ) : null}
          </Pressable>
          {tripGaps.length > 0 ? (
            <Pressable
              onPress={() => setSheet('gaps')}
              style={styles.round}
              accessibilityRole="button"
              accessibilityLabel={`${openNights} ${openNights === 1 ? 'night' : 'nights'} still need a stay. Show them.`}>
              <SymbolView name="bed.double" tintColor={theme.ink} size={18} />
              <View style={styles.dot}>
                <Text style={styles.dotText}>{openNights > 99 ? '99+' : openNights}</Text>
              </View>
            </Pressable>
          ) : null}
          {place && !flight ? (
            <View>
              <IconButton icon="slider.horizontal.3" filled onPress={() => setSheet('filter')} accessibilityLabel={filtersOn ? `Filters, ${filtersOn} on` : 'Filters'} />
              {filtersOn ? (
                <View style={[styles.dot, { backgroundColor: theme.moss }]} pointerEvents="none">
                  <Text style={[styles.dotText, { color: theme.onAccent }]}>{filtersOn}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {upcoming.length ? (
          <View style={styles.scope}>
            <Dropdown
              variant="link"
              label="Trip"
              value={trip?.id ?? ''}
              options={[
                ...upcoming.map((space) => ({ value: space.id, label: space.title, meta: space.start_date ? prettyDay(space.start_date) : null })),
                { value: '', label: 'Anywhere', meta: 'Search any city you type' },
              ]}
              onChange={setTripId}
            />
            {cities.length > 0 && !typed ? (
              <Dropdown
                variant="link"
                muted
                label="City"
                value={activeKey}
                options={[
                  { value: 'all', label: 'All cities', meta: `${cities.length} on this trip` },
                  ...cities.map((city) => ({ value: city.key, label: city.label, meta: city.start && city.end ? `${prettyDay(city.start)} → ${prettyDay(city.end)}` : null })),
                ]}
                onChange={setCityKey}
              />
            ) : null}
          </View>
        ) : null}

        <View style={styles.search}>
          <SymbolView name="magnifyingglass" size={16} tintColor={theme.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={trip ? 'Search another city' : 'Search a city'}
            placeholderTextColor={theme.placeholder}
            style={styles.searchInput}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {TABS.map((t) => {
            const on = t.key === tab;
            return (
              <PressableScale
                key={t.key}
                onPress={() => {
                  setTab(t.key);
                  setSort(t.key === 'flight' ? 'price' : 'best');
                  setFilters(NO_FILTERS);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[styles.tab, on && styles.tabOn]}>
                <SymbolView name={t.icon} size={15} tintColor={on ? theme.onAccent : theme.ink} />
                <Text style={[styles.tabText, on && { color: theme.onAccent }]}>{t.label}</Text>
              </PressableScale>
            );
          })}
        </ScrollView>

        {flight && place && origin ? (
          <PressableScale onPress={() => setSheet('party')} style={styles.route} accessibilityRole="button" accessibilityLabel="Change trip type, travellers and cabin">
            <View style={{ flex: 1 }}>
              <Text style={styles.routeText}>
                {origin} {party.tripType === 'one_way' ? '→' : '⇄'} {targets[0]?.label}
              </Text>
              <Text style={styles.routeMeta}>
                {party.tripType === 'one_way' ? 'One way' : 'Return'} · {CABINS.find((c) => c.value === party.cabin)?.label}
              </Text>
            </View>
            <SymbolView name="pencil" size={15} tintColor={theme.moss} />
          </PressableScale>
        ) : null}
        {flight && !origin ? (
          <Empty icon="airplane" title="Add your home airport" body="Flights need a departure airport. Set your home airport in your details." action="Set home airport" onAction={() => router.push('/details' as never)} />
        ) : null}
        {tab === 'ground' ? (
          <View style={styles.search}>
            <SymbolView name="location" size={16} tintColor={theme.muted} />
            <TextInput value={from} onChangeText={setFrom} placeholder="Travelling from (city)" placeholderTextColor={theme.placeholder} style={styles.searchInput} />
          </View>
        ) : null}

        <ErrorNote message={error} />
        {!online ? <OfflineResults savedAt={res.searchedAt && fromCache ? prettyDay(res.searchedAt.slice(0, 10)) : null} /> : null}
        {failedNames.length && dismissed !== errorKey ? (
          <ProviderErrorBanner
            names={failedNames}
            others={Math.max(0, providerCount - failedNames.length)}
            onRetry={() => setRetry((n) => n + 1)}
            onDismiss={() => setDismissed(errorKey)}
          />
        ) : null}

        {searchable ? (
          <>
            <View style={styles.resultsHead}>
              <Text style={styles.count}>
                {(searching || stale) && !all.length ? 'Searching…' : `${shown.length} ${info.noun} · ${providerCount} provider${providerCount === 1 ? '' : 's'}`}
              </Text>
              {all.length > 1 && !flight ? (
                <PressableScale onPress={() => setSheet('sort')} style={styles.sortPill} accessibilityRole="button" accessibilityLabel={`Sorted by ${sortLabel}. Change sort`}>
                  <SymbolView name="arrow.up.arrow.down" size={12} tintColor={theme.ink} />
                  <Text style={styles.sortText}>{sortLabel}</Text>
                </PressableScale>
              ) : null}
            </View>
            {flight && all.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {sortsFor('flight').map((s) => (
                  <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => setSort(s.key)} />
                ))}
              </ScrollView>
            ) : null}
            {filtersOn ? <FilterChips filters={filters} onChange={setFilters} currency={currency} /> : null}
            {mappable.length > 1 && !flight ? <Button label="View on map" icon="map" variant="secondary" size="md" onPress={openMap} /> : null}

            {loading ? <SlowSearch kind={info.kind} place={targets.map((t) => t.label).join(', ')} /> : searching && !all.length ? <ResultSkeleton /> : null}
            {!liveFlights ? (
              <Muted>Recent fares are economy only. Search {CABINS.find((c) => c.value === party.cabin)?.label.toLowerCase()} on a provider below.</Muted>
            ) : null}
            {(loading ? [] : shown).map((item) =>
              item.kind === 'flight' ? (
                <FlightResult
                  key={listingKey(item)}
                  item={item}
                  onOpen={() => item.booking_url && Linking.openURL(item.booking_url)}
                  onDetails={() => openFlight(item)}
                />
              ) : (
                <ResultCard
                  key={listingKey(item)}
                  item={item}
                  distance={distanceTo(item, centreOf(item))}
                  saved={!!item.booking_url && savedUrls.has(item.booking_url)}
                  dimmed={searching}
                  onOpen={() => openDetail(item)}
                  onSave={() => void toggleSave(item)}
                />
              ),
            )}

            {!searching && !stale && all.length > 0 && shown.length === 0 ? (
              <NoResults
                title={`No ${info.noun} match your filters`}
                body="Try removing a filter, or widen the dates."
                filters={filters}
                currency={currency}
                onFilters={setFilters}
                onWiden={firstDates?.start ? widenDates : null}
                onProviders={res.cards.length ? openProviders : null}
              />
            ) : null}
            {!searching && !stale && all.length === 0 && liveFlights && online ? (
              <NoResults
                title={`No ${info.noun} with live prices`}
                body={
                  tab === 'stay' && !firstDates?.start
                    ? 'Stay prices need dates. Pick dates above.'
                    : res.cards.length
                      ? 'The providers below still search this place on their own sites.'
                      : 'Nothing matched. Try another place or category.'
                }
                filters={NO_FILTERS}
                currency={currency}
                onFilters={setFilters}
                onWiden={firstDates?.start ? widenDates : null}
                onProviders={res.cards.length ? openProviders : null}
              />
            ) : null}

            {res.cards.length ? (
              <PressableScale onPress={openProviders} style={styles.moreRow} accessibilityRole="button">
                <View style={styles.moreIcon}>
                  <SymbolView name="square.stack" size={17} tintColor={theme.moss} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.moreTitle}>More providers</Text>
                  <Text style={styles.moreBody} numberOfLines={1}>
                    {[...new Set(res.cards.map((c) => c.provider))].slice(0, 4).join(', ')}
                  </Text>
                </View>
                <SymbolView name="chevron.right" size={13} tintColor={theme.muted} />
              </PressableScale>
            ) : null}
          </>
        ) : !targets.length ? (
          <Muted>Type a city to search, or pick a trip above.</Muted>
        ) : null}

      </Screen>

      <PartySheet
        visible={sheet === 'party'}
        tab={tab}
        party={party}
        tripDates={baseTargets[0] ? { start: baseTargets[0].start, end: baseTargets[0].end } : null}
        onClose={() => setSheet(null)}
        onApply={(next) => {
          setParty(next);
          setSheet(null);
        }}
      />
      <SortSheet
        visible={sheet === 'sort'}
        tab={tab}
        value={sort}
        onClose={() => setSheet(null)}
        onPick={(key) => {
          setSort(key);
          setSheet(null);
        }}
      />
      <FilterSheet
        visible={sheet === 'filter'}
        tab={tab}
        value={filters}
        items={all}
        currency={currency}
        onClose={() => setSheet(null)}
        onApply={(next) => {
          setFilters(next);
          setSheet(null);
        }}
      />
      <Sheet visible={sheet === 'gaps'} title={trip ? `Nights to book · ${trip.title}` : 'Nights to book'} onClose={() => setSheet(null)}>
        <Muted>
          {openNights} {openNights === 1 ? 'night has' : 'nights have'} no stay booked yet.
        </Muted>
        {tripGaps.map((gap) => (
          <View key={`${gap.spaceId}-${gap.start}`} style={styles.gapRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.moreTitle}>{gap.space}</Text>
              <Muted>
                {gap.nights} {gap.nights === 1 ? 'night' : 'nights'} · {prettyDay(gap.start)} → {prettyDay(gap.end)}
              </Muted>
            </View>
            <Button
              label="Find stays"
              size="sm"
              onPress={() => {
                setSheet(null);
                keepDates.current = gap.spaceId !== trip?.id;
                setTripId(gap.spaceId);
                setQuery('');
                setTab('stay');
                setParty({ ...party, start: gap.start, end: gap.end });
              }}
            />
          </View>
        ))}
      </Sheet>
      <Sheet visible={sheet === 'saved'} title={`Saved for ${savedPlace}`} onClose={() => setSheet(null)}>
        {visibleSaved.length ? (
          visibleSaved.map((listing) => (
            <View key={listing.id} style={styles.savedRow}>
              <PressableScale onPress={() => void openSaved(listing)} style={styles.savedOpen} accessibilityRole="link" accessibilityLabel={`Open ${listing.name}`}>
                <SymbolView name="bookmark.fill" size={16} tintColor={theme.clayDeep} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.moreTitle} numberOfLines={2}>
                    {listing.name}
                  </Text>
                  <Text style={styles.moreBody} numberOfLines={1}>
                    {[listing.category === 'accommodation' ? 'Stay' : listing.category.replaceAll('_', ' '), listing.city].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </PressableScale>
              <IconButton icon="trash" onPress={() => void removeSaved(listing)} accessibilityLabel={`Remove ${listing.name}`} />
            </View>
          ))
        ) : (
          <Muted>Nothing saved for {savedPlace} yet. Tap the bookmark on a stay or flight to keep it here.</Muted>
        )}
      </Sheet>
      <FloatingToast message={notice} onHide={() => setNotice(null)} />
    </>
  );
}

/** B9: the filters that are on, each removable. */
function FilterChips({ filters, onChange, currency }: { filters: Filters; onChange: (f: Filters) => void; currency: string }) {
  useScheme();
  const chips: { label: string; remove: () => void }[] = [];
  if (filters.priceMax != null) chips.push({ label: `Up to ${currency} ${filters.priceMax}`, remove: () => onChange({ ...filters, priceMax: null }) });
  if (filters.minRating != null) chips.push({ label: `${filters.minRating}+ stars`, remove: () => onChange({ ...filters, minRating: null }) });
  for (const type of filters.types) chips.push({ label: type, remove: () => onChange({ ...filters, types: filters.types.filter((t) => t !== type) }) });
  for (const need of filters.mustHaves) chips.push({ label: need, remove: () => onChange({ ...filters, mustHaves: filters.mustHaves.filter((t) => t !== need) }) });
  if (filters.freeCancellation) chips.push({ label: 'Free cancellation', remove: () => onChange({ ...filters, freeCancellation: false }) });
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {chips.map((chip) => (
        <PressableScale key={chip.label} onPress={chip.remove} style={styles.filterChip} accessibilityRole="button" accessibilityLabel={`Remove filter ${chip.label}`}>
          <Text style={styles.filterChipText}>{chip.label}</Text>
          <SymbolView name="xmark" size={10} tintColor={theme.onAccent} />
        </PressableScale>
      ))}
    </ScrollView>
  );
}

function NoResults({
  title,
  body,
  filters,
  currency,
  onFilters,
  onWiden,
  onProviders,
}: {
  title: string;
  body: string;
  filters: Filters;
  currency: string;
  onFilters: (f: Filters) => void;
  onWiden: (() => void) | null;
  onProviders: (() => void) | null;
}) {
  useScheme();
  return (
    <View style={styles.noResults}>
      <View style={styles.moreIcon}>
        <SymbolView name="magnifyingglass" size={18} tintColor={theme.moss} />
      </View>
      <Text style={styles.moreTitle}>{title}</Text>
      <Text style={[styles.moreBody, { textAlign: 'center' }]}>{body}</Text>
      {filterCount(filters) ? <FilterChips filters={filters} onChange={onFilters} currency={currency} /> : null}
      <View style={{ gap: 8, alignSelf: 'stretch' }}>
        {filterCount(filters) ? <Button label="Clear filters" size="md" width="full" onPress={() => onFilters(NO_FILTERS)} /> : null}
        {onWiden ? <Button label="Widen dates by 3 days" variant="secondary" size="md" width="full" onPress={onWiden} /> : null}
        {onProviders ? <Button label="Try link-only providers" variant="quiet" size="md" width="full" onPress={onProviders} /> : null}
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { fontSize: 30, fontWeight: '800', color: theme.ink },
  subtitle: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingVertical: 2 },
  subtitleText: { color: theme.moss, fontSize: 15, fontWeight: '700' },
  scope: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 16, rowGap: 4 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: theme.clay, alignItems: 'center', justifyContent: 'center' },
  dotText: { fontSize: 11, fontWeight: '800', color: theme.onClay },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.card, borderRadius: 16, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 14 },
  searchInput: { flex: 1, height: 46, color: theme.ink, fontSize: 16 },
  tabs: { gap: 8, paddingVertical: 2 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.card, borderRadius: 999, paddingHorizontal: 14, minHeight: 40, borderWidth: 1, borderColor: theme.line },
  tabOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  tabText: { color: theme.ink, fontWeight: '700', fontSize: 14 },
  route: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.card, borderRadius: 18, borderWidth: 1, borderColor: theme.line, padding: 14 },
  routeText: { color: theme.ink, fontSize: 18, fontWeight: '800' },
  routeMeta: { color: theme.muted, fontSize: 14 },
  resultsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  count: { flex: 1, color: theme.ink, fontSize: 15, fontWeight: '700' },
  sortPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card, paddingHorizontal: 12, minHeight: 36 },
  sortText: { color: theme.ink, fontWeight: '700', fontSize: 14 },
  filterChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.moss, borderRadius: 999, paddingHorizontal: 12, minHeight: 32 },
  filterChipText: { color: theme.onAccent, fontWeight: '700', fontSize: 13 },
  noResults: { alignItems: 'center', gap: 8, backgroundColor: theme.card, borderRadius: 22, borderWidth: 1, borderColor: theme.line, padding: 18 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: 18, borderWidth: 1, borderColor: theme.line, padding: 14 },
  moreIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.mossSoft, alignItems: 'center', justifyContent: 'center' },
  moreTitle: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  moreBody: { color: theme.muted, fontSize: 13 },
  section: { fontSize: 18, fontWeight: '800', color: theme.ink, marginTop: 10 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.card, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 12 },
  savedOpen: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  gapRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: theme.line },
}));
