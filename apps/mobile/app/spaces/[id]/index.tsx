import { goBack } from '@/lib/nav';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { createStyles, useScheme } from '@/components/theme';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { FadePanel, PressableScale, SkeletonList, Toast } from '@/components/motion';
import { Button, DangerButton, ErrorNote, Muted, Screen, theme } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { TileState, suggestedLine } from '@/components/TileDecision';
import { planRef } from '@/components/discover/PlanActions';
import { putStash } from '@/lib/discover';
import { TripAlertsSheet, tripAlertCount } from '@/components/TripAlerts';
import { TripCitiesBar } from '@/components/TripCitiesBar';
import { SpaceCalendar } from '@/components/SpaceCalendar';
import { SpaceHub, type SpaceSummary } from '@/components/SpaceHub';
import { SpacePlaces } from '@/components/SpacePlaces';
import { StaySearchSheet } from '@/components/StaySearchSheet';
import { ApiError, api } from '@/lib/api';
import { loadCached } from '@/lib/cache';
import { bookingSections, isTravel, kindLabel } from '@/lib/bookingFields';
import { confirmAction } from '@/lib/confirm';
import { clock, localDay, prettyDay, weekday } from '@/lib/dates';
import { success, tap } from '@/lib/haptics';
import { leaveTrip } from '@/lib/leaveTrip';
import { useSession } from '@/lib/session';
import { REDESIGN_V1 } from '@/lib/flags';
import { TripSpace } from '@/components/itinerary/TripSpace';
import type {
  Booking,
  CoverageNight,
  IngestResult,
  Integration,
  ItineraryItem,
  Slot,
  StayCoverage,
  StayGap,
  StayMove,
  TravelSpace,
  TripDay,
  TripDays,
} from '@/lib/types';

const tabs = ['Itinerary', 'Calendar', 'Bookings', 'Places'] as const;
type SpaceTab = (typeof tabs)[number];

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function clockLabel(value: string | null, zone?: string | null) {
  return value ? clock(value, zone) : '';
}

function prettyDate(value: string, zone?: string | null) {
  const local = localDay(value, zone);
  const [year, month, day] = local.split('-');
  const monthIndex = Number(month) - 1;
  if (!year || !day || monthIndex < 0 || monthIndex > 11) return local;
  return `${Number(day)} ${months[monthIndex]} ${year}`;
}

function bookingRange(booking: Booking) {
  const start = booking.starts_at ? prettyDate(booking.starts_at, booking.timezone) : '';
  const end = booking.ends_at ? prettyDate(booking.ends_at, booking.end_timezone ?? booking.timezone) : '';
  if (start && end && start !== end) return `${start} to ${end}`;
  return start || end;
}

function tripDays(start: string, end: string) {
  const days: string[] = [];
  const cursor = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  // Long stays and open-ended spaces can run for months; coverage is computed up to 400 nights.
  while (cursor <= last && days.length < 400) {
    const month = String(cursor.getMonth() + 1).padStart(2, '0');
    const day = String(cursor.getDate()).padStart(2, '0');
    days.push(`${cursor.getFullYear()}-${month}-${day}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

/** Redesigned trip space by default; `?classic=1` (or the flag off) opens the classic tabbed screen. */
export default function SpaceDetailScreen() {
  const { id, classic } = useLocalSearchParams<{ id: string; classic?: string }>();
  const { token } = useSession();
  if (REDESIGN_V1 && !classic && id) return <TripSpace id={String(id)} token={token ?? null} />;
  return <LegacySpaceScreen />;
}

function LegacySpaceScreen() {
  useScheme();
  const { id, tab: tabParam } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { token } = useSession();
  const router = useRouter();
  const [space, setSpace] = useState<TravelSpace | null>(null);
  const [items, setItems] = useState<ItineraryItem[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [coverage, setCoverage] = useState<StayCoverage | null>(null);
  const [dayPlan, setDayPlan] = useState<TripDays | null>(null);
  const [tab, setTab] = useState<SpaceTab>(tabs.includes(tabParam as SpaceTab) ? (tabParam as SpaceTab) : 'Itinerary');
  const [summary, setSummary] = useState<SpaceSummary | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [searchGap, setSearchGap] = useState<StayGap | null>(null);
  // The itinerary row whose details are open (plans and journeys; bookings open their own screen).
  const [openItem, setOpenItem] = useState<ItineraryItem | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [gmail, setGmail] = useState<string>('disconnected');
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  // Counted here because the sheet's own sections only fetch while it is open.
  const [reviewCount, setReviewCount] = useState(0);
  const [dateFix, setDateFix] = useState(false);
  const [canLeave, setCanLeave] = useState(false);
  const [memberCount, setMemberCount] = useState(1);

  useEffect(() => {
    if (!token || !id) return;
    api<{ role: string; is_you: boolean }[]>(`/travel-spaces/${id}/members`, { token })
      .then((m) => {
        setCanLeave(m.some((x) => x.is_you && x.role !== 'owner'));
        setMemberCount(m.length);
      })
      .catch(() => setCanLeave(false));
  }, [id, token]);

  async function leave() {
    if (!token || !id) return;
    try {
      if (await leaveTrip(token, String(id))) router.replace('/(tabs)/trips' as never);
    } catch {
      setError('Could not leave this trip. Try again.');
    }
  }

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2400);
    return () => clearTimeout(timer);
  }, [notice]);

  const slotById = new Map(slots.map((slot) => [slot.id, slot]));

  const load = useCallback(async () => {
    if (!token || !id) return;
    setRefreshing(true);
    try {
      const [nextSpace, nextBookings, plan, integration, nextCoverage, nextDays] = await loadCached(
        `space:${id}:${token}`,
        () =>
          Promise.all([
            api<TravelSpace>(`/travel-spaces/${id}`, { token }),
            api<Booking[]>(`/bookings?travel_space_id=${id}`, { token }),
            api<{ items: ItineraryItem[] }>(`/itinerary?view=chronological&travel_space_id=${id}`, { token }),
            api<Integration>('/integrations/gmail', { token }),
            api<StayCoverage>(`/travel-spaces/${id}/coverage`, { token }),
            api<TripDays>(`/travel-spaces/${id}/days`, { token }),
          ]),
      );
      setGmail(integration.status);
      setCoverage(nextCoverage);
      setDayPlan(nextDays ?? null);
      setSpace(nextSpace);
      setBookings(nextBookings);
      setItems(plan.items ?? []);
      const [nextSummary, nextSlots] = await Promise.all([
        api<SpaceSummary>(`/travel-spaces/${id}/summary`, { token }),
        api<Slot[]>(`/travel-spaces/${id}/slots`, { token }).catch(() => [] as Slot[]),
      ]);
      setSummary(nextSummary);
      setSlots(nextSlots);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open this space.');
    } finally {
      setRefreshing(false);
      setLoaded(true);
    }
  }, [token, id]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function syncMail() {
    if (!token || !id) return;
    setSyncing(true);
    setError(null);
    try {
      const results = await api<IngestResult[]>(`/integrations/gmail/sync?travel_space_id=${id}`, {
        method: 'POST',
        token,
        body: {},
      });
      const filed = results.filter((item) => item.status === 'imported' && item.booking_id).length;
      await load();
      if (filed === 0) {
        setError('No bookings from the past year matched these dates.');
      } else {
        success();
        setNotice(filed === 1 ? 'Filed 1 booking.' : `Filed ${filed} bookings.`);
        setTab('Itinerary');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gmail sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  const alertsVersion = space
    ? `${space.start_date}|${space.end_date}|${bookings.map((b) => `${b.id}:${b.starts_at}:${b.ends_at}:${b.status}`).join(',')}`
    : '';

  useEffect(() => {
    if (!token || !id || !alertsVersion) return;
    let live = true;
    api<{ suggestion: unknown }>(`/travel-spaces/${id}/date-suggestion`, { token })
      .then((r) => live && setDateFix(Boolean(r.suggestion)))
      .catch(() => live && setDateFix(false));
    api<unknown[]>(`/reviews?travel_space_id=${id}`, { token })
      .then((r) => live && setReviewCount(Array.isArray(r) ? r.length : 0))
      .catch(() => live && setReviewCount(0));
    return () => {
      live = false;
    };
  }, [token, id, alertsVersion]);

  const alertCount = tripAlertCount({
    dayPlan,
    gaps: coverage?.gaps ?? [],
    moves: coverage?.moves ?? [],
    reviews: reviewCount,
    dateFix,
  });

  const allDays = space?.start_date && space.end_date
    ? tripDays(space.start_date, space.end_date)
    : [...new Set(items.map((item) => item.starts_on).filter((value): value is string => Boolean(value)))];
  // Someone who joins late or leaves early only sees the days they are there.
  const outside = new Set((dayPlan?.days ?? []).filter((d) => d.in_window === false).map((d) => d.date));
  const days = outside.size ? allDays.filter((value) => !outside.has(value)) : allDays;
  // Long trips are browsed a month at a time so the screen stays light.
  const longTrip = days.length > 45;
  const tripMonths = [...new Set(days.map((value) => value.slice(0, 7)))];
  const thisMonth = new Date().toISOString().slice(0, 7);
  const activeMonth = month ?? (tripMonths.includes(thisMonth) ? thisMonth : tripMonths[0] ?? null);
  const monthDays = longTrip && activeMonth ? days.filter((value) => value.startsWith(activeMonth)) : days;
  const visibleDays = day ? days.filter((value) => value === day) : monthDays;

  const nightByDate = new Map<string, CoverageNight>((coverage?.nights ?? []).map((night) => [night.date, night]));
  const gapByStart = new Map<string, StayGap>((coverage?.gaps ?? []).map((gap) => [gap.start, gap]));
  const moveByDate = new Map<string, StayMove>((coverage?.moves ?? []).map((move) => [move.date, move]));
  const cityByDate = new Map<string, TripDay>((dayPlan?.days ?? []).map((d) => [d.date, d]));

  async function archive() {
    if (!token || !id || !space) return;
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
      setError(err instanceof ApiError ? err.message : 'Could not archive this space.');
    }
  }

  async function restore() {
    if (!token || !id) return;
    try {
      setSpace(await api<TravelSpace>(`/travel-spaces/${id}/restore`, { method: 'POST', token, body: {} }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not restore this space.');
    }
  }

  async function removeStay(night: CoverageNight) {
    if (!token || !night.stay_id) return;
    const ok = await confirmAction('Remove this stay?', `"${night.title}" will be taken off your itinerary.`, 'Remove');
    if (!ok) return;
    try {
      await api(`/stays/${night.stay_id}`, { method: 'DELETE', token });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove this stay.');
    }
  }

  async function removeJourney(item: ItineraryItem, held = false) {
    if (!token || !item.journey_id) return;
    const ok = held || await confirmAction('Remove this journey?', `"${item.title}" will be taken off your itinerary.`, 'Remove');
    if (!ok) return;
    try {
      await api(`/journeys/${item.journey_id}`, { method: 'DELETE', token });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove this journey.');
    }
  }

  async function removePlan(item: ItineraryItem, held = false) {
    if (!token) return;
    const ok = held || await confirmAction('Remove this plan?', `"${item.title}" will be taken off the itinerary.`, 'Remove');
    if (!ok) return;
    try {
      await api(`/itinerary/plans/${item.id}`, { method: 'DELETE', token });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove this plan.');
    }
  }

  function addJourney(move?: StayMove) {
    router.push({
      pathname: '/add-journey',
      params: move
        ? { spaceId: id, date: move.date, from: move.from_city ?? move.from_title, to: move.to_city ?? move.to_title }
        : { spaceId: id },
    });
  }

  function addStay(gap: StayGap) {
    router.push({ pathname: '/add-stay', params: { spaceId: id, start: gap.start, end: gap.end } });
  }

  async function dismissPrompt(kind: 'gap' | 'move', key: string) {
    if (!token || !id) return;
    try {
      await api(`/travel-spaces/${id}/prompts/dismiss`, { method: 'POST', token, body: { kind, key } });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not hide that prompt.');
    }
  }

  return (
    <Screen safeTop onRefresh={load} refreshing={refreshing}>
      {space ? (
        <>
        <SpaceHub
          space={space}
          summary={summary}
          gmail={gmail}
          syncing={syncing}
          onSync={() => void syncMail()}
          onArchive={() => void archive()}
          onRestore={() => void restore()}
          canLeave={canLeave}
          onLeave={() => void leave()}
          alerts={alertCount}
          onAlerts={() => {
            tap();
            setAlertsOpen(true);
          }}
        />
        </>
      ) : (
        <SkeletonList count={2} />
      )}
      <View style={styles.segment}>
        {tabs.map((item) => (
          <PressableScale
            key={item}
            onPress={() => {
              tap();
              setTab(item);
            }}
            style={[styles.segmentItem, tab === item && styles.segmentOn]}>
            <Text style={[styles.segmentLabel, tab === item && styles.segmentLabelOn]}>{item}</Text>
          </PressableScale>
        ))}
      </View>
      <ErrorNote message={error} />
      <Toast message={notice} />
      {!loaded ? <SkeletonList count={4} /> : null}

      {loaded && tab === 'Itinerary' ? (
        <FadePanel panelKey={`itinerary-${day ?? 'all'}`}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
            {longTrip
              ? tripMonths.map((value) => {
                  const on = day === null && value === activeMonth;
                  const [y, m] = value.split('-');
                  return (
                    <PressableScale
                      key={value}
                      onPress={() => {
                        setDay(null);
                        setMonth(value);
                      }}
                      style={[styles.day, on && styles.dayOn]}>
                      <Text style={[styles.dayLabel, on && styles.dayLabelOn]}>{`${months[Number(m) - 1]} ${y.slice(2)}`}</Text>
                    </PressableScale>
                  );
                })
              : null}
            {longTrip ? null : (
              <PressableScale onPress={() => setDay(null)} style={[styles.day, day === null && styles.dayOn]}>
                <Text style={[styles.dayLabel, day === null && styles.dayLabelOn]}>All</Text>
              </PressableScale>
            )}
            {(longTrip ? [] : days).map((value) => (
              <PressableScale key={value} onPress={() => setDay(value)} style={[styles.day, day === value && styles.dayOn]}>
                <Text style={[styles.dayLabel, day === value && styles.dayLabelOn]}>{`${weekday(value).slice(0, 3)} ${Number(value.slice(8))}`}</Text>
              </PressableScale>
            ))}
          </ScrollView>
          {/* One city only: no Cities card, every day simply reads "In <city>". None yet, or several: show it. */}
          {space && dayPlan && new Set(dayPlan.stops.map((s) => s.name.toLowerCase())).size !== 1 ? (
            <TripCitiesBar token={token} space={space} stops={dayPlan.stops} onSaved={() => void load()} />
          ) : null}
          {visibleDays.length === 0 ? <Muted>Nothing on the itinerary yet.</Muted> : null}
          {visibleDays.map((dayKey) => {
            const dayItems = items.filter((item) => item.starts_on === dayKey && item.kind !== 'stay');
            const night = nightByDate.get(dayKey);
            const suggested = slots.filter((slot) => slot.day === dayKey && slot.status === 'open');
            const gap = gapByStart.get(dayKey);
            const move = moveByDate.get(dayKey);
            const where = cityByDate.get(dayKey);
            const lastDay = space?.end_date === dayKey;
            return (
              <View key={dayKey} style={styles.dayCard}>
                <View style={styles.dayHead}>
                  <Text style={styles.dayName}>{weekday(dayKey)}</Text>
                  <Text style={styles.dayDate}>{prettyDate(dayKey)}</Text>
                </View>
                {where?.city ? (
                  <View style={styles.dayCity}>
                    <Text style={styles.dayCityName}>
                      {where.from_city ? `${where.from_city} → ${where.city}` : where.departure ? `Leaving ${where.city}` : `In ${where.city}`}
                    </Text>
                    {where.next_city && where.next_on && !where.departure ? (
                      <Text style={styles.dayCityNext}>{`Next: ${where.next_city} from ${weekday(where.next_on).slice(0, 3)} ${Number(where.next_on.slice(8))}`}</Text>
                    ) : null}
                  </View>
                ) : null}
                {move && !move.has_transport ? (
                  <PressableScale onPress={() => setAlertsOpen(true)} style={styles.chip} accessibilityRole="button">
                    <Text style={styles.chipLabel}>{`No travel to ${move.to_city ?? move.to_title} yet`}</Text>
                    <Text style={styles.chipAction}>Sort out ›</Text>
                  </PressableScale>
                ) : null}
                {dayItems.map((item) => (
                  <PressableScale
                    key={item.id}
                    onPress={() => {
                      const slot = item.slot_id ? slotById.get(item.slot_id) : undefined;
                      const option = slot?.options?.[0];
                      // Plans pushed straight keep their tile; older decided ones borrow the suggested tile or the chosen option.
                      const pick = (item.listing ?? slot?.listing ?? (option ? {
                        provider: option.provider ?? 'Provider', external_id: option.provider_id ?? option.id, name: option.title || item.title,
                        price_amount: option.estimated_cost != null ? String(option.estimated_cost) : null, price_currency: option.currency ?? null,
                        price_basis: null, rating: null, booking_url: option.url ?? null, last_updated: new Date().toISOString(),
                        details: option.details ?? null, kind: slot?.kind, latitude: item.latitude, longitude: item.longitude, address: item.location_label,
                      } : { provider: 'Plan', external_id: item.id, name: item.title, price_amount: null, price_currency: null, price_basis: null, rating: null,
                        booking_url: null, last_updated: new Date().toISOString(), kind: item.latitude != null && item.longitude != null ? 'place' : item.kind === 'accommodation' ? 'stay' : item.kind === 'activity' ? 'activity' : 'place',
                        latitude: item.latitude, longitude: item.longitude, address: item.location_label })) as { name?: string; kind?: string; tab?: string };
                      // Flights keep their booking page; everything else (booked or not) opens the place's tile with photos.
                      if (item.journey_id) {
                        if (item.booking_id) router.push({ pathname: '/bookings/[id]', params: { id: item.booking_id } });
                        else setOpenItem(item);
                        return;
                      }
                      const stash = putStash({ listing: pick as never, listings: [pick as never], query: null });
                      const flight = pick.kind === 'flight' || pick.tab === 'flight';
                      router.push({ pathname: flight ? '/discover/flight' : '/discover/listing', params: { id: stash, plan: JSON.stringify(planRef(item)) } } as never);
                    }}
                    accessibilityLabel={`${item.title}, open details`}
                    style={styles.slot}>
                    <Text style={styles.slotTime}>{clockLabel(item.starts_at, item.timezone) || 'Any time'}</Text>
                    <View style={styles.rail}>
                      <View style={styles.dot} />
                    </View>
                    <View style={[styles.slotBody, item.booking_id ? styles.slotBooked : item.status === 'confirmed' ? styles.slotConfirmed : styles.slotPlanned]}>
                      <Text style={styles.itemTitle}>{item.title}</Text>
                      <Muted>
                        {item.kind === 'accommodation' ? 'Check-in' : item.kind.replaceAll('_', ' ')}
                        {item.location_label ? ` · ${item.location_label}` : ''}
                        {item.city && !(item.location_label ?? '').toLowerCase().includes(item.city.toLowerCase()) ? ` · ${item.city}` : ''}
                      </Muted>
                      <View style={styles.tags}>
                        <View style={[styles.tag, item.booking_id ? styles.tagBooked : item.status === 'confirmed' ? styles.tagConfirmed : styles.tagPlanned]}>
                          <Text style={[styles.tagLabel, (item.booking_id || item.status === 'confirmed') && styles.tagLabelOn]}>
                            {item.booking_id ? 'Booked' : item.status === 'confirmed' ? 'Confirmed · not booked yet' : 'Planned'}
                          </Text>
                        </View>
                        <Text style={styles.tagHint}>Details ›</Text>
                        {!item.booking_id && !item.journey_id ? (
                          <PressableScale accessibilityRole="button" accessibilityLabel={`Remove ${item.title} from the itinerary`} onPress={() => void removePlan(item)}>
                            <Text style={styles.tagHint}>Remove</Text>
                          </PressableScale>
                        ) : null}
                      </View>
                    </View>
                  </PressableScale>
                ))}
                {suggested.map((slot) => (
                  <PressableScale
                    key={slot.id}
                    onPress={() => router.push(`/decision/${slot.id}` as never)}
                    accessibilityRole="link"
                    accessibilityLabel={`${suggestedLine(slot)}: ${slot.title}. Open to decide.`}
                    style={styles.suggestion}>
                    <Text style={styles.suggestionText} numberOfLines={2}>
                      {`${slot.suggested_by ?? 'Someone'} has pushed a thing to be decided: `}
                      <Text style={styles.suggestionTitle}>{slot.title}</Text>
                    </Text>
                    <Text style={styles.chipAction}>Decide ›</Text>
                  </PressableScale>
                ))}
                {night && night.status !== 'gap' ? (
                  <NightRow
                    night={night}
                    onOpen={() => night.booking_id && router.push({ pathname: '/bookings/[id]', params: { id: night.booking_id } })}
                    onRemove={() => removeStay(night)}
                  />
                ) : null}
                {gap ? (
                  <PressableScale onPress={() => setAlertsOpen(true)} style={styles.chip} accessibilityRole="button">
                    <Text style={styles.chipLabel}>{`${gap.nights} ${gap.nights === 1 ? 'night' : 'nights'} with nowhere to stay`}</Text>
                    <Text style={styles.chipAction}>Sort out ›</Text>
                  </PressableScale>
                ) : null}
                {lastDay && !dayItems.length && !night ? <Muted>Departure day.</Muted> : null}
                {!lastDay && !dayItems.length && !move && !suggested.length ? (
                  <PressableScale onPress={() => router.push('/(tabs)/companion' as never)} style={styles.openSlot}>
                    <Text style={styles.openSlotTitle}>Open slot</Text>
                    <Muted>Nothing planned yet. Ask the assistant to suggest something.</Muted>
                  </PressableScale>
                ) : null}
              </View>
            );
          })}
          {visibleDays.length > 0 ? (
            <View style={styles.footer}>
              <PressableScale onPress={() => setAddOpen(true)} style={styles.addItem}>
                <Text style={styles.addItemLabel}>Add to itinerary</Text>
              </PressableScale>
              <PressableScale onPress={() => router.push(`/map?space=${id}&mode=itinerary` as never)} style={styles.viewMap}>
                <Text style={styles.viewMapLabel}>View on map</Text>
              </PressableScale>
            </View>
          ) : null}
        </FadePanel>
      ) : null}

      {loaded && tab === 'Bookings' ? (
        <FadePanel panelKey="bookings">
          {bookingSections
            .filter((section) => section.always || bookings.some((booking) => section.categories.includes(booking.category)))
            .map((section) => {
              const rows = bookings.filter((booking) => section.categories.includes(booking.category));
              return (
            <View key={section.label} style={styles.group}>
              <Text style={styles.section}>{section.label}</Text>
              {rows.length === 0 ? <Muted>None from your confirmations yet.</Muted> : null}
              {rows.map((booking) => (
                <PressableScale
                  key={booking.id}
                  onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: booking.id } })}
                  style={styles.item}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{booking.location_label || booking.provider}</Text>
                    <Muted>
                      {[
                        isTravel(booking.category) ? kindLabel(booking.category) : null,
                        booking.provider,
                        bookingRange(booking),
                        booking.confirmation_reference,
                        booking.status,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Muted>
                    {booking.price_amount ? (
                      <Muted>
                        {booking.price_currency ? `${booking.price_currency} ` : ''}
                        {booking.price_amount}
                      </Muted>
                    ) : null}
                  </View>
                </PressableScale>
              ))}
            </View>
              );
            })}
        </FadePanel>
      ) : null}

      {loaded && tab === 'Places' && token && id ? <SpacePlaces spaceId={id} token={token} start={space?.start_date} end={space?.end_date} /> : null}

      {loaded && tab === 'Calendar' && space?.start_date && space.end_date ? (
        <SpaceCalendar
          start={space.start_date}
          end={space.end_date}
          items={items}
          coverage={coverage}
          stops={dayPlan?.stops ?? []}
          onPickDay={(value) => {
            setDay(value);
            setTab('Itinerary');
          }}
        />
      ) : null}
      {token && id ? (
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
          version={alertsVersion}
          dayPlan={dayPlan}
          gaps={coverage?.gaps ?? []}
          moves={coverage?.moves ?? []}
          group={memberCount > 1}
          onChanged={() => void load()}
          onAddStay={(gap) => {
            setAlertsOpen(false);
            addStay(gap);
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
                router.push({ pathname: '/(tabs)/discover', params: { tab: key } } as never);
              }}
            />
          ))}
          <Button
            label="Something I booked or know about"
            tone="quiet"
            onPress={() => {
              setAddOpen(false);
              router.push({ pathname: '/new-booking', params: { space: id } } as never);
            }}
          />
        </View>
      </Sheet>
      <Sheet visible={openItem != null} title={openItem?.title ?? ''} onClose={() => setOpenItem(null)}>
        {openItem ? (
          <View style={{ gap: 10 }}>
            {(() => {
              const where = openItem.starts_on ? cityByDate.get(openItem.starts_on) : undefined;
              if (!where?.city) return null;
              return (
                <View style={styles.dayCity}>
                  <Text style={styles.dayCityName}>
                    {where.from_city ? `${where.from_city} → ${where.city}` : where.departure ? `Leaving ${where.city}` : `In ${where.city}`}
                  </Text>
                  {openItem.city && openItem.city !== where.city && openItem.city !== where.from_city ? (
                    <Text style={styles.dayCityNext}>{`This plan is in ${openItem.city}`}</Text>
                  ) : null}
                </View>
              );
            })()}
            <Muted>
              {[
                openItem.kind === 'accommodation' ? 'Check-in' : openItem.kind.replaceAll('_', ' '),
                openItem.starts_on ? prettyDay(openItem.starts_on) : null,
                clockLabel(openItem.starts_at, openItem.timezone) || null,
                openItem.location_label,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Muted>
            <Muted>
              {openItem.journey_id
                ? 'Travel you added between two places. No booking is attached.'
                : openItem.status === 'confirmed'
                  ? 'Confirmed plan. No booking is attached.'
                  : 'Proposed plan. Nothing is booked yet.'}
            </Muted>
            {openItem.location_label ? (
              <Button label="Show on map" tone="quiet" onPress={() => {
                setOpenItem(null);
                router.push(`/map?space=${id}&mode=itinerary` as '/map');
              }} />
            ) : null}
            <DangerButton
              label={openItem.journey_id ? 'Remove journey' : 'Remove plan'}
              accessibilityLabel={`Remove ${openItem.title} from the itinerary`}
              holdToConfirm
              onPress={() => {
                const item = openItem;
                setOpenItem(null);
                // Holding the button is the confirmation, so the dialog is skipped here.
                if (item.journey_id) void removeJourney(item, true);
                else void removePlan(item, true);
              }}
            />
          </View>
        ) : null}
      </Sheet>
      {loaded && tab === 'Calendar' && !(space?.start_date && space.end_date) ? (
        <Muted>Add start and end dates to this space to see a calendar.</Muted>
      ) : null}
    </Screen>
  );
}

function NightRow({ night, onOpen, onRemove }: { night: CoverageNight; onOpen: () => void; onRemove: () => void }) {
  useScheme();
  const progress = night.night_count && night.night_count > 1 ? ` · night ${night.night_index} of ${night.night_count}` : '';
  const label =
    night.status === 'transit'
      ? `Overnight travel: ${night.title}`
      : night.status === 'own_stay'
        ? `Staying: ${night.title}`
        : `Staying at ${night.title}`;
  return (
    <PressableScale onPress={night.status === 'own_stay' ? undefined : onOpen} style={styles.night}>
      <Text style={styles.nightIcon}>{night.status === 'transit' ? '⇢' : '☾'}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.nightTitle}>{label}</Text>
        <Muted>{night.status === 'own_stay' ? `Added by you${progress}` : `Tonight${progress}`}</Muted>
      </View>
      {night.status === 'own_stay' ? (
        <PressableScale onPress={onRemove}>
          <Text style={styles.remove}>Remove</Text>
        </PressableScale>
      ) : null}
    </PressableScale>
  );
}

const styles = createStyles(() => ({
  days: { flexDirection: 'row', gap: 8 },
  day: { backgroundColor: theme.card, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  dayOn: { backgroundColor: theme.moss },
  dayLabel: { color: theme.ink, fontWeight: '600' },
  dayLabelOn: { color: theme.onAccent },
  dayCard: { backgroundColor: theme.card, borderRadius: 22, padding: 14, gap: 10, borderWidth: 1, borderColor: theme.line },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  dayName: { color: theme.ink, fontSize: 18, fontWeight: '700' },
  dayDate: { color: theme.muted, fontWeight: '600' },
  dayCity: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 6, marginTop: -6 },
  dayCityName: { color: theme.moss, fontWeight: '700' },
  dayCityNext: { color: theme.muted, fontSize: 13 },
  slot: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  slotTime: { width: 48, color: theme.moss, fontWeight: '700', paddingTop: 12 },
  rail: { width: 12, alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.moss, marginTop: 16 },
  slotBody: { flex: 1, backgroundColor: theme.card, borderRadius: 18, padding: 12, gap: 4, borderWidth: 1, borderColor: theme.line },
  slotConfirmed: { borderColor: theme.moss, backgroundColor: theme.mossSoft },
  slotBooked: { borderColor: theme.moss, backgroundColor: theme.mossSoft, borderWidth: 2 },
  slotPlanned: { borderStyle: 'dashed', borderColor: theme.clay },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  tag: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, borderWidth: 1 },
  tagBooked: { backgroundColor: theme.moss, borderColor: theme.moss },
  tagConfirmed: { backgroundColor: theme.moss, borderColor: theme.moss },
  tagPlanned: { backgroundColor: 'transparent', borderColor: theme.line },
  tagLabel: { fontSize: 12, fontWeight: '700', color: theme.muted },
  tagLabelOn: { color: theme.onAccent },
  tagHint: { fontSize: 12, color: theme.muted },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.moss, backgroundColor: theme.mossSoft, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44 },
  suggestionText: { flex: 1, color: theme.ink, fontSize: 13 },
  suggestionTitle: { fontWeight: '700' },
  openSlot: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.clay, backgroundColor: theme.coralSoft, borderRadius: 18, padding: 14, gap: 2 },
  openSlotTitle: { color: theme.ink, fontWeight: '700', fontSize: 15 },
  footer: { flexDirection: 'row', gap: 10 },
  addItem: { flex: 1, backgroundColor: theme.moss, borderRadius: 999, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  addItemLabel: { color: theme.onAccent, fontWeight: '700', fontSize: 16 },
  viewMap: { flex: 1, borderRadius: 999, minHeight: 50, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: theme.moss },
  viewMapLabel: { color: theme.moss, fontWeight: '700', fontSize: 16 },
  chip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: theme.coralSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  chipLabel: { flex: 1, color: theme.ink, fontSize: 14, fontWeight: '600' },
  chipAction: { color: theme.clayDeep, fontSize: 13, fontWeight: '700' },
  item: { backgroundColor: theme.card, borderRadius: 18, padding: 14, flexDirection: 'row', gap: 8, alignItems: 'center' },
  itemTitle: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  clock: { color: theme.moss, fontWeight: '700' },
  segment: { flexDirection: 'row', backgroundColor: theme.mossSoft, borderRadius: 999, padding: 4 },
  segmentItem: { flex: 1, paddingVertical: 9, borderRadius: 999, alignItems: 'center' },
  segmentOn: { backgroundColor: theme.card, shadowColor: theme.shadow, shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segmentLabel: { color: theme.muted, fontWeight: '600', fontSize: 14 },
  segmentLabelOn: { color: theme.moss },
  note: { backgroundColor: theme.card, borderRadius: 18, padding: 16, gap: 6 },
  group: { gap: 8 },
  move: { backgroundColor: theme.card, borderRadius: 16, padding: 12, gap: 4, borderWidth: 1, borderColor: theme.line, borderStyle: 'dashed' },
  moveAction: { alignSelf: 'flex-start', marginTop: 4, backgroundColor: theme.mossSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  moveActionLabel: { color: theme.moss, fontWeight: '700' },
  manage: { gap: 8, marginTop: 12 },
  night: { backgroundColor: theme.mossSoft, borderRadius: 16, padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center' },
  nightIcon: { color: theme.moss, fontSize: 18, width: 22, textAlign: 'center' },
  nightTitle: { color: theme.ink, fontSize: 15, fontWeight: '600' },
  remove: { color: theme.danger, fontWeight: '600' },
  gap: { backgroundColor: theme.coralSoft, borderRadius: 18, padding: 16, gap: 8, borderWidth: 1, borderColor: theme.clay },
  gapActions: { gap: 8 },
  section: { fontSize: 18, fontWeight: '700', color: theme.ink, marginTop: 8, textTransform: 'capitalize' },
}));
