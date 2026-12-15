import { goBack } from '@/lib/nav';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';

import { DateField, TimeField, dateFromIso, isoDate } from '@/components/DateField';
import { DateRangeField, nightsBetween } from '@/components/DateRangeField';
import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { DECISION_KINDS } from '@/components/discover/sheets';
import { Button, Chip, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Slot, TravelSpace, TripCity, TripDays } from '@/lib/types';

/**
 * Make a decision: pick its type and name the question. The trip dates must be set first, and every
 * date is picked in a calendar modal, inside the trip. A stay takes a check-in and check-out (tap once
 * for the start, again for the end); a flight a day; an activity or a meal a day and a time.
 */
export default function NewDecisionScreen() {
  useScheme();
  const params = useLocalSearchParams<{ space?: string; edit?: string }>();
  const editId = params.edit;
  const [space, setSpace] = useState(params.space);
  const router = useRouter();
  const { token } = useSession();
  const [trip, setTrip] = useState<TravelSpace | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kind, setKind] = useState<(typeof DECISION_KINDS)[number]['kind']>('stay');
  const [title, setTitle] = useState('');
  const [day, setDay] = useState<Date | null>(null);
  const [endDay, setEndDay] = useState<Date | null>(null);
  const [time, setTime] = useState('');
  const [city, setCity] = useState<string | null>(null);
  const [toCity, setToCity] = useState('');
  const [cities, setCities] = useState<TripCity[] | null>(null);
  const [plan, setPlan] = useState<TripDays | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Slot | null>(null);
  const info = DECISION_KINDS.find((k) => k.kind === kind) ?? DECISION_KINDS[0];
  const tripStart = dateFromIso(trip?.start_date);
  const tripEnd = dateFromIso(trip?.end_date);
  const datesSet = !!tripStart && !!tripEnd;
  const timed = kind === 'activity' || kind === 'restaurant';

  useEffect(() => {
    if (!editId) return;
    let live = true;
    api<Slot>(`/slots/${editId}`, { token })
      .then((s) => {
        if (!live) return;
        setSpace(s.travel_space_id);
        setKind(s.kind as typeof kind);
        setTitle(s.title);
        setDay(dateFromIso(s.day));
        setEndDay(dateFromIso(s.end_day));
        setTime(s.time ?? '');
        setCity(s.city ?? null);
        setToCity(s.to_city ?? '');
      })
      .catch(() => live && setLoadError('Could not load this decision.'));
    return () => {
      live = false;
    };
  }, [editId, token]);

  useEffect(() => {
    if (!space) return;
    let live = true;
    api<TravelSpace>(`/travel-spaces/${space}`, { token })
      .then((t) => live && setTrip(t))
      .catch(() => live && setLoadError('Could not load this trip.'));
    return () => {
      live = false;
    };
  }, [space, token]);

  useEffect(() => {
    if (!space) return;
    let live = true;
    api<TripCity[]>(`/travel-spaces/${space}/cities`, { token })
      .then((c) => live && setCities(c))
      .catch(() => live && setCities([]));
    return () => {
      live = false;
    };
  }, [space, token]);

  useEffect(() => {
    if (!space) return;
    let live = true;
    api<TripDays>(`/travel-spaces/${space}/days`, { token })
      .then((p) => live && setPlan(p))
      .catch(() => live && setPlan(null));
    return () => {
      live = false;
    };
  }, [space, token]);

  // Once a city is chosen, only the days the travellers are there stay open: from the first arrival to the last departure.
  const cityStops = (plan?.stops ?? []).filter((st) => city && st.name.trim().toLowerCase() === city.trim().toLowerCase() && st.arrive_on);
  const cityFrom = needsCityDates() ? dateFromIso(cityStops.map((st) => st.arrive_on as string).sort()[0]) : null;
  const cityTo = needsCityDates() ? dateFromIso(cityStops.map((st) => (st.leave_on ?? st.arrive_on) as string).sort().slice(-1)[0]) : null;
  function needsCityDates() {
    return kind !== 'transport' && !!city && cityStops.length > 0;
  }
  const minDay = cityFrom ?? tripStart;
  const maxDay = cityTo ?? tripEnd;

  // Every city needs its nights (or dates) before anything can be decided.
  const cityNames = Array.from(new Set((cities ?? []).map((c) => c.name)));
  const undecided = (cities ?? []).filter((c) => c.source === 'manual' && !c.nights && !(c.arrive_on && c.leave_on));
  const needsCity = kind !== 'transport';

  function pickCity(name: string) {
    setCity(name);
    setDay(null);
    setEndDay(null);
  }

  function pickKind(next: typeof kind) {
    setKind(next);
    setEndDay(null);
    setTime('');
    setCity(null);
    setToCity('');
    setError(null);
  }

  async function create() {
    if (!title.trim()) return setError('Give the decision a title, like "Where do we stay?"');
    if (needsCity && !city) return setError(`Pick the city this ${info.label.toLowerCase().replace(/s$/, '')} is in.`);
    if (kind === 'transport' && (!city?.trim() || !toCity.trim())) return setError('Say where the flight leaves from and where it lands.');
    if (kind === 'stay') {
      if (!day || !endDay) return setError('Pick the check-in and check-out days.');
    } else if (!day) {
      return setError('Pick a day.');
    }
    if (timed && !time) return setError('Pick a time.');
    setBusy(true);
    setError(null);
    try {
      const fields = {
        title: title.trim(),
        day: day ? isoDate(day) : null,
        end_day: kind === 'stay' && endDay ? isoDate(endDay) : null,
        time: timed ? time : null,
        city: city?.trim() || null,
        to_city: kind === 'transport' ? toCity.trim() || null : null,
      };
      if (editId) {
        await api<Slot>(`/slots/${editId}`, { method: 'PATCH', token, body: fields });
        goBack();
        return;
      }
      const slot = await api<Slot>(`/travel-spaces/${space}/slots`, { method: 'POST', token, body: { ...fields, kind } });
      setMade(slot);
    } catch (e) {
      setError(e instanceof ApiError && e.message ? e.message : 'Could not make the decision.');
    } finally {
      setBusy(false);
    }
  }

  if (made) {
    return (
      <Screen>
        <Title>Decision made</Title>
        <Muted>{`"${made.title}" is open. Add ${info.label.toLowerCase()} to it so the group can vote.`}</Muted>
        <Button label={`Add ${info.label.toLowerCase()}`} onPress={() => router.replace('/(tabs)/discover' as never)} />
        <Button label="Open decision" tone="quiet" onPress={() => router.replace(`/decision/${made.id}` as never)} />
      </Screen>
    );
  }

  if (!trip) {
    return (
      <Screen>
        <Title>Make a decision</Title>
        {loadError ? <ErrorNote message={loadError} /> : <ActivityIndicator color={theme.teal} />}
      </Screen>
    );
  }

  if (!datesSet) {
    return (
      <Screen>
        <Title>Make a decision</Title>
        <Muted>Set the trip dates first. Every decision happens on a day of the trip, so the dates come before the decisions.</Muted>
        <Button label="Set trip dates" onPress={() => router.replace(`/spaces/${space}` as never)} />
      </Screen>
    );
  }

  if (cities !== null && (cityNames.length === 0 || undecided.length > 0)) {
    return (
      <Screen>
        <Title>Make a decision</Title>
        <Muted>
          {cityNames.length === 0
            ? 'Add the cities you are visiting first, with the nights in each. Decisions come after the dates, the days and the cities are set.'
            : `Set the nights for ${undecided.map((c) => c.name).join(', ')} first. Decisions come after the dates, the days and the cities are set.`}
        </Muted>
        <Button label="Set cities" onPress={() => router.replace(`/spaces/${space}` as never)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>{editId ? 'Edit decision' : 'Make a decision'}</Title>
      <Text style={styles.label}>Type</Text>
      <View style={{ gap: 8 }}>
        {DECISION_KINDS.filter((k) => !editId || k.kind === kind).map((k) => (
          <PressableScale key={k.kind} onPress={() => (editId ? undefined : pickKind(k.kind))} style={[styles.radio, kind === k.kind && styles.radioOn]} accessibilityRole="radio" accessibilityState={{ selected: kind === k.kind }}>
            <Text style={styles.radioTitle}>{k.label}</Text>
            <Muted>{k.ask}</Muted>
          </PressableScale>
        ))}
      </View>
      <Text style={styles.label}>Title</Text>
      <TextInput value={title} onChangeText={setTitle} placeholder={info.ask} placeholderTextColor={theme.muted} style={styles.input} />
      {needsCity ? (
        <>
          <Text style={styles.label}>City</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {cityNames.map((n) => (
              <Chip key={n} label={n} selected={city === n} onPress={() => pickCity(n)} />
            ))}
          </View>
        </>
      ) : (
        <>
          <Text style={styles.label}>From</Text>
          <TextInput value={city ?? ''} onChangeText={setCity} placeholder="Leaving from, e.g. London" placeholderTextColor={theme.muted} style={styles.input} />
          <Text style={styles.label}>To</Text>
          <TextInput value={toCity} onChangeText={setToCity} placeholder="Landing in, e.g. Lisbon" placeholderTextColor={theme.muted} style={styles.input} />
        </>
      )}
      {kind === 'stay' ? (
        <>
          <DateRangeField
            label="Check-in and check-out"
            start={day}
            end={endDay}
            placeholder="Pick your dates"
            minimumDate={minDay}
            maximumDate={maxDay}
            minNights={1}
            clearable={false}
            firstPrompt="Tap the check-in day"
            onChange={(s, e) => {
              setDay(s);
              setEndDay(e);
            }}
          />
          {day && endDay ? <Muted>{`${nightsBetween(day, endDay)} night${nightsBetween(day, endDay) === 1 ? '' : 's'}, inside the trip dates.`}</Muted> : null}
          {cityFrom ? <Muted>{`Only the days you are in ${city} are open. To change them, edit the nights on the trip's Cities.`}</Muted> : null}
        </>
      ) : (
        <DateField label="Day" value={day} onChange={setDay} placeholder="Pick a day" minimumDate={minDay} maximumDate={maxDay} clearable={false} />
      )}
      {kind !== 'stay' && cityFrom ? <Muted>{`Only the days you are in ${city} are open. To change them, edit the nights on the trip's Cities.`}</Muted> : null}
      {timed ? (
        <>
          <TimeField label="Time" value={time} onChange={setTime} placeholder="Pick a time" />
          <Muted>Once decided, the time goes on that day of the itinerary.</Muted>
        </>
      ) : null}
      <ErrorNote message={error} />
      <Button label={editId ? 'Save changes' : 'Make decision'} busy={busy} onPress={() => void create()} />
    </Screen>
  );
}

const styles = createStyles(() => ({
  label: { fontWeight: '700', color: theme.ink },
  input: { borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12, fontSize: 16, color: theme.ink, backgroundColor: theme.card },
  radio: { borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12, backgroundColor: theme.card, gap: 2 },
  radioOn: { borderColor: theme.teal, backgroundColor: theme.mossSoft },
  radioTitle: { fontWeight: '800', color: theme.ink, fontSize: 16 },
}));
