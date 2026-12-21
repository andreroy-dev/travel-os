import { goBack } from '@/lib/nav';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { CityField } from '@/components/CityField';
import { isoDate } from '@/components/DateField';
import { DateRangeField } from '@/components/DateRangeField';
import { ChoicePicker, CurrencyPicker } from '@/components/Pickers';
import { Button, Chip, ChipRow, ErrorNote, Field, Muted, Screen } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { categoryGroup, isTravel, otherKinds, travelKinds } from '@/lib/bookingFields';
import { useSession } from '@/lib/session';
import type { Booking, Seat, TravelSpace } from '@/lib/types';

type Member = { user_id: string; display_name: string | null; username: string | null; is_you: boolean; space?: string };

const memberName = (m: Member) => (m.is_you ? 'You' : m.display_name || m.username || 'Someone');

// Travel first, then the other types; picking Travel opens the second picker (Flight, Bus, Train…).
const groups = [{ value: 'travel', label: 'Travel' }, ...otherKinds];
const statuses = ['confirmed', 'modified', 'planned', 'completed', 'cancelled'] as const;

function toDate(value: string | null): Date | null {
  if (!value) return null;
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** New date, same time of day as before (so check-in at 15:00 stays 15:00). */
function withDate(date: Date | null, original: string | null): string | null {
  if (!date) return null;
  const suffix = original && original.length > 10 ? original.slice(10) : 'T12:00:00';
  return `${isoDate(date)}${suffix}`;
}

export default function NewBookingScreen() {
  const { token } = useSession();
    const params = useLocalSearchParams<{ space?: string; id?: string }>();
  const editing = Boolean(params.id);
  const [original, setOriginal] = useState<Booking | null>(null);
  const [status, setStatus] = useState<(typeof statuses)[number]>('confirmed');
  const [spaces, setSpaces] = useState<TravelSpace[]>([]);
  const [spaceId, setSpaceId] = useState(params.space ?? '');
  const [category, setCategory] = useState<string>('flight');
  const [provider, setProvider] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [reference, setReference] = useState('');
  const [location, setLocation] = useState('');
  const [starts, setStarts] = useState<Date | null>(null);
  const [ends, setEnds] = useState<Date | null>(null);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Who the booking is for (trip members) and the seat each one has, for flights, trains, buses and ferries.
  const [members, setMembers] = useState<Member[]>([]);
  const [travellers, setTravellers] = useState<string[] | null>(null);
  const [seats, setSeats] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!token || !spaceId) return;
    api<Member[]>(`/travel-spaces/${spaceId}/members`, { token })
      .then((list) => setMembers(list.map((m) => ({ ...m, space: spaceId }))))
      .catch(() => setMembers([]));
  }, [token, spaceId]);

  useEffect(() => {
    if (!token) return;
    api<TravelSpace[]>('/travel-spaces', { token }).then(setSpaces).catch(() => setSpaces([]));
    if (!params.id) return;
    api<Booking>(`/bookings/${params.id}`, { token })
      .then((booking) => {
        setOriginal(booking);
        setSpaceId(booking.travel_space_id ?? '');
        setCategory(booking.category);
        setOrigin(String(booking.details?.origin ?? ''));
        setDestination(String(booking.details?.destination ?? ''));
        setProvider(booking.provider);
        setReference(booking.confirmation_reference ?? '');
        setLocation(booking.location_label ?? '');
        setStarts(toDate(booking.starts_at));
        setEnds(toDate(booking.ends_at));
        setAmount(booking.price_amount ?? '');
        if (booking.price_currency) setCurrency(booking.price_currency);
        setStatus(booking.status as (typeof statuses)[number]);
        // Seats already on the booking; else the seat read from the email.
        // Seats with nobody named (read from an email) share the '' key: "L4, U4".
        if (booking.seats?.length) {
          const next: Record<string, string> = {};
          for (const x of booking.seats) {
            const key = x.user_id ?? '';
            next[key] = next[key] ? `${next[key]}, ${x.seat}` : x.seat;
          }
          setSeats(next);
        } else if (typeof booking.details?.seat === 'string') setSeats({ '': booking.details.seat });
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load this booking.'));
  }, [token, params.id]);

  const travel = isTravel(category);
  // From/To are asked for ground and sea travel; flights keep their segments.
  const askRoute = travel && category !== 'flight' && category !== 'car_rental';

  // Members of the trip picked now (a stale list from another trip is ignored).
  const tripMembers = members.filter((m) => m.space === spaceId);
  const group = tripMembers.length > 1;
  const me = tripMembers.find((m) => m.is_you)?.user_id;
  // Who it is for: what was picked, else the booking's own list, else just you; only people on this trip.
  const picked = (travellers ?? original?.traveller_ids ?? (me ? [me] : [])).filter((id) => tripMembers.some((m) => m.user_id === id));
  const chosen = group ? (picked.length ? picked : me ? [me] : []) : [];
  const askSeats = travel && category !== 'car_rental' && category !== 'transfer';
  // One seat field per person on a group booking; a single field otherwise ("L4, U4" for several).
  const seatSlots: { key: string; label: string }[] = group
    ? tripMembers.filter((m) => chosen.includes(m.user_id)).map((m) => ({ key: m.user_id, label: `${memberName(m)}: seat` }))
    : [{ key: '', label: 'Seat' }];
  // Seats nobody is named in (from an email) go, in order, to the people without one yet.
  const loose = splitSeats(seats[''] ?? '');
  const seatFor: Record<string, string> = {};
  if (group) {
    // Fixed by who already had a seat, so typing in one field never shifts the others.
    const assigned = new Set((original?.seats ?? []).map((x) => x.user_id).filter(Boolean));
    let next = 0;
    for (const slot of seatSlots) {
      const fallback = assigned.has(slot.key) ? '' : loose[next++] ?? '';
      seatFor[slot.key] = seats[slot.key] ?? fallback;
    }
  } else {
    seatFor[''] = Object.entries(seats).map(([, v]) => v).filter((v) => v.trim()).join(', ');
  }

  function toggle(id: string) {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    if (next.length) setTravellers(next); // a booking is for at least one person
  }

  function seatList(): Seat[] | undefined {
    if (!askSeats) return undefined;
    const out: Seat[] = [];
    for (const slot of seatSlots) {
      for (const seat of splitSeats(seatFor[slot.key] ?? '')) out.push({ user_id: group ? slot.key : me ?? null, name: null, seat });
    }
    if (!out.length && !original?.seats?.length) return undefined;
    return out;
  }

  function people() {
    const seatsOut = seatList();
    return {
      ...(group && (travellers || !original) ? { traveller_ids: chosen } : {}),
      ...(seatsOut ? { seats: seatsOut } : {}),
    };
  }

  function routeDetails(base: Booking['details']) {
    if (!askRoute) return undefined;
    const next = { ...(base ?? {}) } as Record<string, unknown>;
    if (origin.trim()) next.origin = origin.trim();
    else delete next.origin;
    if (destination.trim()) next.destination = destination.trim();
    else delete next.destination;
    return next;
  }

  async function save() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      if (editing && original) {
        await api(`/bookings/${original.id}`, {
          method: 'PATCH',
          token,
          body: {
            travel_space_id: spaceId || null,
            category,
            provider,
            confirmation_reference: reference.trim() || null,
            location_label: location.trim() || null,
            starts_at: withDate(starts, original.starts_at),
            ends_at: withDate(ends, original.ends_at),
            price_amount: amount.trim() || null,
            price_currency: amount.trim() ? currency : null,
            status,
            ...(askRoute ? { details: routeDetails(original.details) } : {}),
            ...people(),
          },
        });
        goBack();
        return;
      }
      await api('/bookings', {
        token,
        body: {
          travel_space_id: spaceId || null,
          category,
          provider,
          confirmation_reference: reference.trim() || null,
          location_label: location.trim() || null,
          starts_at: starts ? `${isoDate(starts)}T12:00:00` : null,
          ends_at: ends ? `${isoDate(ends)}T12:00:00` : null,
          price_amount: amount.trim() || null,
          price_currency: amount.trim() ? currency : null,
          status: 'confirmed',
          ...(askRoute ? { details: routeDetails(null) } : {}),
          ...people(),
        },
      });
      goBack();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the booking.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: editing ? 'Edit booking' : 'Add booking' }} />
      <ChoicePicker
        label="Type"
        value={categoryGroup(category)}
        options={groups}
        onChange={(value) => setCategory(value === 'travel' ? (travel ? category : 'flight') : value)}
      />
      {travel ? (
        <ChoicePicker label="Travel by" value={category} options={travelKinds} onChange={setCategory} />
      ) : null}
      <Field label="Provider" value={provider} onChangeText={setProvider} placeholder="Airline, hotel, or operator" />
      {askRoute ? (
        <>
          <Field label="From" value={origin} onChangeText={setOrigin} placeholder="Bangalore" />
          <Field label="To" value={destination} onChangeText={setDestination} placeholder="Chennai" />
        </>
      ) : null}
      <Field label="Confirmation" value={reference} onChangeText={setReference} placeholder="ABC123" />
      {category === 'accommodation' ? (
        <CityField label="City" value={location} onChange={setLocation} token={token} placeholder="Start typing a city" />
      ) : (
        <Field label="Location" value={location} onChangeText={setLocation} placeholder="LIS → CDG" />
      )}
      <DateRangeField
        label="Dates"
        start={starts}
        end={ends}
        onChange={(from, to) => {
          setStarts(from);
          setEnds(to);
        }}
        placeholder="Choose the dates"
        firstPrompt="Tap the day it starts"
      />
      {group ? (
        <>
          <Muted>Who is this booking for?</Muted>
          <ChipRow>
            <Chip
              label="Everyone"
              selected={chosen.length === tripMembers.length}
              onPress={() => setTravellers(tripMembers.map((m) => m.user_id))}
            />
            {tripMembers.map((m) => (
              <Chip key={m.user_id} label={memberName(m)} selected={chosen.includes(m.user_id)} onPress={() => toggle(m.user_id)} />
            ))}
          </ChipRow>
        </>
      ) : null}
      {askSeats
        ? seatSlots.map((slot) => (
            <Field
              key={slot.key || 'seat'}
              label={slot.label}
              value={seatFor[slot.key] ?? ''}
              onChangeText={(value) => setSeats((current) => (group ? { ...current, [slot.key]: value } : { '': value }))}
              placeholder="14C"
            />
          ))
        : null}
      <Field label="Amount" value={amount} onChangeText={setAmount} placeholder="240" keyboardType="decimal-pad" />
      <CurrencyPicker value={currency} onChange={setCurrency} />
      {editing ? (
        <ChoicePicker
          label="Status"
          value={status}
          options={statuses.map((option) => ({ value: option, label: option }))}
          onChange={(value) => setStatus(value as (typeof statuses)[number])}
        />
      ) : null}
      {params.space && !editing ? null : (
      <ChoicePicker
        label="Travel space"
        value={spaceId}
        options={[{ value: '', label: 'Unassigned' }, ...spaces.map((space) => ({ value: space.id, label: space.title }))]}
        onChange={setSpaceId}
      />
      )}
      <ErrorNote message={error} />
      <Button label={editing ? 'Save changes' : 'Save booking'} onPress={save} busy={busy} />
    </Screen>
  );
}

function splitSeats(value: string) {
  return value
    .split(/\s*(?:,|&|\band\b)\s*/i)
    .map((seat) => seat.trim())
    .filter(Boolean);
}
