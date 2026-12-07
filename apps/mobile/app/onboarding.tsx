import { theme } from '@/components/ui';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInRight,
  FadeOut,
  FadeOutLeft,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressableScale, useReducedMotion } from '@/components/motion';
import { ApiError, api } from '@/lib/api';
import { COUNTRIES } from '@/lib/countries';
import { currencies } from '@/lib/currencies';
import { COUNTRY_CURRENCY, airportLabel, airportsInCountry, airportsOf, citiesOf } from '@/lib/places';
import { success, tap, warning } from '@/lib/haptics';
import { Building } from '@/components/BuildingTrip';
import { markOnboardingSkipped, setDreamPreview } from '@/lib/onboarding';
import { useSession } from '@/lib/session';
import type { Preferences } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

/** Design tokens from the wireframe system sheet (K1). Coral carries an ink label for contrast. */
const c = {
  // Getters, so the onboarding hero follows light and dark mode (dark: the deep teal hero surface).
  get teal() { return theme.hero; },
  get tealDeep() { return theme.heroDeep; },
  tealSoft: 'rgba(255,255,255,0.14)',
  get coral() { return theme.clay; },
  /** Light fill on the hero (selected choice, inputs); its text stays dark in both schemes. */
  get cream() { return theme.cream; },
  ink: '#14211c',
  get white() { return theme.onHero; },
  onTeal: 'rgba(255,255,255,0.78)',
};

type Country = { code: string; name: string };
type CountryTarget = 'home_country' | 'residency_country' | 'passport_nationality';
type PickTarget = CountryTarget | 'home_city' | 'nearest_airport' | 'dream';
type PickItem = { key: string; label: string; sub?: string };
type Prefs = Partial<Preferences>;
type Option<T extends string> = { value: T; label: string; hint?: string };

// First run is five short questions that build the first trip: the dream, home, who is coming, interests, style.
// Currency follows the home country, and passport is asked later, when a visa note needs it.
const FIRST_RUN = [15, 0, 2, 9, 4] as const;
// "Finish your profile" from Profile asks the rest, in the same screens.
const MORE = [3, 5, 6, 7, 8, 10, 11, 12, 13] as const;
const SECTION: Record<number, string> = {
  0: 'HOME', 1: 'HOME', 2: 'TRAVEL', 3: 'TRAVEL', 4: 'BUDGET', 5: 'BUDGET', 6: 'STAYS', 7: 'STAYS',
  8: 'FLIGHTS', 9: 'INTERESTS', 10: 'STYLE', 11: 'STYLE', 12: 'NEEDS', 13: 'PROVIDERS', 14: 'CURRENCY', 15: 'YOUR DREAM',
};

// Rough units per US dollar, only to pick a sensible starting point and step for the nightly spend.
const PER_USD: Record<string, number> = {
  USD: 1, EUR: 0.92, GBP: 0.79, INR: 83, CHF: 0.88, JPY: 150, AUD: 1.5, CAD: 1.36, NZD: 1.65, SGD: 1.35, HKD: 7.8,
  CNY: 7.2, KRW: 1350, THB: 35, IDR: 15500, MYR: 4.7, PHP: 56, VND: 25000, AED: 3.67, SAR: 3.75, TRY: 32, SEK: 10.5,
  NOK: 10.6, DKK: 6.9, PLN: 4, CZK: 23, HUF: 360, BRL: 5, MXN: 17, ZAR: 18.5, MAD: 10,
};
function niceStep(value: number): number {
  const mag = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  const lead = value / mag;
  return mag * (lead < 1.5 ? 1 : lead < 3.5 ? 2 : lead < 7.5 ? 5 : 10);
}
/** Starting value, step and ceiling for the nightly spend in a given currency. */
function spendScale(code: string | null | undefined) {
  const rate = PER_USD[code ?? 'USD'] ?? 1;
  const step = niceStep(10 * rate);
  return { step, def: Math.max(step, Math.round((80 * rate) / step) * step), max: step * 500 };
}

const PARTY: Option<'solo' | 'couple' | 'family' | 'friends'>[] = [
  { value: 'solo', label: 'Solo' }, { value: 'couple', label: 'Couple' },
  { value: 'family', label: 'Family' }, { value: 'friends', label: 'Friends' },
];
const LENGTH: Option<'weekend' | 'week' | 'two_three_weeks' | 'month_plus' | 'open'>[] = [
  { value: 'weekend', label: 'A weekend' }, { value: 'week', label: 'About a week' },
  { value: 'two_three_weeks', label: '2 to 3 weeks' }, { value: 'month_plus', label: 'A month or more' },
  { value: 'open', label: 'It varies' },
];
const FLEX: Option<'fixed' | 'few_days' | 'flexible_month'>[] = [
  { value: 'fixed', label: 'Fixed dates' }, { value: 'few_days', label: 'A few days either way' },
  { value: 'flexible_month', label: 'Any time in the month' },
];
const BUDGET: Option<'shoestring' | 'comfort' | 'luxury'>[] = [
  { value: 'shoestring', label: 'Lean', hint: 'Hostels, street food, deals' },
  { value: 'comfort', label: 'Comfortable', hint: 'Good hotels, a few treats' },
  { value: 'luxury', label: 'Treat myself', hint: 'Premium stays and experiences' },
];
const STAYS = ['Hotel', 'Apartment', 'Hostel', 'Guesthouse', 'Resort', 'Kitchen', 'Workspace', 'Pool', 'Quiet', 'Pet-friendly'];
const STAY_PRIORITY: Option<'price' | 'rating' | 'closeness'>[] = [
  { value: 'price', label: 'Price', hint: 'Cheapest sensible option' },
  { value: 'rating', label: 'Rating', hint: 'Best reviewed' },
  { value: 'closeness', label: 'Closeness', hint: 'Near what I came for' },
];
const STOPS: Option<'direct' | 'one' | 'any'>[] = [
  { value: 'direct', label: 'Direct only' }, { value: 'one', label: 'Up to one stop' }, { value: 'any', label: 'Any' },
];
const SORT: Option<'cheapest' | 'fastest' | 'best_match'>[] = [
  { value: 'cheapest', label: 'Cheapest' }, { value: 'fastest', label: 'Fastest' }, { value: 'best_match', label: 'Best match' },
];
const TIMES = ['Morning', 'Afternoon', 'Evening', 'Overnight'];
const INTERESTS = ['Food', 'Beaches', 'Hiking', 'Museums', 'Nightlife', 'Markets', 'Wildlife', 'Architecture', 'Wellness', 'Adventure', 'Shopping', 'Music'];
const PACES = ['relaxed', 'balanced', 'packed'] as const;
const CLIMATES: Option<'warm' | 'mild' | 'cold' | 'any'>[] = [
  { value: 'warm', label: 'Warm' }, { value: 'mild', label: 'Mild' }, { value: 'cold', label: 'Cool' }, { value: 'any', label: 'Any' },
];
const FOOD = ['Vegetarian', 'Vegan', 'Halal', 'Kosher', 'Gluten-free', 'No nuts', 'No dairy', 'Anything goes'];
const ACCESS = ['Step-free access', 'Lift in building', 'Limited walking', 'Quiet spaces', 'Service animal'];
const PROVIDER_REGION: Option<'home' | 'destination'>[] = [
  { value: 'home', label: 'From home', hint: 'Providers I know in my country' },
  { value: 'destination', label: 'At the destination', hint: 'Local providers where I am going' },
];
const MAX_INTERESTS = 5;
const DREAMS: { name: string; country: string }[] = [
  { name: 'Bali', country: 'ID' }, { name: 'Tokyo', country: 'JP' }, { name: 'Paris', country: 'FR' }, { name: 'Santorini', country: 'GR' },
  { name: 'Lisbon', country: 'PT' }, { name: 'Rome', country: 'IT' }, { name: 'Bangkok', country: 'TH' }, { name: 'Dubai', country: 'AE' },
  { name: 'New York', country: 'US' }, { name: 'Cape Town', country: 'ZA' }, { name: 'Reykjavik', country: 'IS' }, { name: 'Marrakech', country: 'MA' },
  { name: 'Sydney', country: 'AU' }, { name: 'Barcelona', country: 'ES' }, { name: 'London', country: 'GB' }, { name: 'Singapore', country: 'SG' },
  { name: 'Istanbul', country: 'TR' }, { name: 'Mexico City', country: 'MX' }, { name: 'Cusco', country: 'PE' }, { name: 'Maldives', country: 'MV' },
];
const dreamKey = (d: { name: string; country: string }) => `${d.name}|${d.country}`;
const PROVIDERS = ['Booking.com', 'Agoda', 'Skyscanner', 'Viator', 'Google Maps'];

function findCountry(code: string | null | undefined): Country | null {
  if (!code) return null;
  return COUNTRIES.find((item) => item.code === code.toUpperCase()) ?? null;
}
const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');
const toggle = (list: string[] | undefined, item: string) =>
  (list ?? []).includes(item) ? (list ?? []).filter((x) => x !== item) : [...(list ?? []), item];

export default function OnboardingScreen() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { part } = useLocalSearchParams<{ part?: string }>();
  const more = part === 'more' || part === 'passport';
  // "passport" asks only for the passport and residence, from the getting-started checklist or a visa note.
  const ORDER: readonly number[] = part === 'passport' ? [1] : more ? MORE : FIRST_RUN;
  const TOTAL = ORDER.length;
  const [prefs, setPrefs] = useState<Prefs>({});
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<'steps' | 'building'>('steps');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<PickTarget | null>(null);
  const [query, setQuery] = useState('');
  const pending = useRef(0);

  useEffect(() => {
    if (!token) return;
    api<Preferences>('/preferences', { token })
      .then((p) => {
        setPrefs(p);
        const saved = p.onboarding_step ?? 0;
        if (!more && saved > 0 && saved < TOTAL) setStep(saved);
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, [token, more, TOTAL]);

  // Every answer is saved the moment it is given. The screen updates first and the save follows.
  const patch = useCallback(
    (body: Prefs) => {
      setPrefs((current) => ({ ...current, ...body }));
      if (!token) return;
      pending.current += 1;
      api('/preferences', { token, method: 'PUT', body })
        .then(() => setError(null))
        .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not save that answer. Check your connection.'))
        .finally(() => {
          pending.current -= 1;
        });
    },
    [token],
  );

  const go = useCallback(
    (next: number) => {
      if (next >= TOTAL && more) {
        success();
        router.back();
        return;
      }
      if (next >= TOTAL) {
        patch({ onboarding_step: TOTAL, onboarding_done: true });
        if (prefs.dream_destination && prefs.dream_country && prefs.home_country) setPhase('building');
        else leave('/(tabs)');
        return;
      }
      setStep(next);
      if (!more) patch({ onboarding_step: next });
    },
    [patch, more, TOTAL, router, prefs.dream_destination, prefs.dream_country, prefs.home_country],
  );

  const countryOf = (target: CountryTarget) => findCountry(prefs[target]);
  const items = useMemo<PickItem[]>(() => {
    const needle = query.trim().toLowerCase();
    let list: PickItem[] = [];
    if (picking === 'home_city') list = citiesOf(prefs.home_country).map((x) => ({ key: x.city, label: x.city }));
    else if (picking === 'nearest_airport') {
      const near = airportsOf(prefs.home_country, prefs.home_city);
      const codes = near.length ? near : airportsInCountry(prefs.home_country);
      list = codes.map((code) => ({ key: code, label: airportLabel(code) }));
    } else if (picking === 'dream') {
      const known = new Set(DREAMS.map((d) => d.name));
      list = [
        ...DREAMS.map((d) => ({ key: dreamKey(d), label: d.name, sub: findCountry(d.country)?.name })),
        ...COUNTRIES.filter((x) => !known.has(x.name)).map((x) => ({ key: `${x.name}|${x.code}`, label: x.name, sub: 'Country' })),
      ];
    } else if (picking) list = COUNTRIES.map((x) => ({ key: x.code, label: x.name, sub: x.code }));
    if (!needle) return list;
    return list.filter((i) => i.label.toLowerCase().includes(needle) || i.key.toLowerCase().includes(needle));
  }, [picking, query, prefs.home_country, prefs.home_city]);

  function choose(key: string) {
    if (!picking) return;
    if (picking === 'dream') {
      const [name, code] = key.split('|');
      patch({ dream_destination: name, dream_country: code });
      success();
    } else if (picking === 'home_country') {
      // A new home country clears the city and airport that belonged to the old one, and suggests its currency.
      const currency = COUNTRY_CURRENCY[key];
      patch({
        home_country: key,
        home_city: null,
        nearest_airport: null,
        ...(currency ? { home_currency: currency, nightly_spend: spendScale(currency).def } : {}),
      });
    } else if (picking === 'home_city') {
      const near = airportsOf(prefs.home_country, key);
      patch({ home_city: key, nearest_airport: near.length ? near[0] : null });
    } else if (picking === 'nearest_airport') {
      patch({ nearest_airport: key.toUpperCase().slice(0, 3) });
    } else patch({ [picking]: key });
    setPicking(null);
    setQuery('');
  }

  function leave(to: string) {
    router.replace(to as never);
  }
  function exit() {
    if (more) return router.back();
    markOnboardingSkipped();
    leave('/(tabs)');
  }

  if (!loaded) {
    return (
      <View style={[styles.root, { justifyContent: 'center' }]}>
        <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
        <ActivityIndicator color={c.white} />
      </View>
    );
  }

  if (phase === 'building') {
    return (
      <Building
        token={token}
        home={prefs.home_city ?? countryOf('home_country')?.name ?? 'home'}
        dream={prefs.dream_destination ?? 'your dream'}
        country={prefs.dream_country ?? ''}
        onDone={(data) => {
          setDreamPreview(data);
          leave('/tour');
        }}
      />
    );
  }

  const countryStep = (target: CountryTarget, name: string) => (
    <View style={{ gap: 6 }}>
      <Text style={styles.fieldLabel}>{name}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          tap();
          setPicking(target);
        }}
        style={styles.picker}>
        <Text style={countryOf(target) ? styles.pickerValue : styles.pickerPlaceholder}>
          {countryOf(target) ? countryOf(target)!.name : 'Choose a country'}
        </Text>
      </Pressable>
    </View>
  );

  let title = '';
  let subtitle = '';
  let body: ReactNode = null;
  switch (ORDER[step]) {
    case 15: {
      title = 'If you could travel anywhere in the world, where would it be?';
      subtitle = 'Pick a place, or search for any city or country. Dream big.';
      const chosen = prefs.dream_destination;
      body = (
        <View style={{ gap: 16 }}>
          <DropdownField
            label="Your dream destination"
            value={chosen ? [chosen, findCountry(prefs.dream_country)?.name].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') : null}
            placeholder="Search anywhere"
            onPress={() => setPicking('dream')}
          />
          <Text style={styles.fieldLabel}>Popular dreams</Text>
          <Chips
            items={DREAMS.slice(0, 12).map((d) => d.name)}
            selected={chosen ? [chosen] : []}
            onToggle={(i) => {
              const d = DREAMS.find((x) => x.name === i);
              if (d) {
                success();
                patch({ dream_destination: d.name, dream_country: d.country });
              }
            }}
          />
          {chosen ? (
            <Animated.Text key={chosen} entering={reduced ? FadeIn : ZoomIn.springify()} style={styles.reaction}>
              {`${chosen}. Great pick. Let us see what it takes to get there.`}
            </Animated.Text>
          ) : null}
        </View>
      );
      break;
    }
    case 0:
      title = 'And where are you starting from?';
      subtitle = 'We will look for flights from here to your dream.';
      body = (
        <View style={{ gap: 14 }}>
          {countryStep('home_country', 'Home country')}
          <DropdownField
            label="Home city"
            value={prefs.home_city}
            placeholder={prefs.home_country ? 'Choose a city' : 'Choose a country first'}
            disabled={!prefs.home_country}
            onPress={() => setPicking('home_city')}
          />
          <DropdownField
            label="Nearest airport"
            value={prefs.nearest_airport ? airportLabel(prefs.nearest_airport) : null}
            placeholder={prefs.home_city ? 'Choose an airport' : 'Choose a city first'}
            disabled={!prefs.home_city}
            onPress={() => setPicking('nearest_airport')}
          />
          {prefs.home_country && prefs.home_currency ? (
            <Animated.Text entering={reduced ? FadeIn : FadeInDown} style={styles.reaction}>{`Prices will show in ${prefs.home_currency}.`}</Animated.Text>
          ) : null}
        </View>
      );
      break;
    case 1:
      title = 'Your passport and residence';
      subtitle = 'Used for visa and entry notes only.';
      body = (
        <View style={{ gap: 14 }}>
          {countryStep('passport_nationality', 'Passport nationality')}
          {countryStep('residency_country', 'Where you live now')}
        </View>
      );
      break;
    case 2:
      title = 'Who is coming along?';
      subtitle = 'We will size flights and stays for your group.';
      body = (
        <View style={{ gap: 14 }}>
          <Choices options={PARTY} value={prefs.travelling_party} onPick={(v) => patch({ travelling_party: v, group_size: v === 'solo' ? 1 : v === 'couple' ? 2 : prefs.group_size ?? null })} />
          {prefs.travelling_party === 'family' || prefs.travelling_party === 'friends' ? (
            <Stepper label="Usual group size" value={prefs.group_size ?? 3} min={2} max={20} onChange={(v) => patch({ group_size: v })} />
          ) : null}
          {prefs.travelling_party ? (
            <Animated.Text key={prefs.travelling_party} entering={reduced ? FadeIn : ZoomIn.springify()} style={styles.reaction}>
              {{ solo: 'Solo trips are the best for finding yourself.', couple: 'A trip for two. Lovely.', family: 'Family trips make the best stories.', friends: 'Friends make the best trips. You can even vote on plans together.' }[prefs.travelling_party]}
            </Animated.Text>
          ) : null}
        </View>
      );
      break;
    case 3:
      title = 'How long are your trips?';
      subtitle = 'And how flexible are your dates?';
      body = (
        <View style={{ gap: 18 }}>
          <Choices options={LENGTH} value={prefs.trip_length} onPick={(v) => patch({ trip_length: v })} />
          <Choices options={FLEX} value={prefs.date_flexibility} onPick={(v) => patch({ date_flexibility: v })} />
        </View>
      );
      break;
    case 4:
      title = 'How do you like to travel?';
      subtitle = 'This shapes which stays, food and flights we pick for you.';
      body = <Choices options={BUDGET} value={prefs.budget_level as 'shoestring' | 'comfort' | 'luxury' | null | undefined} onPick={(v) => patch({ budget_level: v })} />;
      break;
    case 5:
      title = 'Typical spend per night?';
      subtitle = `In ${prefs.home_currency ?? 'your currency'}. A rough number is fine.`;
      {
        const scale = spendScale(prefs.home_currency);
        body = <Stepper label={`Per night (${prefs.home_currency ?? 'USD'})`} value={prefs.nightly_spend ?? scale.def} min={0} max={scale.max} step={scale.step} big onChange={(v) => patch({ nightly_spend: v })} />;
      }
      break;
    case 6:
      title = 'What do you like to stay in?';
      subtitle = 'Choose any, including must-haves.';
      body = <Chips items={STAYS} selected={prefs.accommodation_preferences ?? []} onToggle={(i) => patch({ accommodation_preferences: toggle(prefs.accommodation_preferences, i) })} />;
      break;
    case 7:
      title = 'What matters most for stays?';
      subtitle = 'We will sort by this first.';
      body = <Choices options={STAY_PRIORITY} value={prefs.stay_priority} onPick={(v) => patch({ stay_priority: v })} />;
      break;
    case 8:
      title = 'How do you like to fly?';
      subtitle = 'Stops, time of day and what to sort by.';
      body = (
        <View style={{ gap: 18 }}>
          <Choices options={STOPS} value={prefs.flight_stops} onPick={(v) => patch({ flight_stops: v })} />
          <Chips items={TIMES} selected={prefs.flight_times ?? []} onToggle={(i) => patch({ flight_times: toggle(prefs.flight_times, i) })} />
          <Choices options={SORT} value={prefs.flight_sort} onPick={(v) => patch({ flight_sort: v })} />
        </View>
      );
      break;
    case 9:
      title = 'What makes a trip great for you?';
      subtitle = `Pick up to ${MAX_INTERESTS}. We use these to draft your days.`;
      body = (
        <View style={{ gap: 14 }}>
          <Chips
            items={INTERESTS}
            selected={prefs.interests ?? []}
            onToggle={(i) => {
              const now = prefs.interests ?? [];
              if (!now.includes(i) && now.length >= MAX_INTERESTS) {
                warning();
                return;
              }
              patch({ interests: toggle(now, i) });
            }}
          />
          <Text style={styles.reaction}>{`${(prefs.interests ?? []).length} of ${MAX_INTERESTS} picked`}</Text>
        </View>
      );
      break;
    case 10:
      title = 'What pace suits you?';
      subtitle = 'How full should your days be?';
      body = <Choices options={PACES.map((p) => ({ value: p, label: label(p) }))} value={prefs.pace} onPick={(v) => patch({ pace: v })} />;
      break;
    case 11:
      title = 'What climate do you prefer?';
      subtitle = 'We will lean toward places that match.';
      body = <Choices options={CLIMATES} value={prefs.climate} onPick={(v) => patch({ climate: v })} />;
      break;
    case 12:
      title = 'Food and access needs';
      subtitle = 'Dietary needs and anything that helps you get around.';
      body = (
        <View style={{ gap: 18 }}>
          <Chips items={FOOD} selected={prefs.food_preferences ?? []} onToggle={(i) => patch({ food_preferences: toggle(prefs.food_preferences, i) })} />
          <Chips
            items={ACCESS}
            selected={(prefs.accessibility_notes ?? '').split(', ').filter(Boolean)}
            onToggle={(i) => patch({ accessibility_notes: toggle((prefs.accessibility_notes ?? '').split(', ').filter(Boolean), i).join(', ') || null })}
          />
        </View>
      );
      break;
    case 13:
      title = 'Which providers first?';
      subtitle = 'Where should we look first, and who do you trust?';
      body = (
        <View style={{ gap: 18 }}>
          <Choices options={PROVIDER_REGION} value={prefs.provider_priority} onPick={(v) => patch({ provider_priority: v })} />
          <Chips items={PROVIDERS} selected={prefs.preferred_providers ?? []} onToggle={(i) => patch({ preferred_providers: toggle(prefs.preferred_providers, i) })} />
        </View>
      );
      break;
    case 14:
      title = 'Your currency';
      subtitle = 'Prices and budgets show in this.';
      body = (
        <Chips
          items={currencies.map((x) => x.code)}
          selected={prefs.home_currency ? [prefs.home_currency] : []}
          onToggle={(i) => {
            if (i !== prefs.home_currency) patch({ home_currency: i, nightly_spend: spendScale(i).def });
          }}
        />
      );
      break;
    default:
      title = 'Stay in the loop?';
      subtitle = 'Trip reminders, votes and booking confirmations.';
      body = (
        <Choices
          options={[{ value: 'on', label: 'Yes, notify me' }, { value: 'off', label: 'Not now' }]}
          value={prefs.notifications_enabled === undefined ? null : prefs.notifications_enabled ? 'on' : 'off'}
          onPick={(v) => patch({ notifications_enabled: v === 'on' })}
        />
      );
  }

  const last = step === TOTAL - 1;
  return (
    <View style={[styles.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          disabled={step === 0}
          onPress={() => {
            tap();
            go(step - 1);
          }}
          style={[styles.back, step === 0 && { opacity: 0.3 }]}>
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <ProgressBar value={(step + 1) / TOTAL} />
        <Pressable accessibilityRole="button" onPress={() => (last ? go(TOTAL) : go(step + 1))} hitSlop={10} style={styles.skipTop}>
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
          <Animated.View
            key={step}
            entering={reduced ? FadeIn.duration(120) : FadeInRight.duration(320)}
            exiting={reduced ? FadeOut.duration(120) : FadeOutLeft.duration(160)}
            style={{ gap: 12, paddingTop: 28 }}>
            <Text style={styles.eyebrow}>{`STEP ${step + 1} OF ${TOTAL} · ${SECTION[ORDER[step]]}`}</Text>
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            <Text style={styles.sub}>{subtitle}</Text>
            <View style={{ marginTop: 14 }}>{body}</View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton label={last ? (more ? 'Finish' : 'Build my trip') : 'Continue'} onPress={() => (last ? go(TOTAL) : go(step + 1))} />
      <Text style={styles.footer}>{more ? 'Saved as you go. Change any answer later in Profile.' : 'About a minute. Change any answer later in Profile.'}</Text>
      <Pressable onPress={exit} style={{ alignSelf: 'center', paddingVertical: 6 }}>
        <Text style={styles.footer}>Do this later</Text>
      </Pressable>

      <Modal visible={picking !== null} animationType="slide" onRequestClose={() => setPicking(null)}>
        <View style={styles.modal}>
          <Text style={styles.modalTitle}>
            {picking === 'dream' ? 'Where to?' : picking === 'home_city' ? 'Choose your city' : picking === 'nearest_airport' ? 'Choose your airport' : 'Choose a country'}
          </Text>
          <TextInput value={query} onChangeText={setQuery} placeholder="Search" placeholderTextColor="#8d8680" style={styles.search} autoCapitalize="none" />
          <FlatList
            data={items}
            keyExtractor={(item) => item.key}
            keyboardShouldPersistTaps="handled"
            ListFooterComponent={
              (picking === 'home_city' || picking === 'nearest_airport') && query.trim() ? (
                <Pressable
                  style={styles.country}
                  onPress={() => {
                    tap();
                    const typed = query.trim();
                    if (picking === 'home_city') patch({ home_city: typed });
                    else if (/^[A-Za-z]{3}$/.test(typed)) patch({ nearest_airport: typed.toUpperCase() });
                    else return;
                    setPicking(null);
                    setQuery('');
                  }}>
                  <Text style={styles.countryName}>
                    {picking === 'home_city' ? `Use “${query.trim()}”` : `Use airport code “${query.trim().toUpperCase()}” (3 letters)`}
                  </Text>
                </Pressable>
              ) : undefined
            }
            ListEmptyComponent={<Text style={styles.countryCode}>No match. Type it and use the option below.</Text>}
            renderItem={({ item }) => (
              <Pressable
                style={styles.country}
                onPress={() => {
                  tap();
                  choose(item.key);
                }}>
                <Text style={styles.countryName}>{item.label}</Text>
                {item.sub ? <Text style={styles.countryCode}>{item.sub}</Text> : null}
              </Pressable>
            )}
          />
          <Pressable
            onPress={() => {
              setPicking(null);
              setQuery('');
            }}
            style={{ padding: 14, alignItems: 'center' }}>
            <Text style={styles.countryName}>Close</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

function PrimaryButton({ label: text, onPress }: { label: string; onPress: () => void }) {
  useScheme();
  return (
    <PressableScale
      onPress={() => {
        tap();
        onPress();
      }}
      style={styles.primary}>
      <Text style={styles.primaryText}>{text}</Text>
    </PressableScale>
  );
}

function ProgressBar({ value }: { value: number }) {
  useScheme();
  const w = useSharedValue(value);
  useEffect(() => {
    w.value = withTiming(value, { duration: 320 });
  }, [value, w]);
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <Animated.View style={[styles.fill, fill]} />
    </View>
  );
}

function Choice({ text, hint, selected, onPress, delay }: { text: string; hint?: string; selected: boolean; onPress: () => void; delay: number }) {
  useScheme();
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View entering={reduced ? undefined : FadeInRight.delay(Math.min(delay, 8) * 40).duration(320)} style={style}>
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        onPress={() => {
          tap();
          if (!reduced) {
            scale.value = 0.98;
            scale.value = withSpring(1, { damping: 12, stiffness: 260 });
          }
          onPress();
        }}
        style={[styles.choice, selected && styles.choiceOn]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.choiceText, selected && styles.choiceTextOn]}>{text}</Text>
          {hint ? <Text style={[styles.choiceHint, selected && { color: c.ink }]}>{hint}</Text> : null}
        </View>
        {selected ? <Text style={styles.check}>✓</Text> : null}
      </Pressable>
    </Animated.View>
  );
}

function Choices<T extends string>({ options, value, onPick }: { options: Option<T>[]; value: T | null | undefined; onPick: (v: T) => void }) {
  useScheme();
  return (
    <View style={{ gap: 10 }} accessibilityRole="radiogroup">
      {options.map((o, i) => (
        <Choice key={o.value} text={o.label} hint={o.hint} selected={value === o.value} delay={i} onPress={() => onPick(o.value)} />
      ))}
    </View>
  );
}

function Chips({ items, selected, onToggle }: { items: string[]; selected: string[]; onToggle: (item: string) => void }) {
  useScheme();
  return (
    <View style={styles.chips}>
      {items.map((item) => {
        const on = selected.includes(item);
        return (
          <Pressable
            key={item}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() => {
              tap();
              onToggle(item);
            }}
            style={[styles.chip, on && styles.chipOn]}>
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{item}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Stepper({ label: text, value, min, max, step = 1, big, onChange }: { label: string; value: number; min: number; max: number; step?: number; big?: boolean; onChange: (v: number) => void }) {
  useScheme();
  const set = (v: number) => {
    tap();
    onChange(Math.max(min, Math.min(max, v)));
  };
  return (
    <View style={styles.stepper}>
      <Text style={styles.fieldLabel}>{text}</Text>
      <View style={styles.stepperRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Decrease" onPress={() => set(value - step)} style={styles.stepBtn}>
          <Text style={styles.stepBtnText}>−</Text>
        </Pressable>
        <Text style={[styles.stepValue, big && { fontSize: 44 }]}>{value}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Increase" onPress={() => set(value + step)} style={styles.stepBtn}>
          <Text style={styles.stepBtnText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function DropdownField({ label: text, value, placeholder, disabled, onPress }: { label: string; value: string | null | undefined; placeholder: string; disabled?: boolean; onPress: () => void }) {
  useScheme();
  return (
    <View style={{ gap: 6, opacity: disabled ? 0.5 : 1 }}>
      <Text style={styles.fieldLabel}>{text}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={() => {
          tap();
          onPress();
        }}
        style={[styles.picker, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <Text style={value ? styles.pickerValue : styles.pickerPlaceholder} numberOfLines={1}>{value || placeholder}</Text>
        <Text style={styles.pickerValue}>⌄</Text>
      </Pressable>
    </View>
  );
}

const styles = createStyles(() => ({
  root: { flex: 1, backgroundColor: c.teal, paddingHorizontal: 22 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.tealSoft, alignItems: 'center', justifyContent: 'center' },
  backText: { color: c.white, fontSize: 28, lineHeight: 30, fontWeight: '600' },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: c.tealSoft, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: c.coral },
  skipTop: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  skip: { alignSelf: 'center', minHeight: 44, justifyContent: 'center' },
  skipText: { color: c.white, fontSize: 16, fontWeight: '600' },
  eyebrow: { color: c.onTeal, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  title: { color: c.white, fontSize: 32, lineHeight: 38, fontWeight: '800' },
  sub: { color: c.onTeal, fontSize: 16, lineHeight: 23 },
  fieldLabel: { color: c.onTeal, fontSize: 13, fontWeight: '600', letterSpacing: 0.3 },
  choice: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 14, backgroundColor: c.tealSoft, borderWidth: 1.5, borderColor: 'transparent' },
  choiceOn: { backgroundColor: c.cream, borderColor: c.coral },
  choiceText: { color: c.white, fontSize: 17, fontWeight: '700' },
  choiceTextOn: { color: c.ink },
  choiceHint: { color: c.onTeal, fontSize: 14, marginTop: 2 },
  check: { color: c.teal, fontSize: 20, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, backgroundColor: c.tealSoft, borderWidth: 1.5, borderColor: 'transparent' },
  chipOn: { backgroundColor: c.coral },
  chipText: { color: c.white, fontSize: 15, fontWeight: '600' },
  chipTextOn: { color: c.ink },
  stepper: { gap: 8, alignItems: 'center' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 28 },
  stepBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: c.tealSoft, alignItems: 'center', justifyContent: 'center' },
  stepBtnText: { color: c.white, fontSize: 28, fontWeight: '600' },
  stepValue: { color: c.white, fontSize: 32, fontWeight: '800', minWidth: 90, textAlign: 'center' },
  picker: { minHeight: 52, borderRadius: 14, backgroundColor: c.cream, justifyContent: 'center', paddingHorizontal: 16 },
  pickerValue: { color: c.ink, fontSize: 17, fontWeight: '600' },
  pickerPlaceholder: { color: theme.faint, fontSize: 17 },
  input: { minHeight: 52, borderRadius: 14, backgroundColor: c.cream, paddingHorizontal: 16, fontSize: 17, color: c.ink },
  primary: { minHeight: 56, borderRadius: 28, backgroundColor: c.coral, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  primaryText: { color: c.ink, fontSize: 17, fontWeight: '800' },
  footer: { color: c.onTeal, fontSize: 13, textAlign: 'center', marginTop: 8 },
  error: { color: theme.coralSoft, fontSize: 14, textAlign: 'center', marginBottom: 4 },
  reaction: { color: c.white, fontSize: 16, fontWeight: '600', lineHeight: 22 },
  summary: { backgroundColor: c.cream, borderRadius: 22, padding: 18, gap: 12, marginTop: 8 },
  notice: { backgroundColor: c.tealSoft, borderRadius: 14, padding: 14 },
  noticeText: { color: c.white, fontSize: 14 },
  modal: { flex: 1, backgroundColor: theme.paper, padding: 20, paddingTop: 64, gap: 12 },
  modalTitle: { fontSize: 28, fontWeight: '700', color: theme.ink },
  search: { backgroundColor: theme.card, color: theme.ink, borderRadius: 14, padding: 12, fontSize: 16 },
  country: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#e3ebe6', flexDirection: 'row', justifyContent: 'space-between' },
  countryName: { color: theme.ink, fontSize: 16, fontWeight: '600' },
  countryCode: { color: theme.faint, fontSize: 16 },
}));
