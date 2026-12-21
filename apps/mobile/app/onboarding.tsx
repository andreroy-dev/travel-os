import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Keyboard, KeyboardAvoidingView, Platform, ScrollView, type ScrollViewInstance, Share, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CityField } from '@/components/CityField';
import { isoDate } from '@/components/DateField';
import { DateRangeField } from '@/components/DateRangeField';
import { Dropdown } from '@/components/Dropdown';
import { PressableScale, SkeletonList, useReducedMotion } from '@/components/motion';
import { FlightMap, MAP_OVERLAP } from '@/components/onboarding/FlightMap';
import { ActivityTile, AlertPreview, Ask, BuildStep, Counter, FlightTicket, Note, OptionCard, PlaceTile, PlanLine, Rise, StayCard, StayHero, StopSlider } from '@/components/onboarding/parts';
import { createStyles, useScheme } from '@/components/theme';
import { radius } from '@/components/tokens';
import { Button, Chip, ErrorNote, space, theme, type } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { COUNTRIES } from '@/lib/countries';
import { addDays, prettyDay } from '@/lib/dates';
import { money } from '@/lib/discover';
import { locate, type MapPoint } from '@/lib/geo';
import { success } from '@/lib/haptics';
import { inviteMessage } from '@/lib/invite';
import { setDreamPreview, type DreamPreview } from '@/lib/onboarding';
import { airportLabel, airportsInCountry, airportsOf, citiesOf, COUNTRY_CURRENCY, findCity } from '@/lib/places';
import { registerForPush } from '@/lib/push';
import { useSession } from '@/lib/session';
import type { Preferences } from '@/lib/types';

type StepId = 'dream' | 'home' | 'party' | 'style' | 'taste' | 'building' | 'dates' | 'planning' | 'payoff' | 'notify';
const STEPS: StepId[] = ['dream', 'home', 'party', 'style', 'taste', 'building', 'dates', 'planning', 'payoff', 'notify'];

/** The step Back returns to: the last one with answers on it. Building screens are passed over, and once the trip is made (notify) there is no going back. */
function backTo(ix: number): number | null {
  if (ix <= 0 || STEPS[ix] === 'notify') return null;
  let to = ix - 1;
  while (to > 0 && (STEPS[to] === 'building' || STEPS[to] === 'planning')) to--;
  return to;
}

const DREAMS: { name: string; country: string; sub: string; tint: 'teal' | 'coral' | 'sun' | 'sky' | 'plum' | 'rose' | 'sage' | 'stone'; icon: SFSymbol; line: string }[] = [
  { name: 'Tokyo', country: 'JP', sub: 'Neon and ramen', tint: 'rose', icon: 'building.2', line: 'Tokyo: great taste. Food and city lovers never run out of things to do.' },
  { name: 'Paris', country: 'FR', sub: 'Cafes and art', tint: 'plum', icon: 'sparkles', line: 'Paris, always a good idea.' },
  { name: 'Denpasar', country: 'ID', sub: 'Beach and temples', tint: 'teal', icon: 'sun.max', line: 'Bali: slow mornings and warm water. Noted.' },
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
    if (STEPS[to] === 'building') setTimeout(() => void build(false), 0);
    if (STEPS[to] === 'planning') setTimeout(() => void build(true), 0);
  }

  const previous = backTo(stepIx);
  function back() {
    if (previous == null) return;
    building.current++; // drops any build still running, so it cannot jump forward afterwards
    Keyboard.dismiss();
    go(previous);
  }

  useEffect(() => {
    if (previous == null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previous]);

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
  const build = useCallback(async (plan: boolean) => {
    if (!token || !dream) return;
    const run = ++building.current;
    setBuildError(null);
    setTicks(0);
    // Each tick is shown once the thing it names has really started; the last one waits for the answer.
    const timers = [700, 1500, 2300].map((ms, i) => setTimeout(() => building.current === run && setTicks(i + 1), ms));
    const started = Date.now();
    try {
      const qs = `destination=${encodeURIComponent(dream.name)}${dream.country ? `&country=${dream.country}` : ''}`;
      const chosen = plan && range.start ? `&start=${isoDate(range.start)}` : '';
      const out = await api<DreamPreview>(`/onboarding/preview?${qs}${chosen}`, { token });
      const wait = Math.max(0, 3000 - (Date.now() - started));
      await new Promise((r) => setTimeout(r, wait));
      if (building.current !== run) return;
      setDreamPreview(out);
      setPreview(out);
      setTicks(4);
      if (!plan) setRange({ start: fromIso(out.dates.start), end: fromIso(out.dates.end) });
      success();
      setTimeout(() => building.current === run && go(STEPS.indexOf(plan ? 'payoff' : 'dates')), 650);
    } catch (err) {
      if (building.current === run) setBuildError(err instanceof ApiError ? err.message : 'I could not build it just now.');
    } finally {
      timers.forEach(clearTimeout);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, dream, range.start]);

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
      track('payoff', 'finished');
      go(STEPS.indexOf('notify'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the trip.');
    } finally {
      setBusy(false);
    }
  }

  // The trip window we worked out, plus the cheapest other months, each the same number of nights.
  const recommended = useMemo(() => {
    if (!preview) return [];
    const nights = preview.dates.nights;
    const out = [{ start: preview.dates.start, end: preview.dates.end, label: `${prettyDay(preview.dates.start)} to ${prettyDay(preview.dates.end)}` }];
    for (const b of preview.best_days) {
      if (!b.depart || b.depart < isoDate(new Date())) continue;
      const end = addDays(b.depart, nights);
      if (out.some((o) => o.start === b.depart)) continue;
      out.push({ start: b.depart, end, label: `${prettyDay(b.depart)} to ${prettyDay(end)}` });
    }
    return out.slice(0, 3);
  }, [preview]);
  const recommendedNote = preview?.dates.source === 'fares'
    ? `The first is the cheapest time to fly${preview.origin ? ` from ${preview.origin}` : ''}. Pick another or choose your own dates below.`
    : 'A good time to go for your plan. Pick another or choose your own dates below.';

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
      // Always land on Home: the new trip is listed there, and it can be deleted from there.
      router.replace('/(tabs)');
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
    if (dream) out.push({ icon: 'mappin.and.ellipse', text: dream.name === 'Denpasar' ? 'Bali' : dream.name || 'Your trip' });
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
    planning: false,
    payoff: true,
    dates: !!range.start && !!range.end,
    notify: true,
  };
  const progress = stepIx === 0 ? null : 0.16 + (stepIx / (STEPS.length - 1)) * 0.84;
  // ----- the map and the panel -----
  const label = dream?.name === 'Denpasar' ? 'Bali' : dream?.name || 'your trip';
  const named = label !== 'your trip';
  const { height: screen } = useWindowDimensions();
  const scroller = useRef<ScrollViewInstance>(null);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [step]);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const destination = useMemo(() => {
    const at = dream?.name ? locate(dream.name, dream.country) : null;
    return at && dream ? { name: dream.name === 'Denpasar' ? 'Bali' : dream.name, at } : null;
  }, [dream]);
  const home = useMemo(() => {
    if (stepIx < 1 || !country) return null;
    const at = locate(city, country);
    return at ? { name: city || COUNTRIES.find((c) => c.code === country)?.name || country, at } : null;
  }, [stepIx, city, country]);
  // The plane moves along the route as the questions are answered, and lands with the finished trip.
  const flight = { dream: 0, home: 0.1, party: 0.2, style: 0.3, taste: 0.4, building: 0.45 + 0.15 * Math.min(ticks, 3), planning: 0.7 + 0.1 * Math.min(ticks, 3), payoff: 1, dates: 1, notify: 1 }[step];
  const share = { dream: 0.32, home: 0.29, party: 0.29, style: 0.29, taste: 0.29, building: 0.48, planning: 0.48, payoff: 0.3, dates: 0.29, notify: 0.34 }[step];

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <FlightMap
        height={Math.round(screen * share)}
        topInset={insets.top}
        progress={booted ? progress : null}
        places={LIGHTS}
        home={home}
        destination={destination}
        flight={flight}
        flightMs={(step === 'building' || step === 'planning') && ticks >= 3 ? 6000 : 900}
        pills={booted && showCard ? tripLines : NO_PILLS}
        compact={typing}
      />
      <KeyboardAvoidingView style={styles.panel} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroller} style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {booted && previous != null ? (
            <PressableScale onPress={back} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to the previous step">
              <SymbolView name="chevron.left" size={14} weight="semibold" tintColor={theme.ink} />
              <Text style={styles.backText}>Back</Text>
            </PressableScale>
          ) : null}
          {!booted ? (
            <SkeletonList count={4} />
          ) : (
            <Animated.View
              key={step}
              // Waits for the last step to clear, so two headings never sit on top of each other.
              entering={reduced ? undefined : FadeIn.duration(160).delay(110)}
              exiting={reduced ? undefined : FadeOut.duration(110)}
            >
              {step === 'dream' ? (
                <>
                  <Ask title="Where would you go if nothing was in the way?" hint="Pick a place, or search for yours. I will build a trip around it." reply={reaction} />
                  <Rise index={1} style={styles.over}>
                    <CityField
                      label="Search any city"
                      value={dream && !DREAMS.some((d) => d.name === dream.name) ? dream.name : ''}
                      token={token}
                      placeholder="Type a city"
                      onChange={(name) => pickDream(name, findCity(name)?.country ?? null, null)}
                    />
                  </Rise>
                  <View style={styles.grid}>
                    {DREAMS.map((d, i) => (
                      <Rise key={d.name} index={i + 2} style={styles.half}>
                        <PlaceTile
                          name={d.name === 'Denpasar' ? 'Bali' : d.name}
                          sub={d.sub}
                          color={d.tint}
                          icon={d.icon}
                          selected={dream?.name === d.name}
                          onPress={() => pickDream(d.name, d.country, d.line)}
                        />
                      </Rise>
                    ))}
                  </View>
                </>
              ) : null}

              {step === 'home' ? (
                <>
                  <Ask
                    title="Where are you flying from?"
                    hint="So prices and flights are real for you, in your own currency."
                    reply={COUNTRY_CURRENCY[country] ? `Prices will show in ${COUNTRY_CURRENCY[country]}.` : null}
                  />
                  <Rise index={1} style={styles.fields}>
                    <Dropdown
                      label="Country"
                      value={country}
                      options={COUNTRIES.map((c) => ({ value: c.code, label: c.name }))}
                      onChange={(c) => {
                        setCountry(c);
                        setCity('');
                        setAirport('');
                      }}
                    />
                    <CityField
                      label="City"
                      value={city}
                      token={token}
                      placeholder={citiesOf(country)[0]?.city ?? 'Your city'}
                      onChange={(c) => {
                        setCity(c);
                        const a = airportsOf(country, c);
                        if (a[0]) setAirport(a[0]);
                      }}
                    />
                    {airports.length ? (
                      <Dropdown
                        label="Nearest airport"
                        value={airport}
                        placeholder="Choose an airport"
                        options={airports.map((a) => ({ value: a, label: airportLabel(a) }))}
                        onChange={setAirport}
                      />
                    ) : null}
                  </Rise>
                </>
              ) : null}

              {step === 'party' ? (
                <>
                  <Ask title="Who is coming?" hint="This changes the stays, the pace and what I suggest." reply={reaction} />
                  {PARTY.map((p, i) => (
                    <Rise key={p.id} index={i + 1}>
                      <OptionCard
                        icon={p.icon}
                        tint={p.tint}
                        title={p.title}
                        sub={p.sub}
                        selected={party === p.id}
                        onPress={() => {
                          setParty(p.id);
                          setReaction(p.line);
                          const size = p.id === 'solo' ? 1 : p.id === 'couple' ? 2 : Math.max(groupSize, 3);
                          setGroupSize(size);
                          saveParty(p.id, size);
                        }}
                      />
                    </Rise>
                  ))}
                  {party === 'family' || party === 'friends' ? (
                    <Rise>
                      <Counter
                        label="How many people"
                        value={groupSize}
                        min={3}
                        max={20}
                        onChange={(n) => {
                          setGroupSize(n);
                          saveParty(party, n);
                        }}
                      />
                    </Rise>
                  ) : null}
                </>
              ) : null}

              {step === 'style' ? (
                <>
                  <Ask title="How do you like to travel?" hint="Slide to what feels right. You can change it any time." />
                  <Rise index={1}>
                    <StopSlider label="Pace" stops={PACE_LABEL} value={paceIx} onChange={(i) => { setPaceIx(i); saveStyle(i, budgetIx, lengthIx); }} />
                  </Rise>
                  <Rise index={2}>
                    <StopSlider label="Budget" stops={BUDGET_LABEL} value={budgetIx} onChange={(i) => { setBudgetIx(i); saveStyle(paceIx, i, lengthIx); }} />
                  </Rise>
                  <Rise index={3}>
                    <StopSlider label="How long" stops={LENGTH_LABEL} value={lengthIx} onChange={(i) => { setLengthIx(i); saveStyle(paceIx, budgetIx, i); }} />
                  </Rise>
                </>
              ) : null}

              {step === 'taste' ? (
                <>
                  <Ask title="What makes a trip good for you?" hint="Pick up to five. I use them to choose the things in your itinerary." />
                  <Rise index={1} style={styles.chips}>
                    {INTERESTS.map((i) => <Chip key={i} label={i} selected={interests.includes(i)} onPress={() => toggleInterest(i)} />)}
                  </Rise>
                  <Rise index={2}>
                    <Text style={styles.section} accessibilityRole="header">Anything you eat differently?</Text>
                    <View style={styles.chips}>
                      {DIETS.map(([l, v]) => <Chip key={v} label={l} selected={diets.includes(v)} onPress={() => toggleDiet(v)} />)}
                    </View>
                  </Rise>
                </>
              ) : null}

              {step === 'building' || step === 'planning' ? (
                <Building
                  name={label}
                  home={airport || city || 'home'}
                  interests={interests}
                  days={LENGTH_LABEL[lengthIx]}
                  ticks={ticks}
                  error={buildError}
                  onRetry={() => void build(step === 'planning')}
                  onSkip={() => go(STEPS.indexOf('notify'))}
                />
              ) : null}

              {step === 'payoff' && preview ? <><Payoff preview={preview} name={label} onEdit={() => go(0)} />{error ? <ErrorNote message={error} /> : null}</> : null}

              {step === 'dates' ? (
                <>
                  <Ask title="Best time to go" hint={`I picked the best time${named ? ` for ${label}` : ''}. Keep it, or change it, and I will build your itinerary and flights for those dates.`} />
                  <Rise index={1} style={styles.fields}>
                    {recommended.length ? (
                      <View style={styles.recommend}>
                        <Text style={styles.recommendHead}>Recommended time to go</Text>
                        <View style={styles.chips}>
                          {recommended.map((r) => (
                            <Chip
                              key={r.start}
                              label={r.label}
                              selected={!!range.start && isoDate(range.start) === r.start}
                              onPress={() => setRange({ start: fromIso(r.start), end: fromIso(r.end) })}
                            />
                          ))}
                        </View>
                        <Text style={styles.recommendNote}>{recommendedNote}</Text>
                      </View>
                    ) : null}
                    <DateRangeField
                      label="Dates"
                      start={range.start}
                      end={range.end}
                      placeholder="Choose dates"
                      clearable={false}
                      minimumDate={new Date()}
                      onChange={(s, e) => setRange({ start: s, end: e })}
                    />
                    <OptionCard
                      icon="person.badge.plus"
                      tint="sky"
                      title="Invite someone to plan with me"
                      sub="Share a link after the trip is created"
                      selected={inviteOn}
                      onPress={() => setInviteOn((v) => !v)}
                    />
                    {error ? <ErrorNote message={error} /> : null}
                  </Rise>
                </>
              ) : null}

              {step === 'notify' ? (
                <>
                  <Ask title="Want a nudge when it matters?" hint="Flight changes, price drops on your trip and a reminder before you go. Nothing else." />
                  <AlertPreview place={label} />
                </>
              ) : null}
            </Animated.View>
          )}
        </ScrollView>

        {booted && step !== 'building' && step !== 'planning' ? (
          <View style={[styles.bar, { paddingBottom: typing ? space.md : Math.max(insets.bottom, space.md) }]}>
            {step === 'payoff' ? (
              <Button label="Create this trip" icon="sparkles" onPress={() => void createTrip()} busy={busy} busyLabel="Creating…" />
            ) : step === 'dates' ? (
              <Button label="Looks good, build my itinerary" icon="sparkles" onPress={() => next()} disabled={!canContinue.dates} />
            ) : step === 'notify' ? (
              <>
                <Button label="Turn on reminders" onPress={() => void finish(true)} busy={busy} />
                <Button label="Not now" variant="quiet" size="md" width="full" onPress={() => void finish(false)} />
              </>
            ) : (
              <Button
                label={step === 'taste' ? 'Build my trip' : 'Continue'}
                onPress={() => {
                  if (step === 'home') saveHome();
                  next();
                }}
                disabled={!canContinue[step]}
                disabledReason={step === 'dream' ? 'Pick a place to continue.' : undefined}
              />
            )}
            {step === 'dream' ? <Button label="Skip for now" variant="quiet" size="md" width="full" onPress={() => void skipAll()} /> : null}
            {stepIx > 0 && step !== 'home' && step !== 'taste' && step !== 'payoff' && step !== 'dates' && step !== 'notify' ? (
              <Button label="Skip" variant="quiet" size="md" width="full" onPress={() => next(true)} />
            ) : null}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const LIGHTS = DREAMS.map((d) => locate(d.name, d.country)).filter((p): p is MapPoint => !!p);
const NO_PILLS: { icon: SFSymbol; text: string }[] = [];

function Building({ name, home, interests, days, ticks, error, onRetry, onSkip }: {
  name: string;
  home: string;
  interests: string[];
  days: string;
  ticks: number;
  error: string | null;
  onRetry: () => void;
  onSkip: () => void;
}) {
  useScheme();
  const named = name !== 'your trip';
  const rows = [
    `Checking flights from ${home}`,
    'Finding the best months to go',
    `Choosing places for ${interests.length ? interests.slice(0, 3).join(', ').toLowerCase() : 'your day'}`,
    `Laying out ${days.toLowerCase()}${named ? ` in ${name}` : ''}`,
  ];
  return (
    <View>
      <Ask title={named ? `Building your ${name} trip` : 'Building your trip'} hint="Real fares and real places, matched to what you told me." />
      {rows.map((text, i) => (
        <Rise key={text} index={i + 1}>
          <BuildStep text={text} state={ticks > i ? 'done' : ticks === i && !error ? 'active' : 'waiting'} />
        </Rise>
      ))}
      {error ? (
        <View style={styles.retry}>
          <ErrorNote message={error} />
          <Button label="Try again" onPress={onRetry} />
          <Button label="Skip this" variant="quiet" size="md" width="full" onPress={onSkip} />
        </View>
      ) : null}
    </View>
  );
}

function Payoff({ preview, name, onEdit }: { preview: DreamPreview; name: string; onEdit: () => void }) {
  useScheme();
  // One entry for every day of the trip, even a day nothing was found for.
  const byDay = useMemo(() => {
    const out: [string, typeof preview.itinerary.tiles][] = [];
    for (let n = 0; n < Math.max(preview.itinerary.days, 1); n += 1) {
      const day = addDays(preview.itinerary.start, n);
      out.push([day, preview.itinerary.tiles.filter((t) => t.day === day && t.tab !== 'stay')]);
    }
    return out;
  }, [preview]);
  const best = preview.best_days.slice(0, 3);
  const flight = preview.flights[0];
  const stays = preview.stays ?? [];
  const basis = preview.dates.source === 'chosen' ? 'your dates' : preview.dates.source === 'estimate' ? 'suggested dates' : 'the cheapest dates we found';
  const nights = preview.dates.nights;
  return (
    <View>
      <Ask
        title={name === 'your trip' ? 'Your trip is ready' : `Your ${name} trip is ready`}
        hint={`${prettyDay(preview.dates.start)} to ${prettyDay(preview.dates.end)} · ${nights} nights, ${basis}`}
      />

      <Rise index={1}>
        <Text style={[styles.section, styles.sectionFirst]} accessibilityRole="header">Where you will stay</Text>
        {stays.length ? (
          <>
            <StayHero stay={stays[0]} nights={nights} />
            {stays.length > 1 ? <Text style={styles.subhead}>Other options for your budget</Text> : null}
            {stays.slice(1).map((st) => <StayCard key={st.external_id} stay={st} nights={nights} />)}
          </>
        ) : <Note>We could not load stays just now. You can pick one inside the trip.</Note>}
      </Rise>

      <Rise index={2}>
        <Text style={styles.section} accessibilityRole="header">Your {byDay.length} days</Text>
        {preview.live.itinerary ? null : <Note>We could not load places just now. You can plan your days inside the trip.</Note>}
      </Rise>
      {preview.live.itinerary ? byDay.map(([day, tiles], n) => (
        <Rise key={day} index={n + 3} style={styles.day}>
          <View style={styles.rail}>
            <View style={styles.dot} />
            {n < byDay.length - 1 ? <View style={styles.thread} /> : null}
          </View>
          <View style={styles.dayBody}>
            <Text style={styles.dayHead}>Day {n + 1} · {prettyDay(day)}</Text>
            {n === 0 && stays[0] ? <PlanLine icon="house.fill" title={`Check in: ${stays[0].name}`} /> : null}
            {tiles.length ? null : <PlanLine icon="sparkles" title="Free day" note="Leave it open, or add something inside the trip" />}
            {tiles.map((t) => {
              const key = `${t.tab}-${t.title}`;
              if (t.tab === 'food') return <PlanLine key={key} icon="fork.knife" title={t.title} />;
              return <ActivityTile key={key} title={t.title} listing={t.listing} />;
            })}
          </View>
        </Rise>
      )) : null}

      <Rise index={9}>
        <Text style={styles.section} accessibilityRole="header">{preview.origin ? `Flights from ${preview.origin}` : 'Flights'}</Text>
        {flight ? (
          <>
            <FlightTicket flight={flight} showPrice />
            <FlightTicket flight={flight} back />
          </>
        ) : <Note>No live flight prices right now. You can search flights any time in Discover.</Note>}
      </Rise>

      <Rise index={10}>
        <Text style={styles.section} accessibilityRole="header">Best months to go</Text>
        {best.length ? best.map((b) => (
          <View key={b.month} style={styles.line}>
            <Text style={styles.lineTitle}>{b.label}</Text>
            {b.price ? <Text style={styles.price}>{money(Number(b.price), b.currency)}</Text> : null}
          </View>
        )) : <Note>Prices for this route are not available yet.</Note>}
      </Rise>

      <View style={styles.edit}>
        <Button label="Edit my answers" variant="quiet" size="md" width="full" onPress={onEdit} />
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  root: { flex: 1, backgroundColor: theme.paper },
  panel: { flex: 1, marginTop: -MAP_OVERLAP, borderTopLeftRadius: MAP_OVERLAP, borderTopRightRadius: MAP_OVERLAP, backgroundColor: theme.paper, overflow: 'hidden' },
  scroll: { flex: 1 },
  body: { paddingHorizontal: space.xl, paddingVertical: space.xxl },
  over: { zIndex: 2 },
  back: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4,
    paddingVertical: 6, paddingLeft: 8, paddingRight: 12, marginTop: -space.md, marginBottom: space.md,
    borderRadius: radius.pill, backgroundColor: theme.surface2,
  },
  backText: { ...type.footnote, color: theme.ink, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.md, marginTop: space.lg },
  half: { width: '48.5%' },
  fields: { gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  section: { ...type.headline, color: theme.ink, fontWeight: '700', marginTop: space.xxl, marginBottom: space.md },
  sectionFirst: { marginTop: 0 },
  day: { flexDirection: 'row', gap: space.md },
  rail: { width: 12, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 3, borderWidth: 3, borderColor: theme.clay, backgroundColor: theme.paper },
  thread: { flex: 1, width: 2, marginTop: 4, borderRadius: 1, backgroundColor: theme.line },
  dayBody: { flex: 1, gap: space.sm, paddingBottom: space.xl },
  dayHead: { ...type.footnote, color: theme.muted, fontWeight: '600' },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: theme.line },
  lineTitle: { ...type.body, color: theme.ink, flex: 1 },
  price: { ...type.body, color: theme.ink, fontWeight: '700', fontVariant: ['tabular-nums'] },
  edit: { marginTop: space.xl },
  subhead: { ...type.footnote, color: theme.muted, marginBottom: space.sm },
  recommend: { gap: space.sm, padding: space.lg, borderRadius: radius.card, backgroundColor: theme.mossSoft },
  recommendHead: { ...type.footnote, color: theme.moss, fontWeight: '700' },
  recommendNote: { ...type.footnote, color: theme.muted },
  retry: { gap: space.sm, marginTop: space.lg },
  bar: { paddingHorizontal: space.xl, paddingTop: space.md, gap: space.xs, borderTopWidth: 1, borderTopColor: theme.line, backgroundColor: theme.paper },
}));
