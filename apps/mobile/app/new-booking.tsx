import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { isoDate } from '@/components/DateField';
import { DateRangeField } from '@/components/DateRangeField';
import { ChoicePicker, CurrencyPicker } from '@/components/Pickers';
import { Button, ErrorNote, Field, Screen } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { categoryGroup, isTravel, otherKinds, travelKinds } from '@/lib/bookingFields';
import { useSession } from '@/lib/session';
import type { Booking, TravelSpace } from '@/lib/types';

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
  const router = useRouter();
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
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load this booking.'));
  }, [token, params.id]);

  const travel = isTravel(category);
  // From/To are asked for ground and sea travel; flights keep their segments.
  const askRoute = travel && category !== 'flight' && category !== 'car_rental';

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
          },
        });
        router.back();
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
        },
      });
      router.back();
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
      <Field label="Location" value={location} onChangeText={setLocation} placeholder="LIS → CDG" />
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
      <ChoicePicker
        label="Travel space"
        value={spaceId}
        options={[{ value: '', label: 'Unassigned' }, ...spaces.map((space) => ({ value: space.id, label: space.title }))]}
        onChange={setSpaceId}
      />
      <ErrorNote message={error} />
      <Button label={editing ? 'Save changes' : 'Save booking'} onPress={save} busy={busy} />
    </Screen>
  );
}
