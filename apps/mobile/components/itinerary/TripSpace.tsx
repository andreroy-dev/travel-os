/**
 * Trip space overview (Vyago redesign v1, spec 3.4 and 6, board 1.1): header, Needs attention,
 * "Trip at a glance" tiles that open the itinerary filtered, four shortcuts, the next three days
 * and the AskBar. Bookings, Calendar and Saved places open their own pages (/spaces/[id]/bookings, calendar, places).
 */
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AskBar, AttentionRow, ItineraryRow, kindIcon, TRIP_TAB_BAR, TripTabBar } from '@/components/itinerary/parts';
import { photoFor } from '@/components/itinerary/open';
import { QuickViewSheet, AttachSheet, TimeSheet, useRowActions } from '@/components/itinerary/RowSheets';
import { itemDetail, itemTime, useTrip } from '@/components/itinerary/useTrip';
import { PressableScale, SkeletonList, Toast } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import type { SpaceSummary } from '@/components/SpaceHub';
import { StaySearchSheet } from '@/components/StaySearchSheet';
import { createStyles, useScheme } from '@/components/theme';
import { radius, size, text } from '@/components/tokens';
import { TripAlertsSheet } from '@/components/TripAlerts';
import { AvatarStack, ErrorNote, IconButton, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay, weekday } from '@/lib/dates';
import { success, tap } from '@/lib/haptics';
import { goBack } from '@/lib/nav';
import { countByFilter, todayOf, type RowFilter } from '@/lib/rowStatus';
import { leaveTrip } from '@/lib/leaveTrip';
import { useAiEnabled } from '@/lib/aiEnabled';
import { setCurrentTrip } from '@/lib/currentTrip';
import type { Booking, IngestResult, ItineraryItem, StayGap } from '@/lib/types';

type Member = { role: string; is_you: boolean; display_name?: string | null; name?: string | null; username?: string | null };
type MenuRow = { label: string; icon: SFSymbol; onPress: () => void; danger?: boolean };

export function TripSpace({ id, token }: { id: string; token: string | null }) {
  useScheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const aiOn = useAiEnabled();
  const trip = useTrip(id, token);
  const { space, items, bookings, statusOf, slotById, bookingById, cityByDate } = trip;
  const [summary, setSummary] = useState<SpaceSummary | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const params = useLocalSearchParams<{ attention?: string }>();
  // Home's "things need attention" row opens the trip with its alerts sheet up.
  const [alertsOpen, setAlertsOpen] = useState(params.attention === '1');
  const [searchGap, setSearchGap] = useState<StayGap | null>(null);
  const [quick, setQuick] = useState<ItineraryItem | null>(null);
  const [timeFor, setTimeFor] = useState<ItineraryItem | null>(null);
  const [attachFor, setAttachFor] = useState<ItineraryItem | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const actions = useRowActions({ token, spaceId: id, onChanged: trip.load, onError: (m) => trip.setError(m) });

  // The summary feeds "In 13 days"; the members feed the avatars. Both refresh with the trip.
  useEffect(() => {
    if (!token || !trip.loaded) return;
    let live = true;
    api<SpaceSummary>(`/travel-spaces/${id}/summary`, { token })
      .then((s) => live && setSummary(s))
      .catch(() => undefined);
    api<Member[]>(`/travel-spaces/${id}/members`, { token })
      .then((m) => live && setNames(m.map((x) => x.display_name || x.name || x.username || '?')))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [id, token, trip.loaded, trip.alertsVersion]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2400);
    return () => clearTimeout(timer);
  }, [notice]);

  const go = (path: string) => {
    tap();
    router.push(path as never);
  };

  async function syncMail() {
    if (!token) return;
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

  async function archive() {
    if (!token || !space) return;
    const ok = await confirmAction(
      'Archive this space?',
      `"${space.title}" will move to Archived in Travel Spaces. Bookings and itinerary are kept, and you can restore it at any time.`,
      'Archive',
    );
    if (!ok) return;
    try {
      await api(`/travel-spaces/${id}/archive`, { method: 'POST', token, body: {} });
      goBack();
    } catch (err) {
      trip.setError(err instanceof ApiError ? err.message : 'Could not archive this space.');
    }
  }

  async function restore() {
    if (!token) return;
    try {
      trip.setSpace(await api(`/travel-spaces/${id}/restore`, { method: 'POST', token, body: {} }));
    } catch (err) {
      trip.setError(err instanceof ApiError ? err.message : 'Could not restore this space.');
    }
  }

  async function leave() {
    if (!token) return;
    try {
      if (await leaveTrip(token, id)) router.replace('/(tabs)/trips' as never);
    } catch {
      trip.setError('Could not leave this trip. Try again.');
    }
  }

  async function dismissPrompt(kind: 'gap' | 'move', key: string) {
    if (!token) return;
    try {
      await api(`/travel-spaces/${id}/prompts/dismiss`, { method: 'POST', token, body: { kind, key } });
      await trip.load();
    } catch (err) {
      trip.setError(err instanceof ApiError ? err.message : 'Could not hide that prompt.');
    }
  }

  const rows = items.filter((i) => i.kind !== 'stay' && i.starts_on);
  const counts = countByFilter(rows.map((i) => statusOf.get(i.id) ?? 'planned'));
  const toDecide = counts.toDecide + trip.openSlots.filter((s) => !rows.some((r) => r.slot_id === s.id)).length;
  const glanceTotal = Math.max(1, counts.booked + toDecide + counts.open);
  const isGroup = Boolean(space?.is_group) || trip.memberCount > 1;
  const archived = space?.status === 'archived';

  const s = summary ?? ({} as SpaceSummary);
  const when =
    s.days_until != null
      ? s.days_until === 0
        ? 'Starts today'
        : `In ${s.days_until} ${s.days_until === 1 ? 'day' : 'days'}`
      : s.day_number != null && s.total_days
        ? s.day_number > s.total_days
          ? 'Finished'
          : `Day ${s.day_number} of ${s.total_days}`
        : null;
  const phase = archived ? 'Archived' : s.days_until != null ? 'Planning' : s.day_number != null && s.total_days && s.day_number <= s.total_days ? 'On the trip' : s.day_number != null ? 'Finished' : 'Planning';
  const cities = [...new Set(trip.days.map((d) => cityByDate.get(d)?.city).filter((c): c is string => Boolean(c)))];
  const cityLine = cities.length > 2 ? `${cities.slice(0, 2).join(', ')} +${cities.length - 2} cities` : cities.join(', ') || space?.destination_name || '';
  const dates = space?.start_date ? `${prettyDay(space.start_date)}${space.end_date ? ` → ${prettyDay(space.end_date)}` : ''}` : null;

  // "Next 3 days": the first three rows from today (or the trip's start) on.
  const today = todayOf(new Date());
  const from = space?.start_date && space.start_date > today ? space.start_date : today;
  const next = [...rows]
    .filter((r) => (r.starts_on ?? '') >= from)
    .sort((a, b) => `${a.starts_on}${a.starts_at ?? '~'}`.localeCompare(`${b.starts_on}${b.starts_at ?? '~'}`))
    .slice(0, 3);

  const openItinerary = (filter?: RowFilter) => go(`/spaces/${id}/itinerary${filter && filter !== 'all' ? `?filter=${filter}` : ''}`);

  const shortcuts: { label: string; icon: SFSymbol; onPress: () => void }[] = [
    { label: 'Bookings', icon: 'doc', onPress: () => go(`/spaces/${id}/bookings`) },
    { label: 'Money', icon: 'eurosign', onPress: () => go(isGroup ? `/ledger/${id}` : `/expenses?space=${id}`) },
    { label: 'Docs', icon: 'lock', onPress: () => go('/wallet') },
    { label: 'Packing', icon: 'bag', onPress: () => go(`/tools?space=${id}`) },
  ];

  const gmailLabel = syncing ? 'Syncing Gmail…' : trip.gmail === 'connected' ? 'Sync Gmail now' : 'Connect Gmail';
  const menu: MenuRow[] = [
    { label: 'Add booking', icon: 'plus', onPress: () => go(`/new-booking?space=${id}`) },
    { label: 'Import a confirmation', icon: 'square.and.arrow.down', onPress: () => go(`/import-confirmation?space=${id}`) },
    { label: gmailLabel, icon: 'envelope', onPress: () => (trip.gmail === 'connected' ? (syncing ? undefined : void syncMail()) : go('/gmail')) },
    { label: 'Add travel between places', icon: 'tram', onPress: () => go(`/add-journey?spaceId=${id}`) },
    { label: 'Map', icon: 'map', onPress: () => go(`/map?space=${id}`) },
    { label: 'Memories', icon: 'photo.on.rectangle', onPress: () => go(`/memories/${id}`) },
    { label: 'Calendar', icon: 'calendar', onPress: () => go(`/spaces/${id}/calendar`) },
    { label: 'Saved places', icon: 'mappin.and.ellipse', onPress: () => go(`/spaces/${id}/places`) },
    ...(isGroup
      ? [
          { label: 'Decisions', icon: 'checkmark.seal', onPress: () => go(`/decisions/${id}`) } as MenuRow,
          { label: 'Activity', icon: 'clock.arrow.circlepath', onPress: () => go(`/activity/${id}`) } as MenuRow,
        ]
      : []),
    { label: 'People and invites', icon: 'person.badge.plus', onPress: () => go(`/people/${id}`) },
    { label: 'Edit name, dates and destination', icon: 'pencil', onPress: () => go(`/new-space?id=${id}`) },
    ...(trip.canLeave
      ? [{ label: 'Leave trip', icon: 'rectangle.portrait.and.arrow.right', onPress: () => void leave(), danger: true } as MenuRow]
      : [
          { label: 'Merge another space into this one', icon: 'arrow.triangle.merge', onPress: () => go(`/merge-space?id=${id}`) } as MenuRow,
          archived
            ? ({ label: 'Restore to active', icon: 'arrow.uturn.backward', onPress: () => void restore() } as MenuRow)
            : ({ label: 'Archive space', icon: 'archivebox', onPress: () => void archive(), danger: true } as MenuRow),
        ]),
  ];

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + TRIP_TAB_BAR + size.askBar + 40 }]}
        refreshControl={<RefreshControl refreshing={trip.refreshing} onRefresh={trip.load} tintColor={theme.muted} />}>
        <View style={styles.top}>
          <IconButton icon="chevron.left" accessibilityLabel="Back" onPress={goBack} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {names.length > 1 ? (
              <PressableScale onPress={() => go(`/people/${id}`)} accessibilityLabel="People on this trip">
                <AvatarStack names={names} size={30} max={3} />
              </PressableScale>
            ) : null}
            <IconButton icon="ellipsis" accessibilityLabel="More options" onPress={() => setMore(true)} />
          </View>
        </View>

        {space ? (
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={styles.phase}>
                <SymbolView name="clock" size={13} tintColor={theme.mint} />
                <Text style={styles.phaseText}>{phase}</Text>
              </View>
              {when ? <Text style={styles.when}>{when}</Text> : null}
            </View>
            <Text style={styles.title} numberOfLines={2}>{space.title}</Text>
            <Text style={styles.meta}>{[dates, cityLine].filter(Boolean).join(' · ')}</Text>
          </View>
        ) : (
          <SkeletonList count={1} />
        )}

        <ErrorNote message={trip.error} />
        <Toast message={notice} />
        {archived ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>This space is archived</Text>
            <Muted>Hidden from your trips. Everything inside it is kept.</Muted>
          </View>
        ) : null}

        <AttentionRow count={trip.alertCount} onPress={() => setAlertsOpen(true)} />

        {trip.loaded ? (
          <View style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.eyebrow}>TRIP AT A GLANCE</Text>
              <Text style={styles.hint}>Tap to filter</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {(
                [
                  ['booked', counts.booked, 'booked'],
                  ['toDecide', toDecide, 'to decide'],
                  ['open', counts.open, 'open'],
                ] as const
              ).map(([key, n, label]) => (
                <PressableScale
                  key={key}
                  onPress={() => openItinerary(key)}
                  accessibilityRole="button"
                  accessibilityLabel={`${n} ${label}, show in itinerary`}
                  style={styles.glance}>
                  <Text style={styles.glanceValue}>{n}</Text>
                  <Text style={styles.glanceLabel}>{label}</Text>
                </PressableScale>
              ))}
            </View>
            <View style={styles.bar}>
              <View style={{ flex: counts.booked / glanceTotal, backgroundColor: theme.mint }} />
              <View style={{ flex: toDecide / glanceTotal, backgroundColor: theme.clay }} />
              <View style={{ flex: counts.open / glanceTotal }} />
            </View>
          </View>
        ) : (
          <SkeletonList count={1} />
        )}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          {shortcuts.map((sc) => (
            <PressableScale key={sc.label} onPress={sc.onPress} accessibilityRole="button" accessibilityLabel={sc.label} style={styles.shortcut}>
              <SymbolView name={sc.icon} size={22} tintColor={sc.label === 'Money' ? theme.mint : theme.ink} />
              <Text style={styles.shortcutText}>{sc.label}</Text>
            </PressableScale>
          ))}
        </View>

        <View style={styles.cardHead}>
          <Text style={styles.section}>Next 3 days</Text>
          <PressableScale onPress={() => openItinerary()} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={styles.link}>Full itinerary</Text>
            <SymbolView name="chevron.right" size={12} tintColor={theme.mint} />
          </PressableScale>
        </View>
        {!trip.loaded ? <SkeletonList count={3} /> : null}
        {trip.loaded && next.length === 0 ? (
          <PressableScale onPress={() => openItinerary()} style={styles.card}>
            <Text style={styles.cardTitle}>Nothing coming up yet</Text>
            <Muted>Open the itinerary to add plans, or ask Vyago to draft your days.</Muted>
          </PressableScale>
        ) : null}
        {next.map((item, index) => (
          <ItineraryRow
            key={item.id}
            time={item.starts_on ? weekday(item.starts_on).slice(0, 3) : itemTime(item)}
            title={item.title}
            detail={nextDetail(item, item.booking_id ? bookingById.get(item.booking_id) : undefined)}
            status={statusOf.get(item.id) ?? 'planned'}
            icon={kindIcon(item.kind, (item.listing as { tab?: string } | null)?.tab)}
            photo={photoFor(item, item.slot_id ? slotById.get(item.slot_id) : undefined)}
            last={index === next.length - 1}
            onPress={() => {
              tap();
              if (item.journey_id && item.booking_id) router.push({ pathname: '/bookings/[id]', params: { id: item.booking_id } });
              else if (item.journey_id) openItinerary();
              else setQuick(item);
            }}
            onLongPress={() => go(`/spaces/${id}/itinerary?day=${item.starts_on}`)}
          />
        ))}
      </ScrollView>

      <View style={[styles.askWrap, { bottom: insets.bottom + TRIP_TAB_BAR + 10 }]}>
        <AskBar hint="Ask Vyago to change anything…" onPress={() => actions.ask()} />
      </View>

      <TripTabBar
        bottomInset={insets.bottom}
        showCompanion={aiOn}
        onCompanion={() => actions.ask()}
        onTab={(tab) => {
          if (tab === 'discover') {
            // Spec 10.2: Discover opened from inside a trip opens on that trip.
            setCurrentTrip(id);
            router.navigate('/(tabs)/discover' as never);
          } else if (tab === 'home') router.navigate('/(tabs)' as never);
          else if (tab === 'profile') router.navigate('/(tabs)/profile' as never);
          else router.navigate('/(tabs)/trips' as never);
        }}
      />

      <QuickViewSheet
        item={quick}
        slot={quick?.slot_id ? slotById.get(quick.slot_id) : undefined}
        status={quick ? statusOf.get(quick.id) ?? 'planned' : 'planned'}
        booking={quick?.booking_id ? bookingById.get(quick.booking_id) : undefined}
        actions={actions}
        onClose={() => setQuick(null)}
        onChangeTime={() => {
          setTimeFor(quick);
          setQuick(null);
        }}
        onAttach={() => {
          setAttachFor(quick);
          setQuick(null);
        }}
      />
      <TimeSheet item={timeFor} actions={actions} onClose={() => setTimeFor(null)} />
      <AttachSheet item={attachFor} bookings={bookings} actions={actions} onClose={() => setAttachFor(null)} />

      <Sheet visible={more} title={space?.title ?? 'Trip'} onClose={() => setMore(false)}>
        <View style={{ gap: 2 }}>
          {menu.map((row) => (
            <PressableScale
              key={row.label}
              accessibilityRole="button"
              onPress={() => {
                setMore(false);
                row.onPress();
              }}
              style={styles.menuRow}>
              <SymbolView name={row.icon} size={18} tintColor={row.danger ? theme.danger : theme.ink} />
              <Text style={[styles.menuText, row.danger && { color: theme.danger }]}>{row.label}</Text>
            </PressableScale>
          ))}
        </View>
      </Sheet>

      {token ? (
        <StaySearchSheet
          spaceId={id}
          token={token}
          gap={searchGap}
          defaultCity={(searchGap && cityByDate.get(searchGap.start)?.city) || space?.destination_name || ''}
          onClose={() => setSearchGap(null)}
        />
      ) : null}
      {space ? (
        <TripAlertsSheet
          visible={alertsOpen}
          onClose={() => setAlertsOpen(false)}
          token={token}
          spaceId={space.id}
          version={trip.alertsVersion}
          dayPlan={trip.dayPlan}
          gaps={trip.coverage?.gaps ?? []}
          moves={trip.coverage?.moves ?? []}
          group={trip.memberCount > 1}
          onChanged={() => void trip.load()}
          onAddStay={(gap) => {
            setAlertsOpen(false);
            router.push({ pathname: '/add-stay', params: { spaceId: id, start: gap.start, end: gap.end } });
          }}
          onFindStay={(gap) => {
            setAlertsOpen(false);
            setSearchGap(gap);
          }}
          onAddTravel={(move) => {
            setAlertsOpen(false);
            router.push({
              pathname: '/add-journey',
              params: { spaceId: id, date: move.date, from: move.from_city ?? move.from_title, to: move.to_city ?? move.to_title },
            });
          }}
          onDismiss={(kind, key) => void dismissPrompt(kind, key)}
        />
      ) : null}
    </View>
  );
}

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: theme.paper },
  body: { paddingHorizontal: 16, gap: 16 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 },
  phase: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: theme.mossFill, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  phaseText: { ...text.label, color: theme.mint },
  when: { ...text.label, color: theme.muted },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '800', color: theme.ink, letterSpacing: -0.4 },
  meta: { ...text.body, color: theme.muted },
  card: { backgroundColor: theme.card, borderRadius: radius.card, padding: 16, gap: 12 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { ...text.row, color: theme.ink },
  eyebrow: { ...text.eyebrow, color: theme.muted },
  hint: { ...text.detail, color: theme.muted },
  glance: { flex: 1, backgroundColor: theme.surface2, borderRadius: radius.row, padding: 12, gap: 2 },
  glanceValue: { fontSize: 24, fontWeight: '800', color: theme.ink },
  glanceLabel: { ...text.detail, color: theme.muted },
  bar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: theme.line },
  shortcut: { flex: 1, backgroundColor: theme.card, borderRadius: radius.row, paddingVertical: 14, alignItems: 'center', gap: 8 },
  shortcutText: { ...text.label, color: theme.ink },
  section: { ...text.section, color: theme.ink },
  link: { ...text.label, color: theme.mint },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  menuText: { ...text.body, color: theme.ink },
  askWrap: { position: 'absolute', left: 16, right: 16 },
}));

/** The time goes in front of the detail, unless the detail already opens with it (flights: "19:35 → 06:00 +1"). */
function nextDetail(item: ItineraryItem, booking?: Booking) {
  const time = itemTime(item);
  const detail = itemDetail(item, booking);
  return time && !detail.startsWith(time) ? [time, detail].filter(Boolean).join(' · ') : detail;
}
