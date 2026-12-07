import { SymbolView } from 'expo-symbols';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';

import { Dropdown } from '@/components/Dropdown';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Empty, ErrorNote, Field, Muted, Screen, theme, timeAgo } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import { bookableDates, tripTargets, type SearchTarget } from '@/lib/tripTargets';
import type { StayCoverage, TravelSpace, TripDays, TripStop } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type SavedListing = {
  id: string;
  name: string;
  url: string;
  category: string;
  travel_space_id: string | null;
  notes: string | null;
};

type ProviderCard = { provider: string; provider_id: string; kind: string; url: string; disclosure: string };
type Listing = {
  provider: string;
  external_id: string;
  name: string;
  price_amount: string | null;
  price_currency: string | null;
  price_basis: string | null;
  rating: number | null;
  booking_url: string | null;
  last_updated: string;
  provider_id?: string | null;
  price_label?: string | null;
  details?: Record<string, unknown> | null;
  /** The category this listing was searched as, so "All" can mix stays, things to do and flights. */
  category?: string;
  /** Which city of the trip it was searched for. */
  target?: string;
};
type SearchOut = {
  cards: ProviderCard[];
  listings: Listing[];
  errors?: Record<string, string>;
  searched?: string[];
  query?: Record<string, unknown>;
};
type Suggestion = {
  title: string;
  provider: string;
  url: string;
  cost?: number;
  currency?: string | null;
  provider_id?: string | null;
  external_id?: string | null;
  details?: Record<string, unknown> | null;
  category?: string;
  target?: string;
};
type GapRow = { space: string; spaceId: string; start: string; end: string; nights: number };

export default function DiscoverScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const [gaps, setGaps] = useState<GapRow[]>([]);
  const [saved, setSaved] = useState<SavedListing[]>([]);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [showGaps, setShowGaps] = useState(false);
  const [cards, setCards] = useState<(ProviderCard & { target: string })[]>([]);
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [suggesting, setSuggesting] = useState<Suggestion | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [live, setLive] = useState<Listing[]>([]);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [listingQueries, setListingQueries] = useState<Record<string, Record<string, unknown> | null>>({});
  const [searching, setSearching] = useState(false);
  // null follows the next trip; '' searches anywhere (typed places only).
  const [tripId, setTripId] = useState<string | null>(null);
  const [cityKey, setCityKey] = useState('all');
  const [stopsFor, setStopsFor] = useState<{ key: string; stops: TripStop[] }>({ key: '', stops: [] });

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [spaces, listings] = await Promise.all([
        api<TravelSpace[]>('/travel-spaces', { token }),
        api<SavedListing[]>('/saved-listings', { token }),
      ]);
      const dated = spaces.filter((space) => space.start_date && space.end_date && space.status !== 'archived');
      const coverage = await Promise.all(
        dated.map((space) => api<StayCoverage>(`/travel-spaces/${space.id}/coverage`, { token })),
      );
      const rows: GapRow[] = [];
      dated.forEach((space, index) => {
        for (const gap of coverage[index].gaps) {
          rows.push({ space: space.title, spaceId: space.id, start: gap.start, end: gap.end, nights: gap.nights });
        }
      });
      setGaps(rows);
      setSpaces(spaces.filter((space) => space.status !== 'archived'));
      setSaved(listings);
      api<{ nearest_airport: string | null; home_country: string | null }>('/preferences', { token }).then((p) => { setOrigin(p.nearest_airport); setCountry(p.home_country); }).catch(() => {});
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load Discover.');
    }
  }, [token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  // What each filter searches. "All" asks for stays, things to do and (with a home airport) flights.
  // Food, coworking and gyms are Google Maps place searches with a fixed term.
  const placeTerm: Record<string, string> = { food: 'restaurants', coworking: 'coworking spaces', gym: 'gyms' };
  const searches: string[] =
    category === 'all'
      ? ['stay', 'activity', ...(origin ? ['flight'] : [])]
      : category === 'accommodation'
        ? ['stay']
        : placeTerm[category]
          ? ['place']
          : [category];
  const searchKey = searches.join(',');
  const searchable = searches.length > 0;
  // Discover searches one trip at a time: the next one unless another is picked.
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = spaces
    .filter((space) => space.destination_name && (!space.end_date || space.end_date >= today))
    .sort((a, b) => (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999'));
  const trip = tripId === '' ? null : ((tripId ? upcoming.find((space) => space.id === tripId) : null) ?? upcoming[0] ?? null);
  const tripKey = trip ? `${trip.id}:${trip.start_date}:${trip.end_date}` : '';
  useEffect(() => {
    if (!token || !trip?.id || !trip.start_date || !trip.end_date) return;
    let live = true;
    api<TripDays>(`/travel-spaces/${trip.id}/days`, { token })
      .then((plan) => live && setStopsFor({ key: tripKey, stops: plan.stops ?? [] }))
      .catch(() => {});
    return () => {
      live = false;
    };
    // tripKey stands in for the trip, so a reload with the same dates does not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, tripKey]);
  // Stops fetched for another trip are ignored until this trip's arrive.
  const stops = stopsFor.key === tripKey ? stopsFor.stops : [];
  const tripGaps = trip ? gaps.filter((gap) => gap.spaceId === trip.id) : [];
  const cities = trip ? tripTargets(trip, stops, tripGaps, today) : [];
  const picked = cityKey === 'all' ? cities.slice(0, 4) : cities.filter((city) => city.key === cityKey);
  const typed = query.trim();
  // A typed place replaces the trip's cities but keeps the trip's dates.
  const tripDates = picked[0]?.start ? { start: picked[0].start, end: picked[0].end } : trip ? bookableDates(trip.start_date, trip.end_date, today) : null;
  const targets: SearchTarget[] = typed
    ? [{ key: 'typed', place: typed, country: null, label: typed, start: tripDates?.start ?? null, end: tripDates?.end ?? null }]
    : picked;
  const targetsKey = JSON.stringify(targets);
  const place = targets.map((t) => t.label).join(', ');
  const missingDates = targets.some((t) => !t.start);
  useEffect(() => {
    if (!token || !targets.length || !searchable) {
      setCards([]);
      setLive([]);
      setFailed({});
      setListingQueries({});
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      const one = async ({ kind, target }: { kind: string; target: SearchTarget }) => {
        const term = kind === 'place' ? placeTerm[category] : null;
        // Stays look the city up by name and need its country when the name alone is not enough;
        // things to do and places read better as "Munich, Germany".
        const q = kind === 'stay' || kind === 'flight' || kind === 'ground' ? target.place : term ? `${term} in ${target.label}` : target.label;
        const qs = new URLSearchParams({ q, category: kind });
        if (kind === 'ground') {
          if (from.trim()) qs.set('origin', from.trim());
          // Ground providers are regional, so the home country helps pick them.
          if (country) qs.set('country', country);
        } else if (kind === 'flight' && origin) qs.set('origin', origin);
        else if (target.country) qs.set('country', target.country);
        if (target.start && target.end) {
          qs.set('start', target.start);
          qs.set('end', target.end);
        }
        const out = await api<SearchOut>(`/inventory/search?${qs}`, { token });
        return { kind, target: target.key, out };
      };
      // Every city gets stays and things to do; flights and trains go to the first city picked.
      const jobs = targets.flatMap((target, index) =>
        searches.filter((kind) => index === 0 || (kind !== 'flight' && kind !== 'ground')).map((kind) => ({ kind, target })),
      );
      try {
        const results = await Promise.allSettled(jobs.map(one));
        const nextCards: (ProviderCard & { target: string })[] = [];
        const nextLive: Listing[] = [];
        const nextFailed: Record<string, string> = {};
        const nextQueries: Record<string, Record<string, unknown> | null> = {};
        for (const result of results) {
          if (result.status !== 'fulfilled') continue;
          const { kind, target, out } = result.value;
          nextLive.push(...out.listings.map((item) => ({ ...item, category: kind, target })));
          for (const card of out.cards) {
            if (!nextCards.some((c) => c.provider_id === card.provider_id && c.target === target)) nextCards.push({ ...card, target });
          }
          Object.assign(nextFailed, out.errors ?? {});
          nextQueries[`${target}:${kind}`] = out.query ?? null;
        }
        setCards(nextCards);
        setLive(nextLive);
        setFailed(nextFailed);
        setListingQueries(nextQueries);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
    // searchKey and targetsKey stand in for `searches` and `targets`, so a new array each render does not loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, targetsKey, searchKey, searchable, origin, country, from, category]);

  async function suggest(space: TravelSpace) {
    if (!token || !suggesting) return;
    try {
      await api(`/travel-spaces/${space.id}/suggest`, {
        token,
        body: {
          kind: kindOf(suggesting.category ?? searches[0]),
          title: suggesting.title,
          provider: suggesting.provider,
          url: suggesting.url,
          estimated_cost: suggesting.cost ?? null,
          currency: suggesting.currency ?? null,
          // Live listings carry what the server needs to check the price again later.
          ...(suggesting.provider_id && suggesting.external_id
            ? {
                provider_id: suggesting.provider_id,
                external_id: suggesting.external_id,
                listing_query: listingQueries[`${suggesting.target ?? ''}:${suggesting.category ?? searches[0]}`] ?? null,
                details: suggesting.details ?? null,
              }
            : {}),
        },
      });
      setNotice(`Sent to ${space.title}. Open its Decisions to vote.`);
      setSuggesting(null);
    } catch (err) {
      setSuggesting(null);
      setError(err instanceof ApiError ? err.message : 'Could not send that to the trip.');
    }
  }

  async function save() {
    if (!token) return;
    setBusy(true);
    try {
      await api('/saved-listings', {
        token,
        body: { name, url, category: category === 'all' ? 'accommodation' : category },
      });
      setName('');
      setUrl('');
      setAdding(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save that link.');
    } finally {
      setBusy(false);
    }
  }

  async function openListing(listing: SavedListing) {
    if (!token) return;
    try {
      const opened = await api<{ url: string }>(`/saved-listings/${listing.id}/open`, { method: 'POST', token, body: {} });
      await Linking.openURL(opened.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open that link.');
    }
  }

  const filters = [
    ['all', 'All'],
    ['accommodation', 'Stays'],
    ['flight', 'Flights'],
    ['ground', 'Trains & buses'],
    ['activity', 'Activities'],
    ['food', 'Food'],
    ['coworking', 'Coworking'],
    ['gym', 'Gyms'],
  ] as const;
  const openNights = gaps.reduce((total, gap) => total + gap.nights, 0);
  const needle = query.trim().toLowerCase();
  const visible = saved.filter((listing) => {
    const matchesCategory = category === 'all' || listing.category === category;
    const matchesQuery = !needle || listing.name.toLowerCase().includes(needle);
    return matchesCategory && matchesQuery;
  });

  return (
    <Screen safeTop onRefresh={load}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Discover</Text>
          {upcoming.length ? (
            // Which trip (and, for a multi-city trip, which city) the results are for.
            <View style={styles.scope}>
              <Dropdown
                variant="link"
                label="Trip"
                value={trip?.id ?? ''}
                options={[
                  ...upcoming.map((space) => ({ value: space.id, label: space.title, meta: space.start_date ? prettyDay(space.start_date) : null })),
                  { value: '', label: 'Anywhere', meta: 'Search any city you type' },
                ]}
                onChange={(id) => {
                  setTripId(id);
                  setCityKey('all');
                }}
              />
              {cities.length > 1 && !typed ? (
                <Dropdown
                  variant="link"
                  muted
                  label="City"
                  value={cities.some((city) => city.key === cityKey) ? cityKey : 'all'}
                  options={[
                    { value: 'all', label: 'All cities', meta: `${cities.length} on this trip` },
                    ...cities.map((city) => ({
                      value: city.key,
                      label: city.label,
                      meta: city.start && city.end ? `${prettyDay(city.start)} → ${prettyDay(city.end)}` : null,
                    })),
                  ]}
                  onChange={setCityKey}
                />
              ) : null}
            </View>
          ) : null}
        </View>
        {gaps.length > 0 ? (
          <Pressable
            onPress={() => setShowGaps(true)}
            style={styles.alert}
            accessibilityRole="button"
            accessibilityLabel={`${openNights} ${openNights === 1 ? 'night' : 'nights'} still need a stay. Show them.`}
          >
            <SymbolView name="bed.double.fill" tintColor={theme.ink} size={18} />
            <View style={styles.alertDot}>
              <Text style={styles.alertCount}>{openNights > 99 ? '99+' : openNights}</Text>
            </View>
          </Pressable>
        ) : null}
      </View>
      <Muted>Search a place for stays, flights and activities, or browse what you saved.</Muted>
      <View style={styles.search}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search a city or your saved links"
          placeholderTextColor={theme.placeholder}
          style={styles.searchInput}
        />
      </View>
      <View style={styles.filters}>
        {filters.map(([value, label]) => (
          <Pressable key={value} onPress={() => setCategory(value)} style={[styles.filter, category === value && styles.filterOn]}>
            <Text style={[styles.filterText, category === value && styles.filterTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {category === 'ground' ? (
        <View style={styles.search}>
          <TextInput value={from} onChangeText={setFrom} placeholder="Travelling from (city)" placeholderTextColor={theme.placeholder} style={styles.searchInput} />
        </View>
      ) : null}
      <ErrorNote message={error} />
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {targets.length && searchable ? (
        <>
          <Text style={styles.section}>{typed ? 'Where to look' : `For ${trip?.title ?? place}`}</Text>
          {searching && live.length === 0 ? <Muted>Searching…</Muted> : null}
          {Object.keys(failed).map((provider) => (
            <Text key={provider} style={styles.providerError} accessibilityRole="alert">
              {providerName(provider)} didn&apos;t respond, try again.
            </Text>
          ))}
          {targets.map((target) => {
            const found = live.filter((item) => item.target === target.key);
            const links = cards.filter((card) => card.target === target.key);
            if (!found.length && !links.length) return null;
            return (
              <View key={target.key} style={{ gap: 10 }}>
                <View style={styles.cityHead}>
                  <SymbolView name="mappin.and.ellipse" tintColor={theme.clayDeep} size={15} />
                  <Text style={styles.cityHeadText}>{target.label}</Text>
                  {target.start && target.end ? <Text style={styles.fresh}>{`${prettyDay(target.start)} → ${prettyDay(target.end)}`}</Text> : null}
                </View>
                {found.map((item) => {
                  const updated = timeAgo(item.last_updated);
                  const caveat = item.price_label && /check live/i.test(item.price_label) ? item.price_label : null;
                  return (
                    <View key={`${target.key}-${item.provider}-${item.external_id}`} style={styles.card}>
                      <View style={styles.cardRow}>
                        <Badge label={[item.category ? sectionLabel(item.category) : null, item.provider].filter(Boolean).join(' · ')} tone="muted" />
                        {updated ? <Text style={styles.fresh}>Updated {updated}</Text> : null}
                      </View>
                      <Text style={styles.cardTitle}>{item.name}</Text>
                      <Muted>
                        {[item.price_amount ? `${item.price_currency ?? ''} ${item.price_amount}${item.price_basis ? ` ${item.price_basis.replaceAll('_', ' ')}` : ''}` : null, item.rating ? `${item.rating} rating` : null]
                          .filter(Boolean)
                          .join(' · ') || 'Price on the provider'}
                      </Muted>
                      {caveat ? <Text style={styles.caveat}>{caveat}</Text> : null}
                      {item.booking_url ? <Button label="Open on provider" tone="quiet" onPress={() => Linking.openURL(item.booking_url!)} /> : null}
                      {item.booking_url ? (
                        <Button
                          label="Send to trip"
                          tone="quiet"
                          onPress={() =>
                            setSuggesting({
                              title: item.name,
                              provider: item.provider,
                              url: item.booking_url!,
                              cost: item.price_amount ? Number(item.price_amount) : undefined,
                              currency: item.price_currency,
                              provider_id: item.provider_id ?? null,
                              external_id: item.external_id,
                              details: item.details ?? null,
                              category: item.category,
                              target: item.target,
                            })
                          }
                        />
                      ) : null}
                    </View>
                  );
                })}
                {links.map((card) => (
                  <View key={`${target.key}-${card.provider_id}`} style={styles.card}>
                    <View style={styles.cardRow}>
                      <Text style={styles.cardTitle}>{card.provider}</Text>
                      <Text style={styles.chip}>{card.kind}</Text>
                    </View>
                    <Muted>{card.disclosure}</Muted>
                    <Button label="Search on provider" tone="quiet" onPress={() => Linking.openURL(card.url)} />
                    <Button label="Send to trip" tone="quiet" onPress={() => setSuggesting({ title: `${card.provider}: ${target.label}`, provider: card.provider, url: card.url })} />
                  </View>
                ))}
              </View>
            );
          })}
          {cards.length === 0 && live.length === 0 && !searching ? (
            <Empty
              icon="magnifyingglass"
              title="No results yet"
              body={searches.includes('stay') && missingDates
                ? 'Stay prices need dates. Add dates to a trip and they fill in here.'
                : category === 'flight' && !origin
                  ? 'Flights need a departure airport. Set your nearest airport in your travel profile.'
                  : 'Nothing matched that search. Try another place or category.'}
            />
          ) : null}
        </>
      ) : !typed && !trip ? (
        <Muted>Type a city to search, or pick a trip above.</Muted>
      ) : null}
      <Text style={styles.section}>Saved by you</Text>
      {visible.length === 0 ? <Empty icon="bookmark" title="Nothing saved yet" body="Save a stay or activity link to compare later. A saved link is not a booking and has no verified price." /> : null}
      {visible.map((listing) => (
        <View key={listing.id} style={styles.card}>
          <Text style={styles.cardTitle}>{listing.name}</Text>
          <Muted>{listing.category.replaceAll('_', ' ')} · Opens the provider. Vyago does not make the booking.</Muted>
          <Button label="Open on provider" tone="quiet" onPress={() => openListing(listing)} />
        </View>
      ))}
      <Button label="Save a link" onPress={() => setAdding(true)} />
      <Sheet visible={showGaps} title="Nights to book" onClose={() => setShowGaps(false)}>
        <Muted>
          {openNights} {openNights === 1 ? 'night has' : 'nights have'} no stay booked yet.
        </Muted>
        {gaps.map((gap) => (
          <View key={`${gap.spaceId}-${gap.start}`} style={styles.gapRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.gapTitle}>{gap.space}</Text>
              <Muted>
                {gap.nights} {gap.nights === 1 ? 'night' : 'nights'} · {prettyDay(gap.start)} → {prettyDay(gap.end)}
              </Muted>
            </View>
            <Button
              label="Open trip"
              tone="quiet"
              onPress={() => {
                setShowGaps(false);
                router.push(`/spaces/${gap.spaceId}`);
              }}
            />
          </View>
        ))}
      </Sheet>
      <Sheet visible={suggesting !== null} title="Send to which trip?" onClose={() => setSuggesting(null)}>
        {spaces.length === 0 ? <Muted>Create a trip first.</Muted> : null}
        {[...spaces].sort((a, b) => Number(b.id === trip?.id) - Number(a.id === trip?.id)).map((space) => (
          <Button key={space.id} label={space.title} tone="quiet" onPress={() => void suggest(space)} />
        ))}
        <Muted>It becomes an option in that trip's decisions, so everyone can vote. Nothing is booked.</Muted>
      </Sheet>
      <Sheet visible={adding} title="Save a link" onClose={() => setAdding(false)}>
        <Field label="Name" value={name} onChangeText={setName} placeholder="A place you found" />
        <Field label="Link" value={url} onChangeText={setUrl} placeholder="https://" keyboardType="url" />
        <Muted>This opens the provider later. It is not a booking, and the price is not stored.</Muted>
        <Button label="Save link" onPress={save} busy={busy} />
      </Sheet>
    </Screen>
  );
}

const styles = createStyles(() => ({
  title: { fontSize: 32, fontWeight: '800', color: theme.ink },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  scope: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 16, rowGap: 4, marginTop: 2 },
  alert: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' },
  alertDot: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: theme.clay, alignItems: 'center', justifyContent: 'center' },
  alertCount: { fontSize: 11, fontWeight: '800', color: '#1B1B1B' },
  gapRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: theme.line },
  gapTitle: { fontSize: 16, fontWeight: '700', color: theme.ink },
  fresh: { fontSize: 12, color: theme.muted },
  caveat: { fontSize: 13, fontWeight: '600', color: theme.clayDeep },
  providerError: { color: theme.danger, fontWeight: '600' },
  section: { fontSize: 18, fontWeight: '700', color: theme.ink, marginTop: 8 },
  notice: { color: theme.moss, fontWeight: '700' },
  cardRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chip: { fontSize: 12, fontWeight: '700', color: theme.moss, backgroundColor: theme.mossSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  card: { backgroundColor: theme.card, borderRadius: 18, padding: 14, gap: 6, borderWidth: 1, borderColor: theme.line },
  cardTitle: { fontSize: 17, fontWeight: '700', color: theme.ink },
  search: { backgroundColor: theme.card, borderRadius: 16, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 14 },
  searchInput: { height: 48, color: theme.ink, fontSize: 16 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { backgroundColor: theme.card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: theme.line },
  filterOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  filterText: { color: theme.ink, fontWeight: '600' },
  filterTextOn: { color: theme.onAccent },
  cityHead: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 },
  cityHeadText: { fontSize: 15, fontWeight: '700', color: theme.ink },
}));

function kindOf(category: string): 'transport' | 'activity' | 'stay' {
  if (category === 'flight' || category === 'ground') return 'transport';
  if (category === 'activity' || category === 'place') return 'activity';
  return 'stay';
}

function sectionLabel(category: string): string {
  return { stay: 'Stay', flight: 'Flight', ground: 'Train or bus', activity: 'Thing to do', place: 'Place' }[category] ?? category;
}

function providerName(id: string): string {
  return id.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase());
}
