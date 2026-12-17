/**
 * The full itinerary (Vyago redesign v1, spec 3.1–3.3, 4, 6 and 7): rows grouped by city, then by day,
 * with sticky day pills and a summary strip that filters. `?filter=booked|toDecide|open|planned` and
 * `?day=YYYY-MM-DD` open it pre-filtered or at a day. List, Day and Week (trip phases, board 12.6) are three
 * views of the same plan; during the trip it opens on Day.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SymbolView } from 'expo-symbols';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, Text, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AskBar,
  CityBand,
  DayHeader,
  DayPills,
  GapAlert,
  ItineraryRow,
  NightBand,
  OpenSlot,
  RowChip,
  SummaryStrip,
  kindIcon,
  type DayPill,
} from '@/components/itinerary/parts';
import { DayCalendar, WeekList } from '@/components/itinerary/DayCalendar';
import { openPlace, photoFor } from '@/components/itinerary/open';
import { AttachSheet, QuickViewSheet, RowMenuSheet, SwipeableItineraryRow, TimeSheet, useRowActions } from '@/components/itinerary/RowSheets';
import { useNow } from '@/components/itinerary/PhaseDuring';
import { Segments } from '@/components/itinerary/Segments';
import { itemDetail, itemTime, useTrip } from '@/components/itinerary/useTrip';
import { PressableScale, SkeletonList } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { StaySearchSheet } from '@/components/StaySearchSheet';
import { createStyles, useScheme } from '@/components/theme';
import { radius, size, text } from '@/components/tokens';
import { TripAlertsSheet } from '@/components/TripAlerts';
import { Button, ErrorNote, IconButton, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { deviceZone, prettyDay, weekday } from '@/lib/dates';
import { tap } from '@/lib/haptics';
import { goBack } from '@/lib/nav';
import { dayConfirmed, matchesFilter, todayOf, countByFilter, type RowFilter } from '@/lib/rowStatus';
import { useSession } from '@/lib/session';
import { phaseAt, timeIn, todayPlan, zoneOn } from '@/lib/tripPhase';
import type { CoverageNight, ItineraryItem, StayGap, StayMove } from '@/lib/types';

const TIP_KEY = 'vyago.itineraryTip.v1';

type Mode = 'list' | 'day' | 'week';
const MODES = [
  { value: 'list', label: 'List' },
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
] as const;

function parseFilter(value?: string): RowFilter {
  if (value === 'booked' || value === 'toDecide' || value === 'open') return value;
  if (value === 'planned') return 'open';
  return 'all';
}

function nightLabel(night: CoverageNight) {
  const progress = night.night_count && night.night_count > 1 ? ` · night ${night.night_index} of ${night.night_count}` : '';
  if (night.status === 'transit') return `Overnight travel · ${night.title}`;
  if (night.status === 'own_stay') return `Staying · ${night.title}${progress}`;
  return `Stay · ${night.title}${progress}`;
}

export default function ItineraryScreen() {
  useScheme();
  const params = useLocalSearchParams<{ id: string; filter?: string; day?: string }>();
  const id = String(params.id);
  const { token } = useSession();
  const insets = useSafeAreaInsets();
  const trip = useTrip(id, token);
  const { space, items, slots, bookings, coverage, dayPlan, statusOf, slotById, bookingById, nightByDate, gapByStart, moveByDate, cityByDate } = trip;
  const [filter, setFilter] = useState<RowFilter>(parseFilter(params.filter));
  const [activeDay, setActiveDay] = useState<string | null>(params.day ?? null);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [quick, setQuick] = useState<ItineraryItem | null>(null);
  const [menu, setMenu] = useState<ItineraryItem | null>(null);
  const [timeFor, setTimeFor] = useState<ItineraryItem | null>(null);
  const [attachFor, setAttachFor] = useState<ItineraryItem | null>(null);
  const [journey, setJourney] = useState<ItineraryItem | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [searchGap, setSearchGap] = useState<StayGap | null>(null);
  const [tip, setTip] = useState(false);
  const scrollRef = useRef<{ scrollTo: (o: { y: number; animated: boolean }) => void } | null>(null);
  const dayY = useRef(new Map<string, number>());
  const scrolledToParam = useRef(false);
  const now = useNow();
  const phase = space ? phaseAt(space, now, deviceZone()) : null;
  const during = phase?.name === 'during';
  const today = during ? phase.today : todayOf(now);
  const [picked, setMode] = useState<Mode | null>(null);
  // A link to a filter asks for the list; otherwise the trip itself decides until someone picks a view.
  const mode: Mode = picked ?? (during && !params.filter ? 'day' : 'list');
  const shownDay =
    activeDay && trip.days.includes(activeDay) ? activeDay : trip.days.includes(today) ? today : trip.days[0] ?? null;
  const focused = useRef('');
  // Once per day: later layouts (a refresh, the minute ticking) must not move the page.
  const focusDay = useCallback((day: string, y: number) => {
    if (focused.current === day) return;
    focused.current = day;
    scrollRef.current?.scrollTo({ y, animated: false });
  }, []);

  const actions = useRowActions({ token, spaceId: id, onChanged: trip.load, onError: (m) => trip.setError(m) });

  useEffect(() => {
    AsyncStorage.getItem(TIP_KEY)
      .then((seen) => setTip(!seen))
      .catch(() => setTip(false));
  }, []);

  function dismissTip(show?: boolean) {
    setTip(false);
    void AsyncStorage.setItem(TIP_KEY, '1').catch(() => undefined);
    if (show) {
      const first = items.find((i) => i.kind !== 'stay' && i.starts_on);
      if (first) setMenu(first);
    }
  }

  const dayItems = useMemo(() => {
    const map = new Map<string, ItineraryItem[]>();
    for (const item of items) {
      if (!item.starts_on || item.kind === 'stay') continue;
      map.set(item.starts_on, [...(map.get(item.starts_on) ?? []), item]);
    }
    return map;
  }, [items]);

  const counts = countByFilter(items.filter((i) => i.kind !== 'stay' && i.starts_on).map((i) => statusOf.get(i.id) ?? 'planned'));

  // Consecutive days in one city form a band (spec 3.3).
  const groups = useMemo(() => {
    const out: { city: string; days: string[] }[] = [];
    for (const day of trip.days) {
      const city = cityByDate.get(day)?.city || space?.destination_name || 'Your trip';
      const last = out[out.length - 1];
      if (last && last.city === city) last.days.push(day);
      else out.push({ city, days: [day] });
    }
    return out;
  }, [trip.days, cityByDate, space?.destination_name]);

  const pills: DayPill[] = trip.days.map((d) => ({
    date: d,
    weekday: weekday(d),
    day: String(Number(d.slice(8))),
    gaps: Boolean(gapByStart.get(d) || (moveByDate.get(d) && !moveByDate.get(d)?.has_transport)),
    dim: filter !== 'all' && !(dayItems.get(d) ?? []).some((i) => matchesFilter(statusOf.get(i.id) ?? 'planned', filter)),
  }));

  function jumpTo(day: string) {
    tap();
    setActiveDay(day);
    if (mode !== 'list') return;
    const group = groups.find((g) => g.days.includes(day));
    if (group && folded.has(group.city + group.days[0])) {
      setFolded((prev) => {
        const next = new Set(prev);
        next.delete(group.city + group.days[0]);
        return next;
      });
    }
    const at = dayInGroup.current.get(day);
    const y = at ? (groupY.current.get(at.groupKey) ?? 0) + at.y : dayY.current.get(day);
    if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
  }

  function onDayLayout(day: string, e: LayoutChangeEvent, groupKey: string) {
    const y = e.nativeEvent.layout.y;
    dayInGroup.current.set(day, { groupKey, y });
    dayY.current.set(day, (groupY.current.get(groupKey) ?? 0) + y);
    if (!scrolledToParam.current && params.day === day) {
      scrolledToParam.current = true;
      // A day lays out before its city group does, so the group's offset is read when the scroll runs.
      setTimeout(() => {
        const top = (groupY.current.get(groupKey) ?? 0) + y;
        dayY.current.set(day, top);
        scrollRef.current?.scrollTo({ y: Math.max(0, top - 8), animated: false });
      }, 120);
    }
  }
  const dayInGroup = useRef(new Map<string, { groupKey: string; y: number }>());
  const groupY = useRef(new Map<string, number>());

  function pressRow(item: ItineraryItem) {
    tap();
    // Spec 3.1: a booked flight or journey opens its booking; an unbooked journey opens its own sheet.
    if (item.journey_id) {
      if (item.booking_id) actions.router.push({ pathname: '/bookings/[id]', params: { id: item.booking_id } });
      else setJourney(item);
      return;
    }
    const booking = item.booking_id ? bookingById.get(item.booking_id) : undefined;
    if (booking?.category === 'flight' && item.booking_id) {
      actions.router.push({ pathname: '/bookings/[id]', params: { id: item.booking_id } });
      return;
    }
    setQuick(item);
  }

  function addJourney(move?: StayMove) {
    actions.router.push({
      pathname: '/add-journey',
      params: move ? { spaceId: id, date: move.date, from: move.from_city ?? move.from_title, to: move.to_city ?? move.to_title } : { spaceId: id },
    });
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

  async function removeStay(night: CoverageNight) {
    if (!token || !night.stay_id) return;
    const ok = await confirmAction('Remove this stay?', `"${night.title}" will be taken off your itinerary.`, 'Remove');
    if (!ok) return;
    try {
      await api(`/stays/${night.stay_id}`, { method: 'DELETE', token });
      await trip.load();
    } catch (err) {
      trip.setError(err instanceof ApiError ? err.message : 'Could not remove this stay.');
    }
  }

  const tripOn = !!space?.start_date && !!space.end_date && space.start_date <= today && today <= space.end_date;
  const nowLabel = `Now · ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const dates = space?.start_date && space.end_date ? `${prettyDay(space.start_date)} – ${prettyDay(space.end_date)}` : '';
  const noRows = trip.loaded && counts.all === 0 && trip.openSlots.length === 0;

  const cityOn = (day: string) => cityByDate.get(day)?.city || space?.destination_name || null;
  const topSub = (during && phase.day
    ? [phase.days ? `Day ${phase.day} of ${phase.days}` : `Day ${phase.day}`, cityOn(today)]
    : [space?.title, dates]
  )
    .filter(Boolean)
    .join(' · ');
  const aboutToday = during && mode === 'day' && shownDay === today;
  // The week that holds the chosen day, counted from the trip's first day.
  const weekFrom = shownDay ? Math.floor(trip.days.indexOf(shownDay) / 7) * 7 : 0;

  function changeMode(next: Mode) {
    focused.current = '';
    setMode(next);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  function renderCalendar(day: string) {
    const zone = zoneOn(space, items, day, deviceZone());
    const plan = todayPlan(items, bookingById, day, now, zone);
    return (
      <DayCalendar
        key={day}
        stops={plan.stops}
        statusOf={statusOf}
        detailOf={(item) => itemDetail(item, item.booking_id ? bookingById.get(item.booking_id) : undefined)}
        nowTime={during && day === today ? timeIn(now, zone) : null}
        past={day < today}
        onPress={pressRow}
        onLongPress={setMenu}
        onOpening={() => actions.ask()}
        day={day}
        onFocusY={focusDay}
      />
    );
  }

  function renderDay(day: string, groupKey: string) {
    const rows = [...(dayItems.get(day) ?? [])].sort((a, b) => (a.starts_at ?? '~').localeCompare(b.starts_at ?? '~'));
    const statuses = rows.map((r) => statusOf.get(r.id) ?? 'planned');
    const night = nightByDate.get(day);
    const gap = gapByStart.get(day);
    const move = moveByDate.get(day);
    const suggested = slots.filter((s) => s.day === day && s.status === 'open');
    const where = cityByDate.get(day);
    const lastDay = space?.end_date === day;
    const isToday = day === today;
    const nowIndex = isToday && tripOn ? rows.findIndex((r) => !r.starts_at || new Date(r.starts_at) > now) : -2;
    const sub = [
      prettyDay(day),
      where?.from_city ? `${where.from_city} → ${where.city}` : where?.departure && where.city ? `Leaving ${where.city}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    const nowLine = (
      <View key="now" style={styles.now} accessibilityLabel={nowLabel}>
        <View style={styles.nowDot} />
        <Text style={styles.nowText}>{nowLabel}</Text>
        <View style={styles.nowRule} />
      </View>
    );
    return (
      <View key={day} style={styles.day} onLayout={(e) => onDayLayout(day, e, groupKey)}>
        <DayHeader weekday={weekday(day)} sub={sub} today={isToday} confirmed={dayConfirmed(statuses)} />
        {move && !move.has_transport ? (
          <GapAlert label={`No travel to ${move.to_city ?? move.to_title} yet`} onPress={() => setAlertsOpen(true)} />
        ) : null}
        {rows.map((item, index) => {
          const status = statusOf.get(item.id) ?? 'planned';
          const slot = item.slot_id ? slotById.get(item.slot_id) : undefined;
          const booking = item.booking_id ? bookingById.get(item.booking_id) : undefined;
          const dim = filter !== 'all' && !matchesFilter(status, filter);
          return (
            <View key={item.id} style={dim ? { opacity: 0.4 } : undefined}>
              {index === nowIndex ? nowLine : null}
              <SwipeableItineraryRow item={item} actions={actions}>
                <ItineraryRow
                  time={itemTime(item)}
                  title={item.title}
                  detail={itemDetail(item, booking)}
                  status={status}
                  icon={kindIcon(item.kind, (item.listing as { tab?: string } | null)?.tab)}
                  photo={photoFor(item, slot)}
                  last={index === rows.length - 1 && !suggested.length}
                  onPress={() => pressRow(item)}
                  onLongPress={() => setMenu(item)}
                />
              </SwipeableItineraryRow>
            </View>
          );
        })}
        {nowIndex === -1 ? nowLine : null}
        {suggested.map((slot) => (
          <View key={slot.id} style={filter !== 'all' && filter !== 'toDecide' ? { opacity: 0.4 } : undefined}>
            <ItineraryRow
              time=""
              title={slot.title}
              detail={`${slot.suggested_by ?? 'Someone'} wants the group to decide`}
              status="toDecide"
              icon="person.3"
              onPress={() => actions.router.push(`/decision/${slot.id}` as never)}
              extras={<RowChip label="Vote" tone="coral" />}
            />
          </View>
        ))}
        {night && night.status !== 'gap' ? (
          <NightBand
            label={nightLabel(night)}
            transit={night.status === 'transit'}
            onPress={
              night.status === 'own_stay'
                ? () => void removeStay(night)
                : night.booking_id
                  ? () => actions.router.push({ pathname: '/bookings/[id]', params: { id: night.booking_id as string } })
                  : undefined
            }
          />
        ) : null}
        {gap ? (
          <GapAlert
            icon="bed.double"
            label={`${gap.nights} ${gap.nights === 1 ? 'night' : 'nights'} with nowhere to stay`}
            onPress={() => setAlertsOpen(true)}
          />
        ) : null}
        {lastDay && !rows.length && !night ? <Muted>Departure day.</Muted> : null}
        {!lastDay && !rows.length && !move && !suggested.length ? (
          <OpenSlot label="Whole day open · Add or ask Vyago" onPress={() => actions.ask()} />
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.top}>
        <IconButton icon="chevron.left" accessibilityLabel="Back" onPress={goBack} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.topTitle}>Itinerary</Text>
          <Text style={styles.topSub} numberOfLines={1}>{topSub}</Text>
        </View>
        <IconButton icon="map" accessibilityLabel="Show on map" onPress={actions.map} />
      </View>
      <ScrollView
        ref={scrollRef as never}
        stickyHeaderIndices={[0]}
        contentContainerStyle={{ paddingBottom: insets.bottom + size.askBar + 40 }}
        refreshControl={<RefreshControl refreshing={trip.refreshing} onRefresh={trip.load} tintColor={theme.muted} />}>
        <View style={styles.sticky}>
          {trip.days.length ? <Segments options={MODES} value={mode} onChange={changeMode} style={{ marginHorizontal: 16 }} /> : null}
          {trip.days.length ? <DayPills days={pills} active={mode === 'list' ? activeDay : shownDay} onPick={jumpTo} /> : null}
          {mode === 'list' || !trip.days.length ? (
            <SummaryStrip counts={counts} active={filter} onPick={(f) => { tap(); setFilter(f); }} />
          ) : null}
        </View>
        <View style={styles.body}>
          <ErrorNote message={trip.error} />
          {tip && mode === 'list' && counts.all > 0 ? (
            <View style={styles.tip}>
              <SymbolView name="hand.tap" size={18} tintColor={theme.mint} />
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.tipText}>Tap a row for a quick look. Hold for more. Swipe right to confirm, left to ask or remove.</Text>
                <View style={{ flexDirection: 'row', gap: 14 }}>
                  <PressableScale accessibilityRole="button" onPress={() => dismissTip()}>
                    <Text style={styles.tipAction}>Got it</Text>
                  </PressableScale>
                  <PressableScale accessibilityRole="button" onPress={() => dismissTip(true)}>
                    <Text style={styles.tipAction}>Show me</Text>
                  </PressableScale>
                </View>
              </View>
            </View>
          ) : null}
          {!trip.loaded ? <SkeletonList count={5} /> : null}
          {noRows ? (
            <View style={styles.empty}>
              <SymbolView name="calendar.badge.plus" size={32} tintColor={theme.muted} />
              <Text style={styles.emptyTitle}>Nothing on the itinerary yet</Text>
              <Muted>Ask Vyago to sketch your days, or add things you have found or booked.</Muted>
              <Button
                label="Draft my days with Vyago"
                onPress={() => actions.router.push({ pathname: '/(tabs)/companion', params: { space: id, prompt: 'Draft my days for this trip' } } as never)}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Button label="Browse" variant="secondary" width="full" onPress={() => actions.router.push('/(tabs)/discover' as never)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button label="Import" variant="secondary" width="full" onPress={() => actions.router.push({ pathname: '/new-booking', params: { space: id } } as never)} />
                </View>
              </View>
            </View>
          ) : null}
          {trip.loaded && !noRows && mode === 'day' && shownDay ? renderCalendar(shownDay) : null}
          {trip.loaded && !noRows && mode === 'week' ? (
            <WeekList
              days={trip.days.slice(weekFrom, weekFrom + 7)}
              today={today}
              stopsOn={(day) => todayPlan(items, bookingById, day, now, zoneOn(space, items, day, deviceZone())).stops}
              cityOn={cityOn}
              statusOf={statusOf}
              onPick={(day) => {
                tap();
                setActiveDay(day);
                changeMode('day');
              }}
            />
          ) : null}
          {trip.loaded && !noRows && (mode === 'list' || !trip.days.length)
            ? groups.map((group) => {
                const key = group.city + group.days[0];
                const open = !folded.has(key);
                const first = group.days[0];
                const last = group.days[group.days.length - 1];
                const nights = group.days.length - (last === space?.end_date ? 1 : 0);
                const sub = `${weekday(first).slice(0, 3)} ${prettyDay(first)}${first !== last ? ` – ${weekday(last).slice(0, 3)} ${prettyDay(last)}` : ''}${nights > 0 ? ` · ${nights} ${nights === 1 ? 'night' : 'nights'}` : ''}`;
                return (
                  <View key={key} onLayout={(e) => groupY.current.set(key, e.nativeEvent.layout.y)} style={{ gap: 8 }}>
                    {groups.length > 1 ? (
                      <CityBand
                        city={group.city}
                        sub={sub}
                        open={open}
                        onPress={() =>
                          setFolded((prev) => {
                            const next = new Set(prev);
                            if (next.has(key)) next.delete(key);
                            else next.add(key);
                            return next;
                          })
                        }
                      />
                    ) : null}
                    {open ? group.days.map((day) => renderDay(day, key)) : null}
                  </View>
                );
              })
            : null}
          {trip.loaded && !noRows ? (
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              <View style={{ flex: 1 }}>
                <Button label="Add to itinerary" icon="plus" width="full" onPress={() => setAddOpen(true)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="View on map" icon="map" variant="secondary" width="full" onPress={actions.map} />
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
      <View style={[styles.askWrap, { bottom: insets.bottom + 12 }]}>
        <AskBar hint={aboutToday ? 'Ask Vyago about today…' : undefined} onPress={() => actions.ask()} />
      </View>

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
      <RowMenuSheet
        item={menu}
        status={menu ? statusOf.get(menu.id) ?? 'planned' : 'planned'}
        actions={actions}
        onClose={() => setMenu(null)}
        onChangeTime={() => {
          setTimeFor(menu);
          setMenu(null);
        }}
        onAttach={() => {
          setAttachFor(menu);
          setMenu(null);
        }}
      />
      <TimeSheet item={timeFor} actions={actions} onClose={() => setTimeFor(null)} />
      <AttachSheet item={attachFor} bookings={bookings} actions={actions} onClose={() => setAttachFor(null)} />
      <Sheet visible={journey != null} title={journey?.title ?? ''} onClose={() => setJourney(null)}>
        {journey ? (
          <View style={{ gap: 10 }}>
            <Muted>{[journey.starts_on ? prettyDay(journey.starts_on) : null, itemTime(journey) || null, journey.location_label].filter(Boolean).join(' · ')}</Muted>
            <Muted>Travel you added between two places. Nothing is booked yet.</Muted>
            <Button label="Ask Vyago about this" variant="secondary" onPress={() => { const j = journey; setJourney(null); actions.ask(j); }} />
            <Button label="Remove journey" variant="danger" onPress={() => { const j = journey; setJourney(null); void actions.remove(j); }} />
          </View>
        ) : null}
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
          dayPlan={dayPlan}
          gaps={coverage?.gaps ?? []}
          moves={coverage?.moves ?? []}
          group={trip.memberCount > 1}
          onChanged={() => void trip.load()}
          onAddStay={(gap) => {
            setAlertsOpen(false);
            actions.router.push({ pathname: '/add-stay', params: { spaceId: id, start: gap.start, end: gap.end } });
          }}
          onFindStay={(gap) => {
            setAlertsOpen(false);
            setSearchGap(gap);
          }}
          onAddTravel={(move) => {
            setAlertsOpen(false);
            addJourney(move);
          }}
          onDismiss={(kind, key) => void dismissPrompt(kind, key)}
        />
      ) : null}
      <Sheet visible={addOpen} title="Add to the itinerary" onClose={() => setAddOpen(false)}>
        <View style={{ gap: 10 }}>
          <Muted>Search, open a result and tap Push to itinerary. Nobody has to vote.</Muted>
          {(
            [
              ['Restaurant (Google Places)', 'food'],
              ['Stay', 'stay'],
              ['Activity', 'activity'],
              ['Flight', 'flight'],
            ] as const
          ).map(([label, key]) => (
            <Button
              key={key}
              label={label}
              tone="quiet"
              onPress={() => {
                setAddOpen(false);
                actions.router.push({ pathname: '/(tabs)/discover', params: { tab: key } } as never);
              }}
            />
          ))}
          <Button
            label="Something I booked or know about"
            tone="quiet"
            onPress={() => {
              setAddOpen(false);
              actions.router.push({ pathname: '/new-booking', params: { space: id } } as never);
            }}
          />
        </View>
      </Sheet>
    </View>
  );
}

// Kept for the quick view's "Open place" (and old deep links).
export { openPlace };

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: theme.paper },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, gap: 8 },
  topTitle: { ...text.section, color: theme.ink },
  topSub: { ...text.detail, color: theme.muted },
  sticky: { backgroundColor: theme.paper, paddingVertical: 8, gap: 8, borderBottomWidth: 1, borderBottomColor: theme.line },
  body: { paddingHorizontal: 16, paddingTop: 12, gap: 14 },
  day: { gap: 4 },
  now: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 4 },
  nowDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.clay },
  nowText: { ...text.label, color: theme.clayDeep },
  nowRule: { flex: 1, height: 1.5, backgroundColor: theme.clay },
  tip: { flexDirection: 'row', gap: 10, backgroundColor: theme.surface2, borderRadius: radius.card, padding: 14 },
  tipText: { ...text.body, color: theme.ink },
  tipAction: { ...text.label, color: theme.mint },
  empty: { alignItems: 'stretch', gap: 10, backgroundColor: theme.card, borderRadius: radius.card, padding: 20, borderWidth: 1, borderColor: theme.line },
  emptyTitle: { ...text.title, color: theme.ink },
  askWrap: { position: 'absolute', left: 16, right: 16 },
}));
