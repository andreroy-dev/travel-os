import { useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Share, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CityField } from '@/components/CityField';
import { DateRangeField } from '@/components/DateRangeField';
import { Dropdown } from '@/components/Dropdown';
import { Backdrop, ProgressTrail } from '@/components/onboarding/Backdrop';
import { Ask, Counter, Example, OptionCard, PhotoTile, Reaction, StopSlider, TripCard } from '@/components/onboarding/parts';
import { useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Chip, ErrorNote, radius, space, theme, type } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { COUNTRIES } from '@/lib/countries';
import { money } from '@/lib/discover';
import { isoDate } from '@/components/DateField';
import { prettyDay } from '@/lib/dates';
import { success } from '@/lib/haptics';
import { inviteMessage } from '@/lib/invite';
import { setDreamPreview, type DreamPreview } from '@/lib/onboarding';
import { registerForPush } from '@/lib/push';
import { airportLabel, airportsInCountry, airportsOf, citiesOf, COUNTRY_CURRENCY, findCity } from '@/lib/places';
import { useSession } from '@/lib/session';
import type { Preferences } from '@/lib/types';

type StepId = 'dream' | 'home' | 'party' | 'style' | 'taste' | 'building' | 'payoff' | 'dates' | 'notify';
const STEPS: StepId[] = ['dream', 'home', 'party', 'style', 'taste', 'building', 'payoff', 'dates', 'notify'];

const DREAMS: { name: string; country: string; sub: string; tint: 'teal' | 'coral' | 'sun' | 'sky' | 'plum' | 'rose' | 'sage' | 'stone'; icon: SFSymbol; line: string }[] = [
  { name: 'Tokyo', country: 'JP', sub: 'Neon and ramen', tint: 'rose', icon: 'building.2', line: 'Tokyo: great taste. Food and city lovers never run out of things to do.' },
  { name: 'Paris', country: 'FR', sub: 'Cafes and art', tint: 'plum', icon: 'sparkles', line: 'Paris, always a good idea.' },
  { name: 'Denpasar', country: 'ID', sub: 'Bali beaches', tint: 'teal', icon: 'sun.max', line: 'Bali: slow mornings and warm water. Noted.' },
  { name: 'Lisbon', country: 'PT', sub: 'Hills and tiles', tint: 'sun', icon: 'tram', line: 'Lisbon is one of the best-value trips in Europe.' },
  { name: 'New York', country: 'US', sub: 'Never sleeps', tint: 'sky', icon: 'building', line: 'New York: there is a lot to fit in. I will keep it sensible.' },
  { name: 'Cape Town', country: 'ZA', sub: 'Mountain and sea', tint: 'sage', icon: 'mountain.2', line: 'Cape Town has the best views on this list.' },
  { name: 'Rome', country: 'IT', sub: 'Ruins and pasta', tint: 'coral', icon: 'fork.knife', line: 'Rome: history on every corner.' },
  { name: 'Reykjavik', country: 'IS', sub: 'Aurora season', tint: 'stone', icon: 'snowflake', line: 'Reykjavik: the northern lights are worth the cold.' },
];

const PARTY: { id: NonNullable<Preferences['travelling_party']>; icon: SFSymbol; tint: 'teal' | 'coral' | 'sun' | 'sky'; title: string; sub: string; line: string }[] = [
  { id: 'solo', icon: 'figure.walk', tint: 'teal', title: 'Just me', sub: 'My pace, my plan', line: 'Solo it is. I will keep the plan flexible.' },
  { id: 'couple', icon: 'heart.fill', tint: 'coral', title: 'Two of us', sub: 'A trip for a pair', line: 'A trip for two, then.' },
  { id: 'family', icon: 'figure.2.and.child.holdinghands', tint: 'sun', title: 'Family', sub: 'All ages in the mix', line: 'Family trip: I will favour easy days.' },
  { id: 'friends', icon: 'person.3.fill', tint: 'sky', title: 'Friends', sub: 'A group trip', line: 'Group trip: I will keep it easy to share and split.' },
];

const PACE = ['relaxed', 'balanced', 'packed'] as const;
const PACE_LABEL = ['Slow and easy', 'A good mix', 'See everything'];
const BUDGET = ['shoestring', 'mid', 'comfort', 'luxury'] as const;
const BUDGET_LABEL = ['Shoestring', 'Mid-range', 'Comfortable', 'Treat myself'];
const LENGTH = ['weekend', 'week', 'two_three_weeks', 'month_plus'] as const;
const LENGTH_LABEL = ['A weekend', 'About a week', '2 to 3 weeks', 'A month or more'];

const INTERESTS = ['Food', 'Museums', 'Hiking', 'Beaches', 'Nightlife', 'History', 'Shopping', 'Art', 'Nature', 'Photography'];
const DIETS: [string, string][] = [
  ['Vegetarian', 'vegetarian'],
  ['Vegan', 'vegan'],
  ['Halal', 'halal'],
  ['Kosher', 'kosher'],
  ['Gluten-free', 'gluten_free'],
  ['Pescatarian', 'pescatarian'],
];

function deviceCountry(): string {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    const region = /[-_]([A-Za-z]{2})\b/.exec(locale)?.[1];
    if (region && COUNTRIES.some((c) => c.code === region.toUpperCase())) return region.toUpperCase();
  } catch {
    // fall through
  }
  return 'US';
}

function fromIso(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function dayShift(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export default function Onboarding() {
  useScheme();
  const router = useRouter();
  const { token } = useSession();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();

  const [stepIx, setStepIx] = useState(0);
  const [booted, setBooted] = useState(false);
  const [dream, setDream] = useState<{ name: string; country: string | null } | null>(null);
  const [reaction, setReaction] = useState<string | null>(null);
  const [country, setCountry] = useState(deviceCountry());
  const [city, setCity] = useState('');
  const [airport, setAirport] = useState('');
  const [party, setParty] = useState<(typeof PARTY)[number]['id'] | null>(null);
  const [groupSize, setGroupSize] = useState(2);
  const [paceIx, setPaceIx] = useState(1);
  const [budgetIx, setBudgetIx] = useState(1);
  const [lengthIx, setLengthIx] = useState(1);
  const [interests, setInterests] = useState<string[]>([]);
  const [diets, setDiets] = useState<string[]>([]);
  const [preview, setPreview] = useState<DreamPreview | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [ticks, setTicks] = useState(0);
  const [range, setRange] = useState<{ start: Date | null; end: Date | null }>({ start: null, end: null });
  const [inviteOn, setInviteOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const spaceRef = useRef<{ id: string; title: string } | null>(null);
  const reached = useRef(new Set<string>());

  const step = STEPS[stepIx];
  const airports = useMemo(() => {
    const here = airportsOf(country, city);
    return here.length ? here : airportsInCountry(country);
  }, [country, city]);

  function track(id: string, action: 'reached' | 'skipped' | 'finished') {
    if (!token) return;
    api('/onboarding/events', { token, method: 'POST', body: { step: id, action } }).catch(() => undefined);
  }

  const save = useCallback(
    (body: Partial<Preferences>) => {
      if (!token) return;
      api('/preferences', { token, method: 'PUT', body }).catch(() => undefined);
    },
    [token],
  );

  // Resume where the person stopped, with what they already said.
  useEffect(() => {
    if (!token) return;
    let live = true;
    api<Preferences>('/preferences', { token })
      .then((p) => {
        if (!live) return;
        if (p.dream_destination) setDream({ name: p.dream_destination, country: p.dream_country ?? null });
        if (p.home_country) setCountry(p.home_country.toUpperCase());
        if (p.home_city) setCity(p.home_city);
        if (p.nearest_airport) setAirport(p.nearest_airport);
        if (p.travelling_party) setParty(p.travelling_party as (typeof PARTY)[number]['id']);
        if (p.group_size) setGroupSize(p.group_size);
        if (p.pace) setPaceIx(Math.max(0, PACE.indexOf(p.pace as (typeof PACE)[number])));
        if (p.budget_level) setBudgetIx(Math.max(0, BUDGET.indexOf(p.budget_level as (typeof BUDGET)[number])));
        if (p.trip_length) setLengthIx(Math.max(0, LENGTH.indexOf(p.trip_length as (typeof LENGTH)[number])));
        if (p.interests?.length) setInterests(p.interests.map((i) => i.charAt(0).toUpperCase() + i.slice(1)));
        if (p.food_preferences?.length) setDiets(p.food_preferences);
        // Resume at a question screen, never in the middle of building or the trip itself.
        const at = Math.min(p.onboarding_step ?? 0, STEPS.indexOf('taste'));
        if (at > 0 && p.dream_destination) setStepIx(at);
      })
      .catch(() => undefined)
      .finally(() => live && setBooted(true));
    return () => {
      live = false;
    };
  }, [token]);

  useEffect(() => {
    if (!booted || reached.current.has(step)) return;
    reached.current.add(step);
    track(step, 'reached');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booted, step]);

  function go(to: number) {
    setError(null);
    setReaction(null);
    setStepIx(to);
    save({ onboarding_step: to });
    // Every visit to the building screen builds fresh from the latest answers.
    if (STEPS[to] === 'building') setTimeout(() => void build(), 0);
  }

  function next(skipped = false) {
    track(step, skipped ? 'skipped' : 'finished');
    go(Math.min(stepIx + 1, STEPS.length - 1));
  }

  // ----- step actions -----
  function pickDream(name: string, code: string | null, line: string | null) {
    setDream({ name, country: code });
    setReaction(line ?? `${name}: a great pick. I will build around it.`);
    save({ dream_destination: name, ...(code ? { dream_country: code } : {}) });
  }

  function saveHome() {
    const currency = COUNTRY_CURRENCY[country];
    save({ home_country: country, home_city: city || undefined, nearest_airport: airport || undefined, ...(currency ? { home_currency: currency } : {}) });
  }

  function saveParty(id: (typeof PARTY)[number]['id'], size: number) {
    save({ travelling_party: id, group_size: id === 'solo' ? 1 : id === 'couple' ? 2 : size });
  }

  function saveStyle(p = paceIx, b = budgetIx, l = lengthIx) {
    save({ pace: PACE[p], budget_level: BUDGET[b], trip_length: LENGTH[l] });
  }

  function toggleInterest(name: string) {
    setInterests((cur) => {
      const on = cur.includes(name);
      if (!on && cur.length >= 5) return cur;
      const nextList = on ? cur.filter((i) => i !== name) : [...cur, name];
      save({ interests: nextList.map((i) => i.toLowerCase()) });
      return nextList;
    });
  }

  function toggleDiet(value: string) {
    setDiets((cur) => {
      const nextList = cur.includes(value) ? cur.filter((d) => d !== value) : [...cur, value];
      save({ food_preferences: nextList });
      return nextList;
    });
  }

  // ----- building -----
  const building = useRef(0);
  const build = useCallback(async () => {
    if (!token || !dream) return;
    const run = ++building.current;
    setBuildError(null);
    setTicks(0);
    // Each tick is shown once the thing it names has really started; the last one waits for the answer.
    const timers = [700, 1500, 2300].map((ms, i) => setTimeout(() => building.current === run && setTicks(i + 1), ms));
    const started = Date.now();
    try {
      const qs = `destination=${encodeURIComponent(dream.name)}${dream.country ? `&country=${dream.country}` : ''}`;
      const out = await api<DreamPreview>(`/onboarding/preview?${qs}`, { token });
      const wait = Math.max(0, 3000 - (Date.now() - started));
      await new Promise((r) => setTimeout(r, wait));
      if (building.current !== run) return;
      setDreamPreview(out);
      setPreview(out);
      setTicks(4);
      setRange({ start: fromIso(out.dates.start), end: fromIso(out.dates.end) });
      success();
      setTimeout(() => building.current === run && go(STEPS.indexOf('payoff')), 650);
    } catch (err) {
      if (building.current === run) setBuildError(err instanceof ApiError ? err.message : 'I could not build it just now.');
    } finally {
      timers.forEach(clearTimeout);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, dream]);

  // ----- make it real -----
  async function createTrip() {
    if (!token || !preview || !dream || !range.start || !range.end) return;
    setBusy(true);
    setError(null);
    try {
      let space = spaceRef.current;
      if (!space) {
        const title = `${dream.name} trip`;
        const made = await api<{ id: string; title: string }>('/travel-spaces', {
          token,
          method: 'POST',
          body: {
            title,
            kind: 'holiday',
            status: 'planning',
            start_date: isoDate(range.start),
            end_date: isoDate(range.end),
            destination_name: dream.name,
            country_code: dream.country,
            currency: preview.currency,
            is_group: party === 'friends' || party === 'family',
            start_mode: 'planning',
          },
        });
        space = { id: made.id, title: made.title };
        spaceRef.current = space;
        // The plan was built for the suggested dates; if the dates moved, move every day with them.
        const shift = dayShift(fromIso(preview.dates.start), range.start);
        const tiles = preview.itinerary.tiles.map((t) => ({ ...t, day: isoDate(new Date(fromIso(t.day).getTime() + shift * 86400000 + 3600000 * 12)) }));
        if (tiles.length) {
          await api(`/travel-spaces/${space.id}/planner/push`, { token, method: 'POST', body: { tiles } }).catch(() => undefined);
        }
      }
      success();
      if (inviteOn) {
        const invite = await api<{ token: string; invitee_name: string | null }>(`/travel-spaces/${space.id}/invites`, {
          token,
          method: 'POST',
          body: { open: true, days: 7 },
        });
        await Share.share({ message: inviteMessage(invite.token, invite.invitee_name) });
      }
      track('dates', 'finished');
      go(STEPS.indexOf('notify'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the trip.');
    } finally {
      setBusy(false);
    }
  }

  async function finish(ask: boolean) {
    setBusy(true);
    try {
      if (ask && token) {
        const granted = await registerForPush(token, true, true);
        await api('/preferences', { token, method: 'PUT', body: { notifications_enabled: !!granted } }).catch(() => undefined);
        if (granted) success();
      }
      track('notify', ask ? 'finished' : 'skipped');
      await api('/preferences', { token, method: 'PUT', body: { onboarding_done: true, onboarding_step: STEPS.length } }).catch(() => undefined);
      const space = spaceRef.current;
      router.replace(space ? (`/spaces/${space.id}` as never) : '/(tabs)');
    } finally {
      setBusy(false);
    }
  }

  async function skipAll() {
    track(step, 'skipped');
    await api('/preferences', { token, method: 'PUT', body: { onboarding_done: true } }).catch(() => undefined);
    router.replace('/(tabs)');
  }

  // ----- the trip so far -----
  const tripLines = useMemo(() => {
    const out: { icon: SFSymbol; text: string }[] = [];
    if (dream) out.push({ icon: 'mappin.and.ellipse', text: dream.name });
    if (stepIx > 1 && country) out.push({ icon: 'airplane.departure', text: `From ${airport || city || COUNTRIES.find((c) => c.code === country)?.name || country}` });
    if (stepIx > 2 && party) out.push({ icon: 'person.2.fill', text: party === 'solo' ? 'Solo' : party === 'couple' ? 'Two of you' : `${groupSize} of you` });
    if (stepIx > 3) out.push({ icon: 'gauge.with.dots.needle.50percent', text: `${PACE_LABEL[paceIx]} · ${BUDGET_LABEL[budgetIx]}` });
    if (stepIx > 4 && interests.length) out.push({ icon: 'heart.fill', text: interests.slice(0, 3).join(', ').toLowerCase() });
    return out;
  }, [dream, stepIx, country, airport, city, party, groupSize, paceIx, budgetIx, interests]);

  const showCard = stepIx >= 1 && stepIx <= 4;
  const canContinue: Record<StepId, boolean> = {
    dream: !!dream,
    home: !!country,
    party: !!party,
    style: true,
    taste: true,
    building: false,
    payoff: true,
    dates: !!range.start && !!range.end,
    notify: true,
  };
  const progress = stepIx === 0 ? null : 0.16 + (stepIx / (STEPS.length - 1)) * 0.84;
  const enter = reduced ? FadeIn : FadeInRight.springify().damping(18);
  const leave = reduced ? undefined : FadeOutLeft.duration(160);

  if (!booted) return <View style={styles.root} />;

  const label = dream?.name ?? 'your trip';

  return (
    <View style={styles.root}>
      <Backdrop pass={stepIx} lane={stepIx % 3} />
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: space.xl }}>
        <ProgressTrail progress={progress} />
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Animated.View key={step} entering={enter} exiting={leave}>
            {step === 'dream' ? (
              <>
                <Ask title="Where would you go if nothing was in the way?" hint="Pick a place, or search for yours. I will build a trip around it." />
                <CityField label="Search any city" value={dream && !DREAMS.some((d) => d.name === dream.name) ? dream.name : ''} token={token}
                  placeholder="Type a city" onChange={(name) => pickDream(name, findCity(name)?.country ?? null, null)} />
                <View style={styles.grid}>
                  {DREAMS.map((d) => (
                    <PhotoTile key={d.name} name={d.name === 'Denpasar' ? 'Bali' : d.name} sub={d.sub} color={d.tint} icon={d.icon} selected={dream?.name === d.name}
                      onPress={() => pickDream(d.name, d.country, d.line)} />
                  ))}
                </View>
                <Reaction text={reaction} />
              </>
            ) : null}

            {step === 'home' ? (
              <>
                <Ask title="Where are you flying from?" hint="So prices and flights are real for you, in your own currency." />
                <Dropdown label="Country" value={country} options={COUNTRIES.map((c) => ({ value: c.code, label: c.name }))}
                  onChange={(c) => { setCountry(c); setCity(''); setAirport(''); }} />
                <View style={{ height: space.md }} />
                <CityField label="City" value={city} token={token} placeholder={citiesOf(country)[0]?.city ?? 'Your city'}
                  onChange={(c) => { setCity(c); const a = airportsOf(country, c); if (a[0]) setAirport(a[0]); }} />
                <View style={{ height: space.md }} />
                {airports.length ? (
                  <Dropdown label="Nearest airport" value={airport} placeholder="Choose an airport" options={airports.map((a) => ({ value: a, label: airportLabel(a) }))} onChange={setAirport} />
                ) : null}
                {COUNTRY_CURRENCY[country] ? <Reaction text={`Prices will show in ${COUNTRY_CURRENCY[country]}.`} /> : null}
              </>
            ) : null}

            {step === 'party' ? (
              <>
                <Ask title="Who is coming?" hint="This changes the stays, the pace and what I suggest." />
                {PARTY.map((p) => (
                  <OptionCard key={p.id} icon={p.icon} tint={p.tint} title={p.title} sub={p.sub} selected={party === p.id}
                    onPress={() => { setParty(p.id); setReaction(p.line); const size = p.id === 'solo' ? 1 : p.id === 'couple' ? 2 : Math.max(groupSize, 3); setGroupSize(size); saveParty(p.id, size); }} />
                ))}
                {party === 'family' || party === 'friends' ? (
                  <Animated.View entering={FadeInDown}>
                    <Counter label="How many people" value={groupSize} min={3} max={20} onChange={(n) => { setGroupSize(n); saveParty(party, n); }} />
                  </Animated.View>
                ) : null}
                <Reaction text={reaction} />
              </>
            ) : null}

            {step === 'style' ? (
              <>
                <Ask title="How do you like to travel?" hint="Slide to what feels right. You can change it any time." />
                <StopSlider label="Pace" stops={PACE_LABEL} value={paceIx} onChange={(i) => { setPaceIx(i); saveStyle(i, budgetIx, lengthIx); }} />
                <StopSlider label="Budget" stops={BUDGET_LABEL} value={budgetIx} onChange={(i) => { setBudgetIx(i); saveStyle(paceIx, i, lengthIx); }} />
                <StopSlider label="How long" stops={LENGTH_LABEL} value={lengthIx} onChange={(i) => { setLengthIx(i); saveStyle(paceIx, budgetIx, i); }} />
              </>
            ) : null}

            {step === 'taste' ? (
              <>
                <Ask title="What makes a trip good for you?" hint="Pick up to five. I use them to choose the things in your itinerary." />
                <View style={styles.chips}>
                  {INTERESTS.map((i) => <Chip key={i} label={i} selected={interests.includes(i)} onPress={() => toggleInterest(i)} />)}
                </View>
                <Text style={styles.sub}>Anything you eat differently?</Text>
                <View style={styles.chips}>
                  {DIETS.map(([l, v]) => <Chip key={v} label={l} selected={diets.includes(v)} onPress={() => toggleDiet(v)} />)}
                </View>
              </>
            ) : null}

            {step === 'building' ? (
              <Building name={label} home={airport || city || 'home'} interests={interests} days={LENGTH_LABEL[lengthIx]} ticks={ticks} error={buildError} onRetry={() => void build()} onSkip={() => go(STEPS.indexOf('notify'))} />
            ) : null}

            {step === 'payoff' && preview ? <Payoff preview={preview} name={label} onEdit={() => go(0)} /> : null}

            {step === 'dates' ? (
              <>
                <Ask title="Make it real" hint={`When do you want to go to ${label}? I picked the dates that fit your plan.`} />
                <DateRangeField label="Dates" start={range.start} end={range.end} placeholder="Choose dates" clearable={false} minimumDate={new Date()}
                  onChange={(s, e) => setRange({ start: s, end: e })} />
                <View style={{ height: space.md }} />
                <OptionCard icon="person.badge.plus" tint="sky" title="Invite someone to plan with me" sub="Share a link after the trip is created" selected={inviteOn} onPress={() => setInviteOn((v) => !v)} />
                {error ? <ErrorNote message={error} /> : null}
              </>
            ) : null}

            {step === 'notify' ? (
              <>
                <Ask title="Want a nudge when it matters?" hint="Flight changes, price drops on your trip and a reminder before you go. Nothing else." />
                <TripCard lines={[{ icon: 'bell.badge', text: 'Only things about your trips' }]} />
              </>
            ) : null}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      {showCard && tripLines.length ? (
        <View style={styles.cardWrap} pointerEvents="none">
          <TripCard lines={tripLines} />
        </View>
      ) : null}

      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {step === 'building' ? null : step === 'payoff' ? (
          <Button label="Create this trip" onPress={() => next()} icon="sparkles" />
        ) : step === 'dates' ? (
          <Button label="Create my trip" onPress={() => void createTrip()} busy={busy} busyLabel="Creating…" disabled={!canContinue.dates} />
        ) : step === 'notify' ? (
          <>
            <Button label="Turn on reminders" onPress={() => void finish(true)} busy={busy} />
            <Button label="Not now" variant="quiet" size="md" onPress={() => void finish(false)} />
          </>
        ) : (
          <>
            <Button label={step === 'taste' ? 'Build my trip' : 'Continue'} onPress={() => { if (step === 'home') saveHome(); next(); }} disabled={!canContinue[step]}
              disabledReason={step === 'dream' ? 'Pick a place to continue.' : undefined} />
            {step === 'dream' ? <Button label="Skip for now" variant="quiet" size="md" onPress={() => void skipAll()} /> : null}
            {stepIx > 0 && step !== 'dream' && step !== 'home' && step !== 'taste' ? <Button label="Skip" variant="quiet" size="md" onPress={() => next(true)} /> : null}
          </>
        )}
      </View>
    </View>
  );
}

function Building({ name, home, interests, days, ticks, error, onRetry, onSkip }: { name: string; home: string; interests: string[]; days: string; ticks: number; error: string | null; onRetry: () => void; onSkip: () => void }) {
  useScheme();
  const rows = [
    `Checking flights from ${home}`,
    'Finding the best months to go',
    `Choosing places for ${interests.length ? interests.slice(0, 3).join(', ').toLowerCase() : 'your day'}`,
    `Laying out ${days.toLowerCase()} in ${name}`,
  ];
  return (
    <View style={{ paddingTop: space.xl }}>
      <Ask title={`Building your ${name} trip`} hint="Real fares and real places, matched to what you told me." />
      {rows.map((text, i) => {
        const done = ticks > i;
        const active = ticks === i && !error;
        return (
          <Animated.View key={text} entering={FadeInDown.delay(i * 120)} style={styles.buildRow}>
            <SymbolView name={done ? 'checkmark.circle.fill' : active ? 'circle.dotted' : 'circle'} size={22} tintColor={done ? theme.moss : active ? theme.clay : theme.outline} />
            <Text style={[styles.buildText, !done && !active && { color: theme.faint }]}>{text}</Text>
          </Animated.View>
        );
      })}
      {error ? (
        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <ErrorNote message={error} />
          <Button label="Try again" onPress={onRetry} />
          <Button label="Skip this" variant="quiet" size="md" onPress={onSkip} />
        </View>
      ) : null}
    </View>
  );
}

function Payoff({ preview, name, onEdit }: { preview: DreamPreview; name: string; onEdit: () => void }) {
  useScheme();
  const byDay = useMemo(() => {
    const map = new Map<string, typeof preview.itinerary.tiles>();
    for (const t of preview.itinerary.tiles) map.set(t.day, [...(map.get(t.day) ?? []), t]);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(0, 4);
  }, [preview]);
  const best = preview.best_days.slice(0, 3);
  const flights = preview.flights.slice(0, 2);
  return (
    <View>
      <Ask title={`Your ${name} trip is ready`} hint={`${prettyDay(preview.dates.start)} to ${prettyDay(preview.dates.end)}${preview.dates.source === 'estimate' ? ' (estimated: no fares cached yet)' : ' (cheapest fares)'}`} />

      <Text style={styles.section}>Best months to go</Text>
      {best.length ? (
        <View style={styles.chips}>
          {best.map((b) => <Chip key={b.month} label={`${b.label}${b.price ? ` · ${money(Number(b.price), b.currency)}` : ''}`} />)}
        </View>
      ) : <Example>Example: no fares cached yet</Example>}

      <Text style={styles.section}>Flights from {preview.origin}</Text>
      {flights.length ? flights.map((f) => (
        <View key={f.external_id} style={styles.line}>
          <Text style={styles.lineTitle} numberOfLines={1}>{f.name}</Text>
          <Text style={styles.lineSub}>{f.price_amount ? money(Number(f.price_amount), f.price_currency) : 'See price'}</Text>
        </View>
      )) : <Example>Example: live flights unavailable right now</Example>}

      <Text style={styles.section}>Your itinerary</Text>
      {preview.live.itinerary ? byDay.map(([day, tiles], n) => (
        <Animated.View key={day} entering={FadeInDown.delay(n * 120)} style={styles.dayCard}>
          <Text style={styles.dayHead}>Day {n + 1} · {prettyDay(day)}</Text>
          {tiles.map((t) => (
            <View key={`${t.tab}-${t.title}`} style={styles.tileRow}>
              <SymbolView name={t.tab === 'food' ? 'fork.knife' : t.tab === 'stay' ? 'bed.double.fill' : 'figure.walk'} size={14} tintColor={theme.muted} />
              <Text style={styles.tileText} numberOfLines={1}>{t.title}</Text>
            </View>
          ))}
        </Animated.View>
      )) : <Example>Example: places unavailable right now, you can plan them inside the trip</Example>}

      <View style={{ marginTop: space.lg }}>
        <Button label="Edit my answers" variant="quiet" size="md" onPress={onEdit} />
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  root: { flex: 1, backgroundColor: theme.paper },
  body: { paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: 220 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.md, marginTop: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg },
  sub: { ...type.headline, color: theme.ink, fontWeight: '700', marginTop: space.lg, marginBottom: space.md },
  section: { ...type.headline, color: theme.ink, fontWeight: '800', marginTop: space.lg, marginBottom: space.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: theme.surface, borderRadius: radius.card, padding: space.md, marginBottom: space.sm, borderWidth: 1, borderColor: theme.line },
  lineTitle: { ...type.subhead, color: theme.ink, fontWeight: '600', flex: 1, marginRight: space.md },
  lineSub: { ...type.subhead, color: theme.moss, fontWeight: '800' },
  dayCard: { backgroundColor: theme.surface, borderRadius: radius.card, padding: space.md, marginBottom: space.sm, borderWidth: 1, borderColor: theme.line, gap: 6 },
  dayHead: { ...type.footnote, color: theme.muted, fontWeight: '800' },
  tileRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tileText: { ...type.subhead, color: theme.ink, flex: 1 },
  buildRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
  buildText: { ...type.headline, color: theme.ink, fontWeight: '600', flex: 1 },
  cardWrap: { position: 'absolute', left: space.xl, right: space.xl, bottom: 150 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.xl, paddingTop: space.md, gap: space.xs, backgroundColor: theme.paper },
}));
