import { useState } from 'react';
import { Text, View } from 'react-native';

import { CityPlan, type PlanStop } from '@/components/CityPlan';
import { PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay } from '@/lib/dates';
import type { TravelSpace, TripCity, TripStop } from '@/lib/types';

function nightsOf(space: TravelSpace) {
  if (!space.start_date || !space.end_date) return null;
  const [a, b] = [space.start_date, space.end_date].map((d) => new Date(`${d}T00:00:00Z`).getTime());
  return Math.max(0, Math.round((b - a) / 86400000));
}

/**
 * The trip's cities above the itinerary ("Goa 3n · Mumbai 2n"), with an editor for the planned ones.
 * Booked cities come from bookings and take the nights they cover; planned cities fill the rest.
 * The plan is the whole trip: a booked city stays in it, so a booking in another city shows as a conflict.
 */
export function TripCitiesBar({
  token,
  space,
  stops,
  onSaved,
}: {
  token: string | null;
  space: TravelSpace;
  stops: TripStop[];
  onSaved: () => void;
}) {
  useScheme();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<PlanStop[]>([]);
  const [booked, setBooked] = useState<TripCity[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const total = nightsOf(space);

  async function edit() {
    if (!token) return;
    setError(null);
    try {
      const cities = await api<TripCity[]>(`/travel-spaces/${space.id}/cities`, { token });
      setBooked(cities.filter((c) => c.source === 'booking'));
      setPlan(
        cities
          .filter((c) => c.source === 'manual')
          .map((c) => ({ name: c.name, country_code: c.country_code, nights: c.nights ?? null, arrive_on: c.arrive_on, leave_on: c.leave_on })),
      );
      setOpen(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the cities.');
    }
  }

  async function save(force = false) {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/travel-spaces/${space.id}/cities${force ? '?force=true' : ''}`, {
        token,
        method: 'PUT',
        body: {
          cities: plan.map((s) => ({
            name: s.name,
            country_code: s.country_code,
            nights: s.nights,
            arrive_on: s.arrive_on ?? null,
            leave_on: s.leave_on ?? null,
          })),
        },
      });
      setOpen(false);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'needs_confirmation') {
        setBusy(false);
        const ok = await confirmAction('Change the dates?', `${err.message}`, 'Yes, change them');
        if (ok) await save(true);
        return;
      }
      // booking_conflict: a confirmed booking sits on those nights, so the message says to delete it first.
      setError(err instanceof ApiError ? err.message : 'Could not save the cities.');
    } finally {
      setBusy(false);
    }
  }

  const countries = Array.from(new Set([space.country_code ?? null, ...stops.map((s) => s.country_code), ...plan.map((s) => s.country_code)]));

  return (
    <View style={styles.bar}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.title}>Cities</Text>
        {stops.length ? (
          <Text style={styles.line}>
            {stops.map((s) => (s.nights ? `${s.name} ${s.nights}n` : s.name)).join(' · ')}
          </Text>
        ) : (
          <Muted>{total ? 'Add the cities you are staying in, and the nights in each.' : 'Add the cities you plan to stay in.'}</Muted>
        )}
        {error && !open ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <PressableScale onPress={() => void edit()} accessibilityLabel="Edit the trip's cities">
        <Text style={styles.edit}>{stops.length ? 'Edit' : 'Add'}</Text>
      </PressableScale>
      <Sheet
        visible={open}
        title="Cities on this trip"
        onClose={() => setOpen(false)}
        error={error}
        footer={<Button label="Save cities" onPress={() => void save()} busy={busy} />}
      >
        <View style={{ gap: 12 }}>
          {booked.length ? (
            <View style={{ gap: 4 }}>
              <Text style={styles.label}>From your bookings</Text>
              {booked.map((c) => (
                <Muted key={c.id}>
                  {c.name}
                  {c.arrive_on ? ` · ${prettyDay(c.arrive_on)}${c.leave_on && c.leave_on !== c.arrive_on ? ` to ${prettyDay(c.leave_on)}` : ''}` : ''}
                </Muted>
              ))}
            </View>
          ) : null}
          <CityPlan
            stops={plan}
            onChange={setPlan}
            countries={countries}
            totalNights={total}
            label={booked.length ? 'Your plan, in order (bookings set the dates of the cities they cover)' : 'Cities, in the order you visit them'}
          />
        </View>
      </Sheet>
    </View>
  );
}

const styles = createStyles(() => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.line,
    padding: 12,
  },
  title: { color: theme.muted, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  line: { color: theme.ink, fontSize: 15, fontWeight: '600' },
  label: { color: theme.muted, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  edit: { color: theme.moss, fontWeight: '700' },
  error: { color: theme.danger, fontSize: 13 },
}));
