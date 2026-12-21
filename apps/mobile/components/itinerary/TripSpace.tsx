/**
 * Trip space overview (Vyago redesign v1, boards 12.1 to 12.9). The screen follows the trip's dates:
 * before it is for planning ("Ready to go" in the last 48 hours), during it is today's plan, map and
 * tickets, after it is the memory book. The phase pill lets anyone peek at the other two.
 * Bookings, Calendar, Itinerary and Saved places open their own pages under /spaces/[id].
 */
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AskBar, AttentionRow, ItineraryRow, kindIcon, TRIP_TAB_BAR, TripTabBar } from '@/components/itinerary/parts';
import { photoFor } from '@/components/itinerary/open';
import { Cover, coverOf, LookBack, MemoriesBlock, SettleCard, useAfter } from '@/components/itinerary/PhaseAfter';
import { GlanceCard, ReadyCard, StartNote } from '@/components/itinerary/PhaseBefore';
import { NowCard, Rise, StartMoment, TodayMap, useNow } from '@/components/itinerary/PhaseDuring';
import { PhasePill, Shortcuts, type Shortcut } from '@/components/itinerary/PhasePill';
import { QuickViewSheet, AttachSheet, TimeSheet, useRowActions } from '@/components/itinerary/RowSheets';
import { itemDetail, itemTime, useTrip } from '@/components/itinerary/useTrip';
import { FloatingToast, PressableScale, SkeletonList, Toast } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import type { SpaceSummary } from '@/components/SpaceHub';
import { StaySearchSheet } from '@/components/StaySearchSheet';
import { createStyles, useScheme } from '@/components/theme';
import { radius, size, text } from '@/components/tokens';
import { TripAlertsSheet } from '@/components/TripAlerts';
import { AvatarStack, ErrorNote, IconButton, Muted, theme } from '@/components/ui';
import { canShareTrip } from '@/features/shareCards/entryLogic';
import { TripEndedPrompt } from '@/features/shareCards/TripEndedPrompt';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { addDays, deviceZone, prettyDay, weekday } from '@/lib/dates';
import { directionsUrl, openDirections } from '@/lib/directions';
import { success, tap } from '@/lib/haptics';
import { SHARE_CARDS } from '@/lib/flags';
import { goBack } from '@/lib/nav';
import { countByFilter, type RowFilter } from '@/lib/rowStatus';
import { leaveTrip } from '@/lib/leaveTrip';
import { useAiEnabled } from '@/lib/aiEnabled';
import { setCurrentTrip } from '@/lib/currentTrip';
import {
  countdownLabel,
  daysFrom,
  firstDeparture,
  inLastHours,
  phaseAt,
  readyToGo,
  timeIn,
  todayPlan,
  zoneOn,
  type PhaseName,
  type PhaseState,
  type ReadyRow,
  type Stop,
} from '@/lib/tripPhase';
import type { Booking, IngestResult, ItineraryItem, StayGap } from '@/lib/types';
import { useOnce } from '@/lib/useOnce';

type Member = { role: string; is_you: boolean; display_name?: string | null; name?: string | null; username?: string | null };
type MenuRow = { label: string; icon: SFSymbol; onPress: () => void; danger?: boolean };

const NO_DATES: PhaseState = { name: 'before', startsOn: null, endsOn: null, today: '', day: null, days: null, daysUntil: null };
/** Before the first plan of any day, so a preview of day 1 shows it all still to come. */
const LONG_AGO = new Date(0);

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
  const [peek, setPeek] = useState<PhaseName | null>(null);
  const [held, setHeld] = useState<{ key: string; state: PhaseState } | null>(null);
  const [welcomed, setWelcomed] = useState(false);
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

  // The phase is fixed while the screen is being looked at, so it never flips mid-scroll. Coming back
  // to the trip or to the app, or changing the dates, works it out again.
  const now = useNow();
  const release = useCallback(() => setHeld(null), []);
  useFocusEffect(release);
  useEffect(() => {
    const app = AppState.addEventListener('change', (next) => next === 'active' && release());
    return () => app.remove();
  }, [release]);
  const live = space ? phaseAt(space, now, deviceZone()) : null;
  const heldKey = `${live?.startsOn}|${live?.endsOn}`;
  if (live && held?.key !== heldKey) setHeld({ key: heldKey, state: live });
  const state = live ? (held?.key === heldKey && held.state.name !== live.name ? held.state : live) : NO_DATES;
  const view = peek ?? state.name;
  const archived = space?.status === 'archived';
  const isGroup = Boolean(space?.is_group) || trip.memberCount > 1;
  const started = useOnce(`trip-started:${id}`, trip.loaded && !archived && state.name === 'during' && view === 'during');
  const ended = useOnce(`trip-ended:${id}`, trip.loaded && !archived && state.name === 'after' && view === 'after');
  const after = useAfter(id, token, trip.loaded && view === 'after', isGroup, trip.alertsVersion);
  const cityOn = useCallback((date: string) => cityByDate.get(date)?.city, [cityByDate]);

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
  const sorted = [...rows].sort((a, b) => `${a.starts_on}${a.starts_at ?? '~'}`.localeCompare(`${b.starts_on}${b.starts_at ?? '~'}`));
  const slotOf = (item: ItineraryItem) => (item.slot_id ? slotById.get(item.slot_id) : undefined);
  const bookingOf = (item: ItineraryItem) => (item.booking_id ? bookingById.get(item.booking_id) : undefined);
  const iconOf = (item: ItineraryItem) => kindIcon(item.kind, (item.listing as { tab?: string } | null)?.tab);

  const cities = [...new Set(trip.days.map((d) => cityByDate.get(d)?.city).filter((c): c is string => Boolean(c)))];
  const cityLine = cities.length > 2 ? `${cities.slice(0, 2).join(', ')} +${cities.length - 2} cities` : cities.join(', ') || space?.destination_name || '';
  const dates = space?.start_date ? `${prettyDay(space.start_date)}${space.end_date ? ` → ${prettyDay(space.end_date)}` : ''}` : null;

  // Before: the last 48 hours swap planning for "Ready to go".
  const { startsOn } = state;
  const departure = firstDeparture(bookings, startsOn);
  const ready = view === 'before' && inLastHours(state, departure, now);
  const from = startsOn && startsOn > state.today ? startsOn : state.today;
  const next = sorted.filter((r) => (r.starts_on ?? '') >= from && (!ready || (r.starts_on ?? '') <= addDays(from, 1))).slice(0, ready ? 4 : 3);
  const firstNights = startsOn ? [0, 1, 2].map((n) => trip.nightByDate.get(addDays(startsOn, n))) : [];
  const firstNight = firstNights.find((n) => n && n.status !== 'transit');
  const transfer = departure
    ? rows.find((r) => (r.kind === 'transport' || r.kind === 'journey') && r.booking_id !== departure.id && startsOn && r.starts_on && daysFrom(startsOn, r.starts_on) >= 0 && daysFrom(startsOn, r.starts_on) <= 1)
    : undefined;
  const readyRows = ready
    ? readyToGo({
        documents: summary?.documents ?? null,
        packing: summary?.packing ?? null,
        firstStay: firstNight && firstNight.status !== 'gap' ? firstNight.title ?? 'Place to stay' : null,
        departure,
        transfer: transfer?.title ?? null,
        now,
      })
    : [];

  // During: today, or day 1 as a preview when someone peeks from outside the trip.
  const preview = view === 'during' && state.name !== 'during';
  const day = preview ? startsOn ?? state.today : state.today;
  const zone = zoneOn(space, items, day, deviceZone());
  const plan = todayPlan(items, bookingById, day, preview ? LONG_AGO : now, zone);
  const focus = plan.current ?? plan.next;
  const focusBooking = focus ? bookingOf(focus.item) : undefined;
  const clock = timeIn(now, zone);
  const nightsOpen = [day, addDays(day || '2000-01-01', 1)].filter((d) => trip.nightByDate.get(d)?.status === 'gap').length;
  const target = (stop: Stop) => ({ title: stop.item.title, latitude: stop.item.latitude, longitude: stop.item.longitude, address: stop.item.location_label });

  const dayNumber = preview ? 1 : state.day;
  const when =
    archived || view === 'after'
      ? null
      : view === 'before'
        ? countdownLabel(state, departure, now)
        : [dayNumber ? `Day ${dayNumber}${state.days ? ` of ${state.days}` : ''}` : null, cityByDate.get(day)?.city].filter(Boolean).join(' · ') || null;

  const openItinerary = (filter?: RowFilter) => go(`/spaces/${id}/itinerary${filter && filter !== 'all' ? `?filter=${filter}` : ''}`);
  const openItem = (item: ItineraryItem) => {
    tap();
    if (item.journey_id && item.booking_id) router.push({ pathname: '/bookings/[id]', params: { id: item.booking_id } });
    else if (item.journey_id) openItinerary();
    else setQuick(item);
  };
  const openReady = (key: ReadyRow['key']) => {
    if (key === 'wallet') go(`/wallet?space=${id}`);
    else if (key === 'packing') go(`/tools?space=${id}`);
    else if (key === 'checkin' && departure) go(`/bookings/${departure.id}`);
    else if (key === 'transfer') {
      if (transfer) openItem(transfer);
      else go(`/add-journey?spaceId=${id}`);
    } else if (firstNight?.status === 'gap' || !firstNight) {
      tap();
      const start = firstNight?.date ?? startsOn ?? '';
      router.push({ pathname: '/add-stay', params: { spaceId: id, start, end: start ? addDays(start, 1) : '' } });
    } else go(`/spaces/${id}/itinerary?day=${firstNight.date}`);
  };

  const links = {
    itinerary: { label: 'Itinerary', icon: 'calendar', onPress: () => openItinerary() },
    bookings: { label: 'Bookings', icon: 'doc', onPress: () => go(`/spaces/${id}/bookings`) },
    money: { label: 'Money', icon: 'eurosign', onPress: () => go(isGroup ? `/ledger/${id}` : `/expenses?space=${id}`) },
    wallet: { label: 'Wallet', icon: 'lock', onPress: () => go(`/wallet?space=${id}`) },
    packing: { label: 'Packing', icon: 'bag', onPress: () => go(`/tools?space=${id}`) },
    map: { label: 'Map', icon: 'map', onPress: () => go(view === 'during' && day ? `/map?space=${id}&day=${day}` : `/map?space=${id}&mode=itinerary`) },
    memories: { label: 'Memories', icon: 'photo.on.rectangle', onPress: () => go(`/memories/${id}`) },
  } satisfies Record<string, Shortcut>;
  const shortcuts: Shortcut[] =
    view === 'before'
      ? [links.itinerary, links.bookings, links.money, links.wallet, links.packing]
      : view === 'during'
        ? [links.map, links.itinerary, links.bookings, links.wallet, { ...links.memories, accent: 'coral' }]
        : [];
  const offScreen = Object.values(links).filter((l) => !shortcuts.some((sc) => sc.label === l.label));

  const gmailLabel = syncing ? 'Syncing Gmail…' : trip.gmail === 'connected' ? 'Sync Gmail now' : 'Connect Gmail';
  const menu: MenuRow[] = [
    { label: 'Add booking', icon: 'plus', onPress: () => go(`/new-booking?space=${id}`) },
    { label: 'Import a confirmation', icon: 'square.and.arrow.down', onPress: () => go(`/import-confirmation?space=${id}`) },
    { label: gmailLabel, icon: 'envelope', onPress: () => (trip.gmail === 'connected' ? (syncing ? undefined : void syncMail()) : go('/gmail')) },
    { label: 'Add travel between places', icon: 'tram', onPress: () => go(`/add-journey?spaceId=${id}`) },
    ...(view === 'during' ? [{ label: 'Add expense', icon: 'plus.circle', onPress: () => go(`/expenses?space=${id}`) } as MenuRow] : []),
    ...offScreen,
    { label: 'Calendar', icon: 'calendar', onPress: () => go(`/spaces/${id}/calendar`) },
    { label: 'Saved places', icon: 'mappin.and.ellipse', onPress: () => go(`/spaces/${id}/places`) },
    // Share cards (flag-gated): only once the trip has somewhere to show, the API's rule for an empty trip.
    ...(SHARE_CARDS && canShareTrip(cities.length, space?.destination_name)
      ? [{ label: 'Share trip', icon: 'square.and.arrow.up', onPress: () => go(`/share-card/${id}?entry=trip_menu`) } as MenuRow]
      : []),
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

  const askIdeas = () => {
    const city = cityByDate.get(day)?.city;
    tap();
    router.push({ pathname: '/(tabs)/companion', params: { space: id, prompt: `What could I do in my free time today${city ? ` in ${city}` : ''}?` } } as never);
  };
  const pill = <PhasePill state={state} view={view} onView={(name) => setPeek(name === state.name ? null : name)} onPhoto={view === 'after'} archived={archived} />;
  const askHint = view === 'during' ? 'Ask Vyago about today…' : 'Ask Vyago to change anything…';

  /** One plan. `lead` is the left column: the weekday in a run of days, the time on a single day. */
  const planRow = (item: ItineraryItem, lead: string, detail: string, last: boolean) => (
    <ItineraryRow
      key={item.id}
      time={lead}
      title={item.title}
      detail={detail}
      status={statusOf.get(item.id) ?? 'planned'}
      icon={iconOf(item)}
      photo={photoFor(item, slotOf(item))}
      last={last}
      onPress={() => openItem(item)}
      onLongPress={() => go(`/spaces/${id}/itinerary?day=${item.starts_on}`)}
    />
  );

  return (
    <View style={[styles.screen, { paddingTop: view === 'after' && space ? 0 : insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + TRIP_TAB_BAR + (view === 'after' ? 24 : size.askBar + 40) }]}
        refreshControl={<RefreshControl refreshing={trip.refreshing} onRefresh={trip.load} tintColor={theme.muted} />}>
        {view === 'after' && space ? (
          ended === 'wait' ? (
            <View style={{ paddingTop: insets.top }}>
              <SkeletonList count={3} />
            </View>
          ) : (
            <Cover
              source={coverOf(after.photos, token) ?? items.map((i) => photoFor(i, slotOf(i))).find((p): p is string => Boolean(p)) ?? null}
              topInset={insets.top}
              title={space.title}
              meta={[
                dates,
                cities.length ? `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}` : null,
                space.start_date && space.end_date ? nightsLabel(daysFrom(space.start_date, space.end_date)) : null,
                after.photos?.length ? `${after.photos.length} ${after.photos.length === 1 ? 'photo' : 'photos'}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              play={ended === 'play'}
              pill={pill}
              onBack={goBack}
              onShare={() => go(`/memories/${id}`)}
              onMore={() => setMore(true)}
            />
          )
        ) : (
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
        )}

        {!space ? <SkeletonList count={1} /> : null}
        {space && view !== 'after' ? (
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              {pill}
              {when ? <Text style={styles.when}>{when}</Text> : null}
            </View>
            <Text style={styles.title} numberOfLines={2}>{space.title}</Text>
            {view === 'before' ? <Text style={styles.meta}>{[dates, cityLine].filter(Boolean).join(' · ')}</Text> : null}
          </View>
        ) : null}

        <ErrorNote message={trip.error} />
        <Toast message={notice} />
        {archived ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>This space is archived</Text>
            <Muted>Hidden from your trips. Everything inside it is kept.</Muted>
          </View>
        ) : null}

        {view === 'before' ? (
          <>
            {ready ? <ReadyCard rows={readyRows} onRow={openReady} /> : <AttentionRow count={trip.alertCount} onPress={() => setAlertsOpen(true)} />}
            {ready ? null : trip.loaded ? <GlanceCard booked={counts.booked} toDecide={toDecide} open={counts.open} onPick={openItinerary} /> : <SkeletonList count={1} />}
            <Shortcuts items={shortcuts} />
            {startsOn && !ready && !archived && state.name === 'before' ? <StartNote startsOn={startsOn} /> : null}
            <SectionHead title={ready ? 'First 2 days' : 'Next 3 days'} link="Full itinerary" onPress={() => openItinerary()} />
            {!trip.loaded ? <SkeletonList count={3} /> : null}
            {trip.loaded && next.length === 0 ? (
              <PressableScale onPress={() => openItinerary()} style={styles.card}>
                <Text style={styles.cardTitle}>Nothing coming up yet</Text>
                <Muted>{aiOn ? 'Open the itinerary to add plans, or ask Vyago to draft your days.' : 'Open the itinerary to add plans.'}</Muted>
              </PressableScale>
            ) : null}
            {next.map((item, index) =>
              planRow(item, item.starts_on ? weekday(item.starts_on).slice(0, 3) : itemTime(item), nextDetail(item, bookingOf(item)), index === next.length - 1),
            )}
          </>
        ) : null}

        {view === 'during' ? (
          <>
            {!trip.loaded || started === 'wait' ? (
              <SkeletonList count={2} />
            ) : (
              <StartMoment play={started === 'play'} day={state.day}>
                <NowCard
                  plan={plan}
                  clock={clock}
                  day={dayNumber}
                  preview={preview}
                  photo={focus ? photoFor(focus.item, slotOf(focus.item)) : null}
                  icon={focus ? iconOf(focus.item) : 'calendar'}
                  detail={focus ? nextDetail(focus.item, focusBooking) : ''}
                  canDirect={Boolean(focus && directionsUrl(target(focus)))}
                  ticket={focusBooking ? (focusBooking.category === 'flight' ? 'Flight details' : 'Booking') : null}
                  onOpen={(stop) => openItem(stop.item)}
                  onDirections={(stop) => {
                    tap();
                    void openDirections(target(stop));
                  }}
                  onTicket={(stop) => go(`/bookings/${stop.item.booking_id}`)}
                  onMap={links.map.onPress}
                  onIdeas={aiOn && !preview ? () => askIdeas() : undefined}
                />
              </StartMoment>
            )}
            <AttentionRow count={preview ? 0 : nightsOpen} onPress={() => setAlertsOpen(true)} />
            <Shortcuts items={shortcuts} />
            {trip.loaded && started !== 'wait' ? (
              <>
                <SectionHead
                  title={`${preview ? 'Day 1' : 'Today'}${day ? ` · ${weekday(day).slice(0, 3)} ${prettyDay(day)}` : ''}`}
                  link="Full day"
                  onPress={() => go(`/spaces/${id}/itinerary?day=${day}`)}
                />
                <TodayMap stops={plan.stops} onPress={links.map.onPress} />
                {plan.stops.length === 0 ? (
                  <PressableScale onPress={() => go(`/spaces/${id}/itinerary?day=${day}`)} style={styles.card}>
                    <Text style={styles.cardTitle}>Nothing planned</Text>
                    <Muted>Open the day to add something.</Muted>
                  </PressableScale>
                ) : null}
                {plan.stops.map((stop, index) => (
                  <Rise key={stop.item.id} play={started === 'play'} index={index}>
                    <View style={stop.state === 'done' ? { opacity: 0.55 } : undefined}>
                      {planRow(stop.item, stop.time || 'Any', itemDetail(stop.item, bookingOf(stop.item)), index === plan.stops.length - 1)}
                    </View>
                  </Rise>
                ))}
              </>
            ) : null}
          </>
        ) : null}

        {view === 'after' && ended !== 'wait' ? (
          <>
            {space && canShareTrip(cities.length, space.destination_name) ? (
              <TripEndedPrompt
                tripId={id}
                title={space.title}
                endDate={space.end_date}
                onOpen={() => go(`/share-card/${id}?entry=trip_ended`)}
              />
            ) : null}
            <MemoriesBlock
              photos={after.photos}
              token={token}
              cityOn={cityOn}
              onAll={() => go(`/memories/${id}`)}
              onCity={(city) => go(`/memories/${id}?city=${encodeURIComponent(city)}`)}
            />
            <SettleCard owed={after.owed} onPress={() => go(`/ledger/${id}`)} />
            <LookBack onDiary={() => openItinerary()} onAgain={() => go('/new-space')} />
          </>
        ) : null}
      </ScrollView>

      {view !== 'after' ? (
        <View style={[styles.askWrap, { bottom: insets.bottom + TRIP_TAB_BAR + 10 }]}>
          <AskBar hint={askHint} onPress={() => actions.ask()} />
        </View>
      ) : null}
      <FloatingToast
        message={ended === 'play' && !welcomed ? 'Welcome back. Your trip is now a memory book.' : null}
        onHide={() => setWelcomed(true)}
        bottom={insets.bottom + TRIP_TAB_BAR + 16}
      />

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

const nightsLabel = (n: number) => `${n} ${n === 1 ? 'night' : 'nights'}`;

function SectionHead({ title, link, onPress }: { title: string; link: string; onPress: () => void }) {
  return (
    <View style={styles.cardHead}>
      <Text style={styles.section}>{title}</Text>
      <PressableScale onPress={onPress} accessibilityRole="link" accessibilityLabel={link} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text style={styles.link}>{link}</Text>
        <SymbolView name="chevron.right" size={12} tintColor={theme.mint} fallback={<View />} />
      </PressableScale>
    </View>
  );
}

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: theme.paper },
  body: { paddingHorizontal: 16, gap: 16 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 },
  when: { ...text.label, color: theme.muted },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '800', color: theme.ink, letterSpacing: -0.4 },
  meta: { ...text.body, color: theme.muted },
  card: { backgroundColor: theme.card, borderRadius: radius.card, padding: 16, gap: 12 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { ...text.row, color: theme.ink },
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
