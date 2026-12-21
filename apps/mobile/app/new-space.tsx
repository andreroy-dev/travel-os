import { goBack } from '@/lib/nav';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';

import { CityPlan, planLine, type PlanStop } from '@/components/CityPlan';
import { dateFromIso, isoDate } from '@/components/DateField';
import { DateRangeField, nightsBetween } from '@/components/DateRangeField';
import { TripSuggestions } from '@/components/TripSuggestions';
import { CurrencyPicker } from '@/components/Pickers';
import { PickerField, SearchPicker, type PickItem } from '@/components/SearchPicker';
import { Button, Card, ErrorNote, Field, Screen, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import { patchTrip } from '@/lib/tripDates';
import { citiesOf, findCity } from '@/lib/places';
import { ALL_COUNTRIES, countryName } from '@/lib/regions';
import { success } from '@/lib/haptics';
import { pushNotAskedYet } from '@/lib/push';
import { inviteMessage } from '@/lib/invite';
import { useSession } from '@/lib/session';
import { TripLimitSheet, finishedTrips, type ArchivableTrip } from '@/components/paywall/moments';
import { limitFromError } from '@/lib/paywall';
import type { TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The next 12 months as "YYYY-MM" choices, for trips with no dates yet. */
function upcomingMonths() {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    return { value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}` };
  });
}

export default function NewSpaceScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <EditSpace id={id} /> : <Wizard />;
}

function EditSpace({ id }: { id: string }) {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const editing = true;
  const [title, setTitle] = useState('');
  const [start, setStart] = useState<Date | null>(null);
  const [end, setEnd] = useState<Date | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [group, setGroup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token || !id) return;
    api<TravelSpace>(`/travel-spaces/${id}`, { token })
      .then((space) => {
        setTitle(space.title);
        setStart(dateFromIso(space.start_date));
        setEnd(dateFromIso(space.end_date));
        setMonth(space.approx_month ?? null);
        setGroup(Boolean(space.is_group));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load this space.'));
  }, [token, id]);

  async function save() {
    if (!token) return;
    if (!title.trim()) {
      setError('Give the trip a name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = {
        title: title.trim(),
        start_date: start ? isoDate(start) : null,
        end_date: end ? isoDate(end) : null,
        approx_month: start ? null : month,
      };
      if (editing) {
        if (!(await patchTrip(String(id), token, body))) return;
      } else {
        await api('/travel-spaces', { token, method: 'POST', body: { ...body, is_group: group } });
      }
      goBack();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the trip.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: editing ? 'Edit trip' : 'New trip' }} />
      {!editing ? <TripSuggestions token={token} withSync /> : null}
      <Field label="Trip name" value={title} onChangeText={setTitle} placeholder="Lisbon with Sam" />
      {!editing ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Who is coming?</Text>
          <View style={styles.pills}>
            {[
              { on: !group, label: 'Just me', set: false },
              { on: group, label: 'With others', set: true },
            ].map((o) => (
              <Pressable key={o.label} onPress={() => setGroup(o.set)} style={[styles.pill, o.on && styles.pillOn]}>
                <Text style={[styles.pillText, o.on && styles.pillTextOn]}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>
            {group ? 'Unlocks trip expenses, decisions and shared planning.' : 'You can invite people later and turn those on.'}
          </Text>
        </View>
      ) : null}
      <DateRangeField
        label="Trip dates"
        start={start}
        end={end}
        onChange={(from, to) => {
          setStart(from);
          setEnd(to);
        }}
        placeholder="Not decided yet"
        firstPrompt="Tap the day the trip starts"
      />
      {!start ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Still planning? Pick a month</Text>
          <View style={styles.pills}>
            {upcomingMonths().map((item) => {
              const on = item.value === month;
              return (
                <Pressable key={item.value} onPress={() => setMonth(on ? null : item.value)} style={[styles.pill, on && styles.pillOn]}>
                  <Text style={[styles.pillText, on && styles.pillTextOn]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <ErrorNote message={error} />
      <Button label={editing ? 'Save changes' : 'Create trip'} onPress={save} busy={busy} />
    </Screen>
  );
}

type Preview = { status: string; nights: number | null; days: number | null; schengen: boolean; currency: string | null };
type StartMode = 'booked' | 'planning' | 'both';
type DateMode = 'fixed' | 'flexible' | 'open_ended';

const START_OPTIONS: { key: StartMode; title: string; body: string }[] = [
  { key: 'booked', title: 'I already booked things', body: 'Add confirmations by email, upload or forwarding. We show the gaps, like a flight with no stay.' },
  { key: 'planning', title: 'I am planning', body: 'Start with a destination. Compare stays, flights and activities, then decide with friends.' },
  { key: 'both', title: 'A bit of both', body: 'Add what exists, then plan the rest. Booked and planned stay separate.' },
];

type Scope = 'domestic' | 'international';
type Country = { code: string | null; name: string };

/** The destination line of a trip: one name, or the first few joined. */
function joinNames(names: string[]) {
  if (names.length <= 3) return names.join(', ');
  return `${names.slice(0, 3).join(', ')} +${names.length - 3}`;
}

const STATUS_LABEL: Record<string, string> = { planning: 'Planning', upcoming: 'Upcoming', active: 'Active', completed: 'Completed' };

const shortDay = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;

const bookedSpan = (b: { from: string; to: string }) => (b.to && b.to !== b.from ? `${prettyDay(b.from)} → ${prettyDay(b.to)}` : prettyDay(b.from));

type FromBookings = { ids: string[]; title: string; place: string; from: string; to: string; headline: string };

/** "Yes, create it" on a trip suggestion opens this wizard with the bookings to file on the new trip. */
function useFromBookings(): FromBookings | null {
  const p = useLocalSearchParams<{ bookings?: string; title?: string; place?: string; booked_from?: string; booked_to?: string; headline?: string }>();
  const ids = (p.bookings ?? '').split(',').filter(Boolean);
  if (!ids.length) return null;
  return { ids, title: p.title ?? '', place: p.place ?? '', from: p.booked_from ?? '', to: p.booked_to ?? p.booked_from ?? '', headline: p.headline ?? '' };
}

function Wizard() {
  // D3: creating a 6th trip on Free. The sheet offers to archive a finished trip, then creates this one.
  const [tripLimit, setTripLimit] = useState<ArchivableTrip[] | null>(null);
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const fromBookings = useFromBookings();
  const [step, setStep] = useState(1);
  const [mode, setMode] = useState<StartMode>(fromBookings ? 'booked' : 'planning');
  const [home, setHome] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>('international');
  const [countries, setCountries] = useState<Country[]>([]);
  const [multiCountry, setMultiCountry] = useState(false);
  const [multiCity, setMultiCity] = useState(false);
  const [stops, setStops] = useState<PlanStop[]>([]);
  const [pickingCountry, setPickingCountry] = useState(false);
  const [dateMode, setDateMode] = useState<DateMode>('fixed');
  const [start, setStart] = useState<Date | null>(null);
  const [end, setEnd] = useState<Date | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [picked, setCurrency] = useState('');
  const [pickCurrency, setPickCurrency] = useState(false);
  const [title, setTitle] = useState(fromBookings?.title ?? '');
  const [titleEdited, setTitleEdited] = useState(!!fromBookings?.title);
  const [inviteName, setInviteName] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fixedStart = dateMode === 'fixed' ? start : null;
  const fixedEnd = dateMode === 'fixed' ? end : null;
  const fixedNights = fixedStart && fixedEnd ? nightsBetween(fixedStart, fixedEnd) : null;

  // Domestic or international is measured against the home country saved in onboarding.
  useEffect(() => {
    if (!token) return;
    api<{ home_country: string | null }>('/preferences', { token })
      .then((p) => {
        const h = p.home_country?.toUpperCase() ?? null;
        setHome(h);
        const booked = fromBookings?.place?.trim() ?? '';
        const lower = booked.toLowerCase();
        const homeCity = h ? citiesOf(h).find((c) => lower.includes(c.city.toLowerCase())) : undefined;
        const country = ALL_COUNTRIES.find((c) => c.name.toLowerCase() === lower);
        const city = findCity(booked);
        if (h && (!booked || homeCity || country?.code === h)) {
          setScope('domestic');
          if (homeCity) setStops([{ name: homeCity.city, country_code: h, nights: null }]);
        } else if (country) {
          setCountries([{ code: country.code, name: country.name }]);
        } else if (city) {
          setCountries([{ code: city.country, name: countryName(city.country) ?? city.country }]);
          setStops([{ name: city.city, country_code: city.country, nights: null }]);
        } else if (booked) {
          setCountries([{ code: null, name: booked }]);
        }
      })
      .catch(() => {});
  }, [token, fromBookings?.place]);

  const homeName = countryName(home);
  const countryItems = useMemo(
    (): PickItem[] =>
      ALL_COUNTRIES.filter((c) => c.code !== home && !countries.some((x) => x.code === c.code)).map((c) => ({ key: c.code, label: c.name })),
    [home, countries],
  );

  function chooseCountry(item: PickItem) {
    setPickingCountry(false);
    const typed = item.key.startsWith('typed:');
    const next: Country = { code: typed ? null : item.key, name: item.label };
    if (multiCountry) {
      setCountries((all) => [...all, next]);
    } else {
      setCountries([next]);
      setStops([]);
    }
  }

  function removeCountry(index: number) {
    const gone = countries[index];
    setCountries((all) => all.filter((_, i) => i !== index));
    setStops((all) => all.filter((s) => !gone.code || s.country_code !== gone.code));
  }

  function switchScope(next: Scope) {
    if (next === scope) return;
    setScope(next);
    setCountries([]);
    setStops([]);
    setMultiCountry(false);
    setMultiCity(false);
  }

  function setSeveralCountries(on: boolean) {
    setMultiCountry(on);
    if (on) setMultiCity(true);
    else {
      setCountries((all) => all.slice(0, 1));
      setStops((all) => all.filter((s) => !countries[0]?.code || s.country_code === countries[0].code));
    }
  }

  function setSeveralCities(on: boolean) {
    setMultiCity(on);
    if (!on) setStops((all) => all.slice(0, 1).map((s) => ({ ...s, nights: null })));
  }

  // What the trip is called by: the cities at home, the country (or countries) abroad.
  const place = scope === 'domestic' ? joinNames(stops.map((s) => s.name)) : joinNames(countries.map((c) => c.name));
  const code = scope === 'domestic' ? home : countries[0]?.code ?? null;
  const cityCountries = scope === 'domestic' ? [home] : countries.map((c) => c.code);

  // The server decides what the trip would start as, whether Schengen applies and the local currency.
  useEffect(() => {
    if (!token) return;
    const query = new URLSearchParams();
    if (fixedStart) query.set('start_date', isoDate(fixedStart));
    if (fixedEnd) query.set('end_date', isoDate(fixedEnd));
    if (code) query.set('country_code', code);
    api<Preview>(`/travel-spaces/preview?${query.toString()}`, { token })
      .then((p) => {
        setPreview(p);
        setError(null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : null));
  }, [token, fixedStart, fixedEnd, code]);

  const currency = picked || preview?.currency || '';

  const suggested = useMemo(() => {
    if (!place.trim()) return '';
    if (fixedStart) return `${place.trim()} in ${MONTHS[fixedStart.getMonth()]}`;
    if (dateMode === 'flexible' && month) return `${place.trim()} in ${MONTHS[Number(month.slice(5)) - 1]}`;
    return place.trim();
  }, [place, fixedStart, dateMode, month]);
  const shownTitle = titleEdited ? title : suggested;

  function next() {
    setError(null);
    if (step === 2) {
      if (scope === 'domestic' && !stops.length) return setError(multiCity ? 'Add the cities you are going to.' : 'Choose the city you are going to.');
      if (scope === 'international' && !countries.length) return setError('Choose the country you are going to.');
      if (multiCountry && countries.length < 2) return setError('Add the countries you are going to, or choose One country.');
      if (multiCity && stops.length === 1) return setError('Add another city, or choose One city.');
      if (multiCity && fixedNights != null && stops.reduce((n, s) => n + (s.nights ?? 0), 0) > fixedNights) {
        return setError(`The cities add up to more than the trip's ${fixedNights} nights.`);
      }
      if (dateMode === 'fixed' && (!start || !end)) return setError(fromBookings ? 'Pick the dates of the whole trip.' : 'Pick both dates, or choose Flexible or Open-ended.');
      // The trip can be longer than the booking, but it has to include it.
      if (fromBookings?.from && start && end && (isoDate(start) > fromBookings.from || isoDate(end) < fromBookings.to)) {
        return setError(`The trip has to include the booking (${bookedSpan(fromBookings)}). Pick a start on or before ${prettyDay(fromBookings.from)} and an end on or after ${prettyDay(fromBookings.to)}.`);
      }
      if (dateMode === 'flexible' && !month) return setError('Pick a month.');
    }
    setStep(step + 1);
  }

  async function create() {
    if (!token) return;
    if (!shownTitle.trim()) return setError('Give the trip a name.');
    setBusy(true);
    setError(null);
    try {
      const space = await api<TravelSpace>('/travel-spaces', {
        token,
        method: 'POST',
        body: {
          title: shownTitle.trim(),
          destination_name: place.trim(),
          country_code: code,
          cities: stops.map((s) => ({ name: s.name, country_code: s.country_code, nights: stops.length > 1 ? s.nights : null })),
          start_date: fixedStart ? isoDate(fixedStart) : null,
          end_date: fixedEnd ? isoDate(fixedEnd) : null,
          approx_month: dateMode === 'flexible' ? month : null,
          currency: currency || null,
          start_mode: mode,
          is_group: inviteName !== null,
        },
      });
      if (fromBookings) {
        for (const id of fromBookings.ids) {
          await api(`/bookings/${id}/add-to-itinerary`, { token, method: 'POST', body: { travel_space_id: space.id } });
        }
        success();
      }
      // From a suggestion, land on the new trip; otherwise go back to where the person started.
      const leave = () => (fromBookings ? router.replace(`/spaces/${space.id}`) : goBack());
      if (inviteName !== null) {
        const invite = await api<{ token: string; invitee_name: string | null }>(`/travel-spaces/${space.id}/invites`, {
          token,
          method: 'POST',
          body: inviteName.trim() ? { invitee_name: inviteName.trim(), days: 7 } : { open: true, days: 7 },
        });
        leave();
        await Share.share({ message: inviteMessage(invite.token, invite.invitee_name) });
        if (await pushNotAskedYet()) router.push('/notify-prime' as never);
        return;
      }
      leave();
      if (await pushNotAskedYet()) router.push('/notify-prime' as never);
    } catch (err) {
      if (limitFromError(err) === 'trip_limit' && token) {
        const live = await api<TravelSpace[]>('/travel-spaces', { token }).catch(() => [] as TravelSpace[]);
        setTripLimit(finishedTrips(live));
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Could not create the trip.');
    } finally {
      setBusy(false);
    }
  }

  const bar = `${(step / 3) * 100}%` as `${number}%`;
  const days = preview?.days;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'New trip' }} />
      <View style={styles.progressRow}>
        {step > 1 ? (
          <Pressable onPress={() => setStep(step - 1)} accessibilityLabel="Back" style={styles.back}>
            <Text style={{ fontSize: 20, color: theme.ink }}>‹</Text>
          </Pressable>
        ) : null}
        <View style={styles.track}>
          <View style={[styles.fill, { width: bar }]} />
        </View>
        <Text style={styles.stepText}>Step {step} of 3</Text>
      </View>
      {fromBookings ? (
        <Card>
          <Text style={styles.optionTitle}>{fromBookings.headline || `${fromBookings.ids.length} booking${fromBookings.ids.length === 1 ? '' : 's'} to file`}</Text>
          <Text style={styles.sub}>
            {fromBookings.from ? `Booked ${bookedSpan(fromBookings)}. ` : ''}
            {fromBookings.ids.length === 1 ? 'It goes' : 'They go'} on this trip when you create it. The trip can start earlier and end later.
          </Text>
        </Card>
      ) : null}

      {step === 1 ? (
        <>
          <Text style={styles.h1}>Where are you starting?</Text>
          <Text style={styles.sub}>Pick the closest. You can add the rest later.</Text>
          {START_OPTIONS.map((o) => (
            <Pressable key={o.key} onPress={() => setMode(o.key)} style={[styles.option, mode === o.key && styles.optionOn]}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.optionTitle}>{o.title}</Text>
                <Text style={styles.sub}>{o.body}</Text>
              </View>
              <View style={[styles.radio, mode === o.key && styles.radioOn]}>{mode === o.key ? <Text style={styles.tick}>✓</Text> : null}</View>
            </Pressable>
          ))}
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Text style={styles.h1}>Where and when?</Text>
          <Text style={styles.sub}>It stays Planning until the first day, then turns Active.</Text>
          <View style={styles.segment}>
            {([['domestic', homeName ? `Within ${homeName}` : 'Domestic'], ['international', 'International']] as const).map(([k, label]) => (
              <Pressable key={k} onPress={() => switchScope(k)} style={[styles.segItem, scope === k && styles.segOn]}>
                <Text style={[styles.pillText, scope === k && styles.pillTextOn]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {scope === 'domestic' && !home ? (
            <Text style={styles.hint}>Add your home country in Profile to see its cities. You can still type a city.</Text>
          ) : null}
          {scope === 'international' ? (
            <>
              <Question
                label="More than one country?"
                options={[['One country', !multiCountry, () => setSeveralCountries(false)], ['Several countries', multiCountry, () => setSeveralCountries(true)]]}
              />
              {multiCountry ? (
                <View style={styles.pills}>
                  {countries.map((c, i) => (
                    <Pressable key={`${c.code}|${c.name}`} onPress={() => removeCountry(i)} style={[styles.pill, styles.pillOn]} accessibilityLabel={`Remove ${c.name}`}>
                      <Text style={[styles.pillText, styles.pillTextOn]}>{c.name} ✕</Text>
                    </Pressable>
                  ))}
                  <Pressable onPress={() => setPickingCountry(true)} style={styles.pill}>
                    <Text style={styles.pillText}>+ Add a country</Text>
                  </Pressable>
                </View>
              ) : (
                <PickerField label="Country" value={countries[0]?.name ?? ''} placeholder="Choose a country" onPress={() => setPickingCountry(true)} />
              )}
              <SearchPicker visible={pickingCountry} title="Choose a country" items={countryItems} allowTyped onPick={chooseCountry} onClose={() => setPickingCountry(false)} />
            </>
          ) : null}
          {scope === 'domestic' || countries.length ? (
            <>
              {multiCountry ? null : (
                <Question
                  label="Going to more than one city?"
                  options={[['One city', !multiCity, () => setSeveralCities(false)], ['Several cities', multiCity, () => setSeveralCities(true)]]}
                />
              )}
              <CityPlan
                stops={stops}
                onChange={setStops}
                countries={cityCountries}
                totalNights={fixedNights}
                single={!multiCity}
                label={multiCity ? 'Cities, in the order you visit them' : scope === 'domestic' ? 'City' : 'City (optional)'}
              />
              <Text style={styles.hint}>Each day of the itinerary shows the city you are in. Cities from your bookings are added on their own.</Text>
            </>
          ) : null}
          <View style={styles.segment}>
            {(fromBookings?.from ? ([['fixed', 'Trip dates']] as const) : ([['fixed', 'Fixed dates'], ['flexible', 'Flexible'], ['open_ended', 'Open-ended']] as const)).map(([k, label]) => (
              <Pressable key={k} onPress={() => setDateMode(k)} style={[styles.segItem, dateMode === k && styles.segOn]}>
                <Text style={[styles.pillText, dateMode === k && styles.pillTextOn]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {dateMode === 'fixed' ? (
            <>
              <DateRangeField
                label="Trip dates"
                start={start}
                end={end}
                onChange={(from, to) => {
                  setStart(from);
                  setEnd(to);
                }}
                placeholder={fromBookings?.from ? `Include ${bookedSpan(fromBookings)}` : 'Tap the first day, then the last'}
                firstPrompt="Tap the day the trip starts"
                clearable={false}
              />
            </>
          ) : null}
          {dateMode === 'flexible' ? (
            <View style={styles.pills}>
              {upcomingMonths().map((item) => {
                const on = item.value === month;
                return (
                  <Pressable key={item.value} onPress={() => setMonth(on ? null : item.value)} style={[styles.pill, on && styles.pillOn]}>
                    <Text style={[styles.pillText, on && styles.pillTextOn]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <Pressable onPress={() => setPickCurrency(true)}>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>Trip currency</Text>
                  <Text style={styles.sub}>Chosen once. Shared expenses are converted at entry.</Text>
                </View>
                <Text style={styles.optionTitle}>{currency || 'Choose'}</Text>
              </View>
            </Card>
          </Pressable>
          <CurrencyPicker value={currency} onChange={setCurrency} opened={pickCurrency} onClose={() => setPickCurrency(false)} />
          {preview ? <Text style={styles.statusPill}>Will start as {STATUS_LABEL[preview.status] ?? preview.status}</Text> : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Text style={styles.h1}>Name it and invite</Text>
          <Text style={styles.sub}>Add people now or later. They join as viewers.</Text>
          <Field label="Trip name" value={shownTitle} onChangeText={(t) => { setTitle(t); setTitleEdited(true); }} placeholder="Spain in March" />
          <Card>
            <Text style={styles.optionTitle}>{place}</Text>
            {stops.length > 1 ? <Text style={styles.sub}>{planLine(stops, fixedNights)}</Text> : null}
            <Text style={styles.sub}>
              {preview ? `${STATUS_LABEL[preview.status] ?? preview.status}` : ''}
              {mode === 'booked' ? ' · add your bookings next' : mode === 'both' ? ' · booked and planned together' : ' · open the overview to plan'}
            </Text>
            <Text style={styles.optionTitle}>
              {fixedStart && fixedEnd ? `${shortDay(fixedStart)} to ${shortDay(fixedEnd)}` : dateMode === 'flexible' && month ? `Around ${upcomingMonths().find((m) => m.value === month)?.label ?? month}` : 'Dates open'}
            </Text>
            <Text style={styles.sub}>{days ? `${days} days · fixed` : dateMode === 'flexible' ? 'flexible' : dateMode === 'open_ended' ? 'open-ended' : ''}</Text>
            <Text style={styles.optionTitle}>Trip currency</Text>
            <Text style={styles.sub}>{currency || 'Not set'}</Text>
          </Card>
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={styles.optionTitle}>Invite travellers</Text>
              <Text style={styles.sub}>Optional</Text>
            </View>
            <Text style={styles.sub}>Each link is personal and single-use.</Text>
            {inviteName === null ? (
              <Button label="Create an invite link" tone="quiet" onPress={() => setInviteName('')} />
            ) : (
              <>
                <Field label="Who is it for?" value={inviteName} onChangeText={setInviteName} placeholder="Sam (leave empty for an open link)" />
                <Button label="No invite" tone="quiet" onPress={() => setInviteName(null)} />
              </>
            )}
          </Card>
          {preview?.schengen ? (
            <Card>
              <Text style={styles.sub}>{place} is in the Schengen area. We will show entry requirements from official sources, with a last-checked date.</Text>
            </Card>
          ) : null}
        </>
      ) : null}

      <ErrorNote message={error} />
      {step < 3 ? <Button label="Continue" onPress={next} /> : <Button label="Create Travel Space" onPress={create} busy={busy} />}
      <TripLimitSheet
        visible={tripLimit !== null}
        onClose={() => setTripLimit(null)}
        finished={tripLimit ?? []}
        onArchive={async (id) => {
          await api(`/travel-spaces/${id}/archive`, { method: 'POST', token, body: {} });
        }}
        onRetry={() => void create()}
      />
    </Screen>
  );
}

/** A one-line question answered by two pills. */
function Question({ label, options }: { label: string; options: [string, boolean, () => void][] }) {
  useScheme();
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.pills}>
        {options.map(([text, on, press]) => (
          <Pressable key={text} onPress={press} style={[styles.pill, on && styles.pillOn]} accessibilityState={{ selected: on }}>
            <Text style={[styles.pillText, on && styles.pillTextOn]}>{text}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  label: { color: theme.muted, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  hint: { color: theme.muted, fontSize: 13 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    backgroundColor: theme.card,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pillOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  pillText: { color: theme.ink, fontWeight: '600' },
  pillTextOn: { color: theme.onAccent },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: theme.line, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: theme.coral },
  stepText: { color: theme.mossDeep, fontWeight: '700' },
  h1: { color: theme.ink, fontSize: 30, fontWeight: '800' },
  sub: { color: theme.muted, fontSize: 14 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: 20, borderWidth: 2, borderColor: 'transparent', padding: 16 },
  optionOn: { borderColor: theme.coral },
  optionTitle: { color: theme.ink, fontWeight: '800', fontSize: 16 },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: theme.coral, borderColor: theme.coral },
  tick: { color: theme.ink, fontWeight: '800' },
  segment: { flexDirection: 'row', backgroundColor: theme.line, borderRadius: 999, padding: 4 },
  segItem: { flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: 'center' },
  segOn: { backgroundColor: theme.moss },
  statusPill: { alignSelf: 'flex-start', backgroundColor: theme.mossSoft, color: theme.mossDeep, fontWeight: '700', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, overflow: 'hidden' },
}));
