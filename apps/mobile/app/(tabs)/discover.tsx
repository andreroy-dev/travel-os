import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';

import { Sheet } from '@/components/Sheet';
import { Badge, Button, Empty, ErrorNote, Field, Muted, Screen, theme, timeAgo } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import type { StayCoverage, TravelSpace } from '@/lib/types';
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
  const [cards, setCards] = useState<ProviderCard[]>([]);
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [suggesting, setSuggesting] = useState<Suggestion | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [live, setLive] = useState<Listing[]>([]);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [listingQuery, setListingQuery] = useState<Record<string, unknown> | null>(null);
  const [searching, setSearching] = useState(false);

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

  const searchCategory = category === 'accommodation' || category === 'all' ? 'stay' : category;
  const searchable = ['stay', 'flight', 'activity', 'ground'].includes(searchCategory);
  const first = gaps[0];
  useEffect(() => {
    const text = query.trim();
    if (!token || !text || !searchable) {
      setCards([]);
      setLive([]);
      setFailed({});
      setListingQuery(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const qs = new URLSearchParams({ q: text, category: searchCategory });
        if (searchCategory === 'ground') {
          if (from.trim()) qs.set('origin', from.trim());
        } else if (origin) qs.set('origin', origin);
        if (country) qs.set('country', country);
        if (first) {
          qs.set('start', first.start);
          qs.set('end', first.end);
        }
        const out = await api<SearchOut>(`/inventory/search?${qs}`, { token });
        setCards(out.cards);
        setLive(out.listings);
        setFailed(out.errors ?? {});
        setListingQuery(out.query ?? null);
      } catch {
        setCards([]);
        setLive([]);
        setFailed({});
        setListingQuery(null);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [token, query, searchCategory, searchable, first, origin, country, from]);

  async function suggest(space: TravelSpace) {
    if (!token || !suggesting) return;
    try {
      await api(`/travel-spaces/${space.id}/suggest`, {
        token,
        body: {
          kind: searchCategory === 'flight' || searchCategory === 'ground' ? 'transport' : searchCategory === 'activity' ? 'activity' : 'stay',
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
                listing_query: listingQuery,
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
  const needle = query.trim().toLowerCase();
  const visible = saved.filter((listing) => {
    const matchesCategory = category === 'all' || listing.category === category;
    const matchesQuery = !needle || listing.name.toLowerCase().includes(needle);
    return matchesCategory && matchesQuery;
  });

  return (
    <Screen safeTop onRefresh={load}>
      <Text style={styles.title}>Discover</Text>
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
      {needle && searchable ? (
        <>
          <Text style={styles.section}>Where to look</Text>
          {Object.keys(failed).map((provider) => (
            <Text key={provider} style={styles.providerError} accessibilityRole="alert">
              {providerName(provider)} didn&apos;t respond, try again.
            </Text>
          ))}
          {live.map((item) => {
            const updated = timeAgo(item.last_updated);
            const caveat = item.price_label && /check live/i.test(item.price_label) ? item.price_label : null;
            return (
              <View key={`${item.provider}-${item.external_id}`} style={styles.card}>
                <View style={styles.cardRow}>
                  <Badge label={item.provider} tone="muted" />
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
                      })
                    }
                  />
                ) : null}
              </View>
            );
          })}
          {cards.map((card) => (
            <View key={card.provider_id} style={styles.card}>
              <View style={styles.cardRow}>
                <Text style={styles.cardTitle}>{card.provider}</Text>
                <Text style={styles.chip}>{card.kind}</Text>
              </View>
              <Muted>{card.disclosure}</Muted>
              <Button label="Search on provider" tone="quiet" onPress={() => Linking.openURL(card.url)} />
              <Button label="Send to trip" tone="quiet" onPress={() => setSuggesting({ title: `${card.provider}: ${query.trim()}`, provider: card.provider, url: card.url })} />
            </View>
          ))}
          {cards.length === 0 && live.length === 0 && !searching ? (
            <Empty
              icon="magnifyingglass"
              title="No results yet"
              body={searchCategory === 'stay' && !first
                ? 'Stay links need dates. Add dates to a trip with open nights and they fill in here.'
                : searchCategory === 'flight'
                  ? 'Flight links need a departure city. Set your nearest airport in your travel profile.'
                  : 'Nothing matched that search. Try another place or category.'}
            />
          ) : null}
        </>
      ) : null}
      <Text style={styles.section}>Nights still open</Text>
      {gaps.length === 0 ? <Muted>No open nights in your current spaces.</Muted> : null}
      {gaps.map((gap) => (
        <View key={`${gap.spaceId}-${gap.start}`} style={styles.card}>
          <Text style={styles.cardTitle}>{gap.space}</Text>
          <Muted>
            {gap.nights} {gap.nights === 1 ? 'night' : 'nights'} · {prettyDay(gap.start)} → {prettyDay(gap.end)}
          </Muted>
          <Button label="Open this space" tone="quiet" onPress={() => router.push(`/spaces/${gap.spaceId}`)} />
        </View>
      ))}
      <Text style={styles.section}>Saved by you</Text>
      {visible.length === 0 ? <Empty icon="bookmark" title="Nothing saved yet" body="Save a stay or activity link to compare later. A saved link is not a booking and has no verified price." /> : null}
      {visible.map((listing) => (
        <View key={listing.id} style={styles.card}>
          <Text style={styles.cardTitle}>{listing.name}</Text>
          <Muted>{listing.category.replaceAll('_', ' ')} · Opens the provider. Travel OS does not make the booking.</Muted>
          <Button label="Open on provider" tone="quiet" onPress={() => openListing(listing)} />
        </View>
      ))}
      <Button label="Save a link" onPress={() => setAdding(true)} />
      <Sheet visible={suggesting !== null} title="Send to which trip?" onClose={() => setSuggesting(null)}>
        {spaces.length === 0 ? <Muted>Create a trip first.</Muted> : null}
        {spaces.map((space) => (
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
}));

function providerName(id: string): string {
  return id.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase());
}
