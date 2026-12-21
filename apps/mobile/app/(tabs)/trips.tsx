import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Appear, PressableScale, SharedTitle, SkeletonList } from '@/components/motion';
import { TripSuggestions } from '@/components/TripSuggestions';
import { Button, Chip, ChipRow, Empty, ListRow, Muted, RowGroup, Screen, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { loadCached } from '@/lib/cache';
import { confirmAction } from '@/lib/confirm';
import { prettyDate, prettyDay } from '@/lib/dates';
import { loadGmail } from '@/lib/gmail';
import { loadPlan, type PlanInfo } from '@/lib/plan';
import { TripLimitSheet, finishedTrips } from '@/components/paywall/moments';
import { openPaywall } from '@/lib/paywall';
import { useSession } from '@/lib/session';
import type { Booking, TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const filters = ['all', 'active', 'planning', 'completed', 'archived'] as const;
const filterLabels = { all: 'All', active: 'Active', planning: 'Planning', completed: 'Completed', archived: 'Archived' } as const;

function monthName(value: string) {
  const [y, m] = value.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

type Stat = { bookings: number; items: number; spend: string | null };

function progress(space: TravelSpace) {
  if (!space.start_date || !space.end_date) return null;
  const start = new Date(`${space.start_date}T00:00:00`).getTime();
  const end = new Date(`${space.end_date}T00:00:00`).getTime();
  if (end <= start) return null;
  return Math.max(0, Math.min(1, (Date.now() - start) / (end - start)));
}

export default function TripsScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [gmailConnected, setGmailConnected] = useState<boolean | null>(null);
  const [archived, setArchived] = useState<TravelSpace[]>([]);
  const [filter, setFilter] = useState<(typeof filters)[number]>('all');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const spin = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 135}deg` }] }));
  function toggleMenu(next: boolean) {
    setMenuOpen(next);
    spin.value = reduceMotion ? (next ? 1 : 0) : withTiming(next ? 1 : 0, { duration: 220 });
  }
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [stats, setStats] = useState<Record<string, Stat>>({});
  const [limitSheet, setLimitSheet] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setRefreshing(true);
    loadPlan(token).then(setPlan).catch(() => undefined);
    // Only offer to connect Gmail until at least one inbox is connected.
    loadGmail(token)
      .then((gmail) => setGmailConnected(gmail.status === 'connected'))
      .catch(() => undefined);
    try {
      const [live, old] = await loadCached(`trips:${token}`, () =>
        Promise.all([
          api<TravelSpace[]>('/travel-spaces', { token }),
          api<TravelSpace[]>('/travel-spaces?archived=true', { token }),
        ]),
      );
      setSpaces(live);
      setArchived(old);
      const now = new Date();
      const rows = await Promise.all(
        live.map(async (space) => {
          const [saved, plan, summary] = await Promise.all([
            api<Booking[]>(`/bookings?travel_space_id=${space.id}`, { token }),
            api<{ items: { id: string }[] }>(`/itinerary?view=chronological&travel_space_id=${space.id}`, { token }),
            api<{ currencies: { currency: string; combined: string }[] }>(
              `/living/summary?travel_space_id=${space.id}&year=${now.getFullYear()}&month=${now.getMonth() + 1}`,
              { token },
            ),
          ]);
          const money = summary.currencies.filter((row) => Number(row.combined) !== 0);
          return [
            space.id,
            {
              bookings: saved.filter((booking) => booking.status !== 'cancelled').length,
              items: plan.items?.length ?? 0,
              spend: money.length ? money.map((row) => `${row.currency} ${row.combined}`).join(' · ') : null,
            },
          ] as const;
        }),
      );
      setStats(Object.fromEntries(rows));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load trips.');
    } finally {
      setRefreshing(false);
      setLoaded(true);
    }
  }, [token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function restore(space: TravelSpace) {
    if (!token) return;
    const ok = await confirmAction(
      'Restore this space?',
      `"${space.title}" will move back to your Travel Spaces with all its bookings.`,
      'Restore',
    );
    if (!ok) return;
    try {
      await api(`/travel-spaces/${space.id}/restore`, { method: 'POST', token, body: {} });
      setFilter('all');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not restore this space.');
    }
  }

  const visible = (filter === 'archived' ? archived : spaces).filter((space) => {
    if (filter === 'all' || filter === 'archived') return true;
    // Planning until the first day of the trip, Active from then (older trips may still say "upcoming").
    if (filter === 'planning') return space.status === 'planning' || space.status === 'upcoming';
    return space.status === filter;
  });

  const cap = plan?.limits.max_spaces ?? null;
  const atLimit = plan != null && plan.plan !== 'premium' && cap != null && plan.use.active_spaces >= cap;

  return (
    <Screen compactTitle="Travel Spaces" safeTop onRefresh={load} refreshing={refreshing}>
      <View style={styles.top}>
        <View>
          <Text style={styles.title}>Travel Spaces</Text>
          <Muted>Trips, stays and journeys of any length</Muted>
        </View>
        <PressableScale style={styles.add} onPress={() => toggleMenu(!menuOpen)} accessibilityLabel="Add a trip">
          <Animated.View style={spinStyle}>
            <Text style={styles.addLabel}>+</Text>
          </Animated.View>
        </PressableScale>
      </View>
      {menuOpen ? (
        <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)}>
          <RowGroup>
            <ListRow
              icon="link"
              tint="teal"
              title="Join a Trip with an Invite Link"
              chevron
              onPress={() => {
                toggleMenu(false);
                router.push('/join' as never);
              }}
            />
            <ListRow
              icon="plus"
              tint="sky"
              title="Create a New Trip"
              chevron
              onPress={() => {
                toggleMenu(false);
                // At the cap, explain and offer a way out before the form, not after it.
                if (atLimit) setLimitSheet(true);
                else router.push('/new-space');
              }}
            />
          </RowGroup>
        </Animated.View>
      ) : null}
      <TripSuggestions token={token} reloadKey={refreshing ? 1 : 0} withSync={spaces.length === 0} />
      <ChipRow>
        {filters.map((item) => (
          <Chip key={item} label={filterLabels[item]} selected={filter === item} onPress={() => setFilter(item)} />
        ))}
      </ChipRow>
      {/* One dismissible suggestion instead of a stack of buttons (UI/UX plan 5). */}
      {loaded && gmailConnected === false ? (
        <RowGroup>
          <ListRow icon="envelope.fill" tint="sky" title="Connect Gmail" subtitle="Bookings arrive in your trips by themselves" chevron onPress={() => router.push('/gmail')} />
        </RowGroup>
      ) : null}
      {atLimit ? (
        <Animated.View entering={FadeIn.duration(240)} style={styles.limit} accessibilityRole="summary">
          <Text style={styles.limitTitle}>{`${plan?.use.active_spaces} of ${cap} active trips`}</Text>
          <Text style={styles.limitBody}>Archive a finished trip to start a new one, or go unlimited with Premium.</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button label="Archive a trip" variant="secondary" onPress={() => setLimitSheet(true)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Get Premium" onPress={() => openPaywall({ trigger: 'trips' })} />
            </View>
          </View>
        </Animated.View>
      ) : null}
      {error ? <Muted>{error}</Muted> : null}
      {!loaded ? <SkeletonList /> : null}
      {loaded
        ? visible.map((space, index) => {
            const featured = space.status === 'active';
            return (
              <Appear key={space.id} index={index}>
                <PressableScale onPress={() => router.push(`/spaces/${space.id}`)} style={[styles.card, featured && styles.featured]}>
                  <View style={styles.row}>
                    <Text style={[styles.badge, featured && styles.badgeOn]}>{space.status === 'upcoming' ? 'planning' : space.status}</Text>
                    <Text style={[styles.meta, featured && styles.onDark]}>{space.start_date ? prettyDate(space.start_date) : space.approx_month ? `Around ${monthName(space.approx_month)}` : 'No dates yet'}</Text>
                  </View>
                  <SharedTitle tag={`space-${space.id}`} style={[styles.cardTitle, featured && styles.onDark]}>
                    {space.title}
                  </SharedTitle>
                  <Text style={[styles.meta, featured && styles.onDark]}>
                    {[space.destination_name, space.start_date && space.end_date ? `${prettyDay(space.start_date)} → ${prettyDay(space.end_date)}` : null, space.kind.replaceAll('_', ' ')]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  {featured && progress(space) !== null ? (
                    <View style={styles.track}>
                      <View style={[styles.fill, { width: `${(progress(space) ?? 0) * 100}%` }]} />
                    </View>
                  ) : null}
                  {stats[space.id] ? (
                    <Text style={[styles.meta, featured && styles.onDark]}>
                      {stats[space.id].bookings} bookings · {stats[space.id].items} itinerary items
                      {stats[space.id].spend ? ` · ${stats[space.id].spend} this month` : ''}
                    </Text>
                  ) : null}
                  {space.status === 'archived' ? (
                    <PressableScale onPress={() => restore(space)} style={styles.restore}>
                      <Text style={styles.restoreLabel}>Restore to active</Text>
                    </PressableScale>
                  ) : null}
                </PressableScale>
              </Appear>
            );
          })
        : null}
      {loaded && visible.length === 0 ? (
        <Empty
          icon={filter === 'archived' ? 'archivebox' : 'airplane'}
          title={filter === 'archived' ? 'Nothing is archived' : filter === 'all' ? 'No trips yet' : 'No trips in this view'}
          body={filter === 'archived' ? 'Trips you archive wait here until you want them back.' : 'Start a trip with a place and a rough time. Dates can come later.'}
          action={filter === 'archived' ? undefined : 'Start a trip'}
          onAction={() => router.push('/new-space' as never)}
        />
      ) : null}
      <TripLimitSheet
        visible={limitSheet}
        onClose={() => setLimitSheet(false)}
        finished={finishedTrips(spaces)}
        onArchive={async (id) => {
          await api(`/travel-spaces/${id}/archive`, { method: 'POST', token, body: {} });
          void load();
        }}
        onRetry={() => router.push('/new-space')}
      />
    </Screen>
  );
}

const styles = createStyles(() => ({
  limit: { backgroundColor: theme.coralSoft, borderRadius: 20, padding: 16, gap: 8 },
  limitTitle: { color: theme.ink, fontSize: 18, fontWeight: '800' },
  limitBody: { color: theme.ink },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontSize: 32, fontWeight: '800', color: theme.ink },
  add: { width: 48, height: 48, borderRadius: 24, backgroundColor: theme.clay, alignItems: 'center', justifyContent: 'center' },
  addLabel: { color: theme.ink, fontSize: 28, lineHeight: 30 },
  restore: { alignSelf: 'flex-start', marginTop: 6, backgroundColor: theme.moss, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  restoreLabel: { color: theme.onAccent, fontWeight: '700' },
  card: { backgroundColor: theme.card, borderRadius: 22, padding: 16, gap: 6, borderWidth: 1, borderColor: theme.line },
  featured: { backgroundColor: theme.heroStrong, borderColor: theme.heroStrong },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  badge: { color: theme.moss, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  badgeOn: { color: theme.clayDeep },
  cardTitle: { fontSize: 22, fontWeight: '800', color: theme.ink },
  meta: { color: theme.muted },
  onDark: { color: theme.onHeroSoft },
  track: { height: 6, borderRadius: 99, backgroundColor: theme.heroTrack, marginTop: 8 },
  fill: { height: 6, borderRadius: 99, backgroundColor: theme.heroFill },
}));
