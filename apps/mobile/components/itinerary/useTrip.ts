/**
 * Shared trip data for the trip space and the full itinerary route (spec 6): the space, its itinerary,
 * bookings, stay coverage, the day plan, open decisions and the attention count. One cache key with the
 * trip space screen, so moving between the two is instant.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { tripAlertCount } from '@/components/TripAlerts';
import { ApiError, api } from '@/lib/api';
import { loadCached } from '@/lib/cache';
import { clock, dayShift, duration, minutesBetween, nightsBetween } from '@/lib/dates';
import { rowStatus, type RowStatus } from '@/lib/rowStatus';
import type {
  Booking,
  CoverageNight,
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

/** Every calendar day from start to end (at most 400). */
export function tripDays(start: string, end: string) {
  const days: string[] = [];
  const cursor = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  while (cursor <= last && days.length < 400) {
    const month = String(cursor.getMonth() + 1).padStart(2, '0');
    const day = String(cursor.getDate()).padStart(2, '0');
    days.push(`${cursor.getFullYear()}-${month}-${day}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

export function itemTime(item: ItineraryItem) {
  return item.starts_at ? clock(item.starts_at, item.timezone) : '';
}

/**
 * Spec 3.1 detail line. Flights: "HKG 19:35 → MUC 06:40 +1 · Ref X". Stays: "Check-in · 5 nights · Booking.com".
 * Anything else: "{category} · {place}".
 */
export function itemDetail(item: ItineraryItem, booking?: Booking | null): string {
  const kind = item.kind.toLowerCase();
  if (booking && (kind.includes('flight') || booking.category === 'flight')) {
    // Spec 1.1 / 3.1: "19:35 → 06:40 +1 · 1 stop". The title already names the cities, so no airport codes.
    const segs = booking.details?.segments ?? [];
    const last = segs[segs.length - 1];
    const dep = booking.starts_at ? clock(booking.starts_at, booking.timezone) : segs[0]?.departure_time ?? '';
    // Some imports store ends_at equal to starts_at; the last leg's arrival is the better answer then.
    const endsValid = !!booking.starts_at && !!booking.ends_at && booking.ends_at > booking.starts_at;
    const arr = endsValid ? clock(booking.ends_at!, booking.end_timezone ?? booking.timezone) : last?.arrival_time ?? '';
    const shift = endsValid ? dayShift(booking.starts_at, booking.timezone, booking.ends_at, booking.end_timezone ?? booking.timezone) : '';
    const stops = segs.length > 1 ? `${segs.length - 1} ${segs.length === 2 ? 'stop' : 'stops'}` : segs.length === 1 ? 'Direct' : '';
    const route = dep && arr ? `${dep} → ${arr}${shift ? ` ${shift}` : ''}` : dep;
    return [route, stops || null, booking.confirmation_reference ? `Ref ${booking.confirmation_reference}` : null].filter(Boolean).join(' · ');
  }
  if (kind === 'accommodation' || kind === 'stay') {
    const nights = item.starts_on && item.ends_on ? nightsBetween(item.starts_on, item.ends_on) : 0;
    return ['Check-in', nights > 0 ? `${nights} ${nights === 1 ? 'night' : 'nights'}` : null, booking?.provider ?? null]
      .filter(Boolean)
      .join(' · ');
  }
  const length = booking?.starts_at && booking.ends_at ? duration(minutesBetween(booking.starts_at, booking.ends_at)) : '';
  const category = item.kind.replaceAll('_', ' ');
  return [category.charAt(0).toUpperCase() + category.slice(1), length || null, item.location_label].filter(Boolean).join(' · ');
}

export function useTrip(id: string | undefined, token: string | null | undefined) {
  const [space, setSpace] = useState<TravelSpace | null>(null);
  const [items, setItems] = useState<ItineraryItem[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [coverage, setCoverage] = useState<StayCoverage | null>(null);
  const [dayPlan, setDayPlan] = useState<TripDays | null>(null);
  const [gmail, setGmail] = useState('disconnected');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);
  const [dateFix, setDateFix] = useState(false);
  const [memberCount, setMemberCount] = useState(1);
  const [canLeave, setCanLeave] = useState(false);

  useEffect(() => {
    if (!token || !id) return;
    api<{ role: string; is_you: boolean }[]>(`/travel-spaces/${id}/members`, { token })
      .then((m) => {
        setCanLeave(m.some((x) => x.is_you && x.role !== 'owner'));
        setMemberCount(m.length);
      })
      .catch(() => setCanLeave(false));
  }, [id, token]);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setRefreshing(true);
    try {
      const [nextSpace, nextBookings, plan, integration, nextCoverage, nextDays] = await loadCached(`space:${id}:${token}`, () =>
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
      setSlots(await api<Slot[]>(`/travel-spaces/${id}/slots`, { token }).catch(() => [] as Slot[]));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open this trip.');
    } finally {
      setRefreshing(false);
      setLoaded(true);
    }
  }, [token, id]);

  useFocusEffect(useCallback(() => void load(), [load]));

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

  const alertCount = tripAlertCount({ dayPlan, gaps: coverage?.gaps ?? [], moves: coverage?.moves ?? [], reviews: reviewCount, dateFix });

  const derived = useMemo(() => {
    const allDays =
      space?.start_date && space.end_date
        ? tripDays(space.start_date, space.end_date)
        : [...new Set(items.map((item) => item.starts_on).filter((value): value is string => Boolean(value)))].sort();
    const outside = new Set((dayPlan?.days ?? []).filter((d) => d.in_window === false).map((d) => d.date));
    const days = outside.size ? allDays.filter((value) => !outside.has(value)) : allDays;
    const openSlots = slots.filter((s) => s.status === 'open');
    const openSlotIds = new Set(openSlots.map((s) => s.id));
    const now = new Date();
    const statusOf = new Map<string, RowStatus>(items.map((item) => [item.id, rowStatus(item, now, openSlotIds)]));
    return {
      days,
      openSlots,
      statusOf,
      slotById: new Map(slots.map((slot) => [slot.id, slot])),
      bookingById: new Map(bookings.map((b) => [b.id, b])),
      nightByDate: new Map<string, CoverageNight>((coverage?.nights ?? []).map((night) => [night.date, night])),
      gapByStart: new Map<string, StayGap>((coverage?.gaps ?? []).map((gap) => [gap.start, gap])),
      moveByDate: new Map<string, StayMove>((coverage?.moves ?? []).map((move) => [move.date, move])),
      cityByDate: new Map<string, TripDay>((dayPlan?.days ?? []).map((d) => [d.date, d])),
    };
  }, [space, items, slots, bookings, coverage, dayPlan]);

  return {
    space,
    setSpace,
    items,
    slots,
    bookings,
    coverage,
    dayPlan,
    gmail,
    error,
    setError,
    refreshing,
    loaded,
    load,
    alertCount,
    alertsVersion,
    memberCount,
    canLeave,
    ...derived,
  };
}

export type Trip = ReturnType<typeof useTrip>;
