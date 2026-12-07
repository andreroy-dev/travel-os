import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressableScale, useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';
import { money, putStash, type Listing } from '@/lib/discover';
import { prettyDay } from '@/lib/dates';
import { select, success, tap } from '@/lib/haptics';
import { getDreamPreview, type PreviewTile } from '@/lib/onboarding';

const TOTAL = 5;

/**
 * The guided tour after "Building your trip". Five cards the person opens themselves, each a working
 * mini version of the real feature. Anything that is not their own data is tagged "Example".
 */
export default function TourScreen() {
  useScheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const preview = getDreamPreview();
  const dream = preview?.destination ?? 'your dream';
  const [open, setOpen] = useState<number | null>(null);
  const [seen, setSeen] = useState<Set<number>>(new Set());

  function toggleCard(i: number) {
    select();
    const next = open === i ? null : i;
    setOpen(next);
    if (next !== null) setSeen((s) => new Set(s).add(i));
  }
  const mark = (i: number) => setSeen((s) => new Set(s).add(i));
  const remaining = TOTAL - seen.size;
  const nextUp = [0, 1, 2, 3, 4].find((i) => !seen.has(i));

  const cards: { icon: SFSymbol; title: string; hint: string; body: ReactNode }[] = [
    { icon: 'calendar', title: 'Best days to go', hint: 'The cheapest times we found', body: <BestDays preview={preview} /> },
    { icon: 'airplane', title: 'Flights from home', hint: 'Real fares, tap one to open it', body: <Flights preview={preview} onOpened={() => mark(1)} /> },
    { icon: 'sparkles', title: 'Plan it with AI', hint: 'A 3-day draft, built from your answers', body: <Plan preview={preview} /> },
    { icon: 'photo.on.rectangle', title: 'Memories', hint: 'One shared album for the whole trip', body: <Memories /> },
    { icon: 'envelope.badge', title: 'Bookings file themselves', hint: 'Confirmation emails become bookings', body: <Bookings /> },
  ];

  return (
    <View style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <Animated.View entering={reduced ? FadeIn : FadeInDown.duration(380)} style={{ gap: 8 }}>
        <View style={styles.dots}>
          {Array.from({ length: TOTAL }).map((_, i) => (
            <Dot key={i} on={seen.has(i)} />
          ))}
        </View>
        <Text style={styles.title} accessibilityRole="header">{`Your ${dream} trip is ready`}</Text>
        <Text style={styles.sub}>Tap each card to see how Vyago works. {remaining > 0 ? `${remaining} to go.` : 'You have seen it all.'}</Text>
      </Animated.View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 16 }}>
        {cards.map((card, i) => (
          <Animated.View key={card.title} entering={reduced ? FadeIn : FadeInDown.delay(120 + i * 90).springify().damping(16)}>
            <TourCard
              n={i + 1}
              icon={card.icon}
              title={card.title}
              hint={card.hint}
              open={open === i}
              seen={seen.has(i)}
              pulse={nextUp === i && open !== i}
              onPress={() => toggleCard(i)}>
              {card.body}
            </TourCard>
          </Animated.View>
        ))}
      </ScrollView>

      <PressableScale
        onPress={() => {
          success();
          router.replace('/(tabs)' as never);
        }}
        style={[styles.primary, remaining > 0 && { opacity: 0.92 }]}>
        <Text style={styles.primaryText}>{remaining > 0 ? `Start exploring (${remaining} unseen)` : 'Start exploring'}</Text>
      </PressableScale>
    </View>
  );
}

function Dot({ on }: { on: boolean }) {
  const s = useSharedValue(1);
  useEffect(() => {
    if (on) s.value = withSequence(withSpring(1.5), withSpring(1));
  }, [on, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return <Animated.View style={[styles.dot, on && { backgroundColor: theme.clay }, style]} />;
}

function TourCard({ n, icon, title, hint, open, seen, pulse, onPress, children }: { n: number; icon: SFSymbol; title: string; hint: string; open: boolean; seen: boolean; pulse: boolean; onPress: () => void; children: ReactNode }) {
  const reduced = useReducedMotion();
  const glow = useSharedValue(0);
  useEffect(() => {
    if (pulse && !reduced) glow.value = withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0, { duration: 900 })), -1);
    else glow.value = withTiming(0);
  }, [pulse, reduced, glow]);
  const ring = useAnimatedStyle(() => ({ borderColor: `rgba(255,158,128,${0.15 + glow.value * 0.85})` }));
  return (
    <Animated.View style={[styles.card, ring]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onPress} style={styles.cardHead}>
        <View style={[styles.num, seen && { backgroundColor: theme.moss }]}>
          {seen ? <SymbolView name="checkmark" tintColor="#fff" size={14} /> : <Text style={styles.numText}>{n}</Text>}
        </View>
        <SymbolView name={icon} tintColor={theme.moss} size={22} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.cardHint}>{hint}</Text>
        </View>
        <SymbolView name={open ? 'chevron.up' : 'chevron.down'} tintColor={theme.muted} size={14} />
      </Pressable>
      {open ? (
        <Animated.View entering={reduced ? FadeIn : FadeInDown.duration(300)} style={styles.cardBody}>
          {children}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function Tag({ text = 'Example' }: { text?: string }) {
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}>{text}</Text>
    </View>
  );
}

// 1. Best days ---------------------------------------------------------------------------------------------

function BestDays({ preview }: { preview: ReturnType<typeof getDreamPreview> }) {
  const live = (preview?.best_days.length ?? 0) > 0;
  const rows = live
    ? preview!.best_days.map((d) => ({ key: d.month, label: d.label, price: Number(d.price), currency: d.currency, depart: d.depart }))
    : [
        { key: 'a', label: 'Cheapest month', price: 420, currency: preview?.currency ?? 'USD', depart: null },
        { key: 'b', label: 'Next best', price: 480, currency: preview?.currency ?? 'USD', depart: null },
        { key: 'c', label: 'Busiest month', price: 640, currency: preview?.currency ?? 'USD', depart: null },
      ];
  const max = Math.max(...rows.map((r) => r.price));
  const [pick, setPick] = useState(0);
  return (
    <View style={{ gap: 10 }}>
      {!live ? <Tag text="Example: fares for your route were not available just now" /> : <Text style={styles.note}>Lowest recent fares by month. Tap one.</Text>}
      {rows.map((r, i) => (
        <Pressable key={r.key} onPress={() => { tap(); setPick(i); }} style={[styles.dayRow, pick === i && styles.dayRowOn]}>
          <View style={{ flex: 1, gap: 6 }}>
            <View style={styles.between}>
              <Text style={styles.strong}>{r.label}</Text>
              <Text style={styles.strong}>{money(r.price, r.currency)}</Text>
            </View>
            <Bar value={r.price / max} delay={i * 150} cheapest={i === 0} />
            {pick === i && r.depart ? <Text style={styles.note}>{`Cheapest around ${prettyDay(r.depart)}`}</Text> : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function Bar({ value, delay, cheapest }: { value: number; delay: number; cheapest?: boolean }) {
  const reduced = useReducedMotion();
  const w = useSharedValue(reduced ? value : 0);
  useEffect(() => {
    if (!reduced) w.value = withDelay(delay, withTiming(value, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [value, delay, reduced, w]);
  const style = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={styles.bar}>
      <Animated.View style={[styles.barFill, cheapest && { backgroundColor: theme.clay }, style]} />
    </View>
  );
}

// 2. Flights -----------------------------------------------------------------------------------------------

function Flights({ preview, onOpened }: { preview: ReturnType<typeof getDreamPreview>; onOpened: () => void }) {
  const router = useRouter();
  const flights = preview?.flights ?? [];
  if (!flights.length) {
    return (
      <View style={{ gap: 8 }}>
        <Tag text="Example" />
        <Text style={styles.note}>Live fares were not available just now. In the app you will see real prices from several providers, with the booking link, and can save any flight or send it to friends to vote on.</Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.note}>{`From ${preview?.origin ?? 'home'}. Tap a flight to open its full page.`}</Text>
      {flights.slice(0, 3).map((f: Listing, i: number) => (
        <PressableScale
          key={f.external_id + i}
          onPress={() => {
            tap();
            onOpened();
            const id = putStash({ listing: f, query: { guests: 1 } });
            router.push(`/discover/flight?id=${id}` as never);
          }}
          style={styles.flight}>
          <View style={{ flex: 1 }}>
            <Text style={styles.strong} numberOfLines={1}>{f.name}</Text>
            <Text style={styles.note}>{[f.start_at ? prettyDay(f.start_at.slice(0, 10)) : null, f.stops === 0 ? 'Direct' : f.stops ? `${f.stops} stop${f.stops > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ')}</Text>
          </View>
          <Text style={styles.price}>{f.price_amount ? money(Number(f.price_amount), f.price_currency) : ''}</Text>
          <SymbolView name="chevron.right" tintColor={theme.muted} size={13} />
        </PressableScale>
      ))}
    </View>
  );
}

// 3. Plan with AI ------------------------------------------------------------------------------------------

const TAB_LABEL: Record<string, string> = { stay: 'Stay', activity: 'Do', food: 'Eat' };
const TAB_ICON: Record<string, SFSymbol> = { stay: 'bed.double', activity: 'figure.walk', food: 'fork.knife' };

function Plan({ preview }: { preview: ReturnType<typeof getDreamPreview> }) {
  const tiles = preview?.itinerary.tiles ?? [];
  const live = tiles.length > 0;
  const example: PreviewTile[] = [
    { tab: 'stay', day: '', title: 'A well-reviewed stay near the centre', city: '', listing: {} },
    { tab: 'activity', day: '', title: 'A top-rated experience matched to your interests', city: '', listing: {} },
    { tab: 'food', day: '', title: 'A local favourite for dinner', city: '', listing: {} },
  ];
  const days = live ? Array.from(new Set(tiles.map((t) => t.day))).slice(0, 3) : ['Day 1'];
  const [day, setDay] = useState(0);
  const shown = live ? tiles.filter((t) => t.day === days[day] || t.tab === 'stay' && day === 0) : example;
  return (
    <View style={{ gap: 10 }}>
      {live ? <Text style={styles.note}>Drafted from your interests and budget. Tap a day.</Text> : <Tag text="Example: the draft needs live listings" />}
      {live ? (
        <View style={styles.seg}>
          {days.map((d, i) => (
            <Pressable key={d} onPress={() => { select(); setDay(i); }} style={[styles.segItem, day === i && styles.segOn]}>
              <Text style={[styles.segText, day === i && { color: '#14211c' }]}>{`Day ${i + 1}`}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {shown.map((t, i) => (
        <Animated.View key={`${day}-${t.title}-${i}`} entering={FadeInDown.delay(i * 90)} style={styles.tile}>
          <View style={styles.tileIcon}>
            <SymbolView name={TAB_ICON[t.tab] ?? 'mappin'} tintColor={theme.moss} size={18} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{TAB_LABEL[t.tab] ?? 'Idea'}</Text>
            <Text style={styles.strong} numberOfLines={2}>{t.title}</Text>
          </View>
        </Animated.View>
      ))}
      <Text style={styles.note}>With friends, each tile becomes a vote on a real trip. The winner lands on your itinerary.</Text>
    </View>
  );
}

// 4. Memories ----------------------------------------------------------------------------------------------

// Stock photos, CC0 from Wikimedia Commons (credits in assets/images/memories/CREDITS.md).
const STOCK = {
  beach: require('../assets/images/memories/beach.jpg'),
  oldtown: require('../assets/images/memories/oldtown.jpg'),
  street: require('../assets/images/memories/street.jpg'),
  market: require('../assets/images/memories/market.jpg'),
  food: require('../assets/images/memories/food.jpg'),
  lake: require('../assets/images/memories/lake.jpg'),
};
type Stock = keyof typeof STOCK;

function Memories() {
  const [by, setBy] = useState<'place' | 'day'>('place');
  const [saved, setSaved] = useState(false);
  const groups: [string, Stock[]][] =
    by === 'place'
      ? [['Old town', ['oldtown', 'street', 'market']], ['Coast and hills', ['beach', 'lake', 'food']]]
      : [['Day 1', ['street', 'market']], ['Day 2', ['food', 'beach', 'lake', 'oldtown']]];
  return (
    <View style={{ gap: 10 }}>
      <Tag />
      <View style={styles.seg}>
        {(['place', 'day'] as const).map((k) => (
          <Pressable key={k} onPress={() => { select(); setBy(k); }} style={[styles.segItem, by === k && styles.segOn]}>
            <Text style={[styles.segText, by === k && { color: '#14211c' }]}>{k === 'place' ? 'By place' : 'By day'}</Text>
          </Pressable>
        ))}
      </View>
      {groups.map(([name, photos], g) => (
        <Animated.View key={`${by}-${name}`} entering={FadeInDown.delay(g * 120)} style={{ gap: 6 }}>
          <Text style={styles.kicker}>{String(name).toUpperCase()}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {photos.map((k, i) => (
              <Animated.View key={k} entering={FadeIn.delay(g * 120 + i * 80)} style={styles.photo}>
                <Image source={STOCK[k]} style={{ flex: 1 }} contentFit="cover" transition={200} accessibilityLabel="Example photo" />
              </Animated.View>
            ))}
          </View>
        </Animated.View>
      ))}
      <View style={styles.note2}>
        <Text style={styles.noteTitle}>Journal</Text>
        <Text style={styles.note}>“We got lost and found the best bakery of the trip.”</Text>
      </View>
      <PressableScale onPress={() => { success(); setSaved(true); }} style={[styles.action, saved && { backgroundColor: theme.moss }]}>
        <Text style={[styles.actionText, saved && { color: '#fff' }]}>{saved ? 'Saved to your phone ✓' : 'Save to my phone'}</Text>
      </PressableScale>
      <Text style={styles.note}>Everyone on the trip adds photos to one album. You keep your own copy. These are sample photos.</Text>
    </View>
  );
}

// 5. Bookings ----------------------------------------------------------------------------------------------

function Bookings() {
  const reduced = useReducedMotion();
  const [stage, setStage] = useState<'email' | 'card' | 'booked'>('email');
  return (
    <View style={{ gap: 10 }}>
      <Tag />
      {stage === 'email' ? (
        <Animated.View entering={FadeIn} style={styles.email}>
          <Text style={styles.kicker}>FROM: BOOKINGS@EXAMPLE-HOTEL.COM</Text>
          <Text style={styles.strong}>Your reservation is confirmed</Text>
          <Text style={styles.note}>Confirmation 4KX92. 3 nights, check-in Fri 12 Jun.</Text>
          <PressableScale onPress={() => { success(); setStage('card'); }} style={styles.action}>
            <Text style={styles.actionText}>Let Vyago read it</Text>
          </PressableScale>
        </Animated.View>
      ) : (
        <Animated.View entering={reduced ? FadeIn : ZoomIn.springify().damping(14)} style={styles.bookingCard}>
          <View style={styles.between}>
            <Text style={styles.strong}>Example Hotel</Text>
            <Text style={[styles.kicker, { color: stage === 'booked' ? theme.moss : theme.clayDeep }]}>{stage === 'booked' ? 'BOOKED' : 'TO CONFIRM'}</Text>
          </View>
          <Text style={styles.note}>3 nights · from Fri 12 Jun · ref 4KX92</Text>
          {stage === 'card' ? (
            <View style={{ gap: 8, marginTop: 6 }}>
              <Text style={styles.strong}>Did you book this?</Text>
              <PressableScale onPress={() => { success(); setStage('booked'); }} style={styles.action}>
                <Text style={styles.actionText}>Yes, this is it</Text>
              </PressableScale>
            </View>
          ) : (
            <Animated.Text entering={FadeInDown} style={[styles.note, { marginTop: 6 }]}>
              Added to your trip and to expenses. No typing.
            </Animated.Text>
          )}
        </Animated.View>
      )}
      <Text style={styles.note}>You choose when to connect Gmail, from the getting-started checklist. We never ask for it here.</Text>
    </View>
  );
}

const styles = createStyles(() => ({
  root: { flex: 1, backgroundColor: theme.hero, paddingHorizontal: 18 },
  dots: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.3)' },
  title: { color: theme.onHero, fontSize: 30, lineHeight: 36, fontWeight: '800' },
  sub: { color: 'rgba(255,255,255,0.8)', fontSize: 16 },
  card: { backgroundColor: theme.cream, borderRadius: 22, borderWidth: 2, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, minHeight: 76 },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(23,107,97,0.14)', alignItems: 'center', justifyContent: 'center' },
  numText: { color: '#14211c', fontWeight: '800', fontSize: 13 },
  cardTitle: { color: '#14211c', fontSize: 17, fontWeight: '800' },
  cardHint: { color: theme.muted, fontSize: 13, marginTop: 1 },
  cardBody: { paddingHorizontal: 16, paddingBottom: 16 },
  tag: { alignSelf: 'flex-start', backgroundColor: 'rgba(165,72,43,0.14)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  tagText: { color: '#A5482B', fontSize: 12, fontWeight: '800' },
  note: { color: theme.muted, fontSize: 14, lineHeight: 20 },
  noteTitle: { color: '#14211c', fontSize: 14, fontWeight: '700' },
  note2: { backgroundColor: 'rgba(23,107,97,0.08)', borderRadius: 12, padding: 12, gap: 4 },
  strong: { color: '#14211c', fontSize: 16, fontWeight: '700' },
  kicker: { color: theme.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  price: { color: theme.moss, fontSize: 16, fontWeight: '800' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dayRow: { borderRadius: 14, padding: 12, backgroundColor: 'rgba(23,107,97,0.06)', borderWidth: 1.5, borderColor: 'transparent', flexDirection: 'row' },
  dayRowOn: { borderColor: theme.moss },
  bar: { height: 8, borderRadius: 4, backgroundColor: 'rgba(23,107,97,0.14)', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: theme.moss },
  flight: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: 'rgba(23,107,97,0.06)' },
  seg: { flexDirection: 'row', backgroundColor: 'rgba(23,107,97,0.1)', borderRadius: 12, padding: 3 },
  segItem: { flex: 1, minHeight: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: theme.clay },
  segText: { color: theme.muted, fontWeight: '700', fontSize: 14 },
  tile: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, backgroundColor: 'rgba(23,107,97,0.06)' },
  tileIcon: { width: 38, height: 38, borderRadius: 11, backgroundColor: 'rgba(23,107,97,0.14)', alignItems: 'center', justifyContent: 'center' },
  photo: { flex: 1, height: 64, borderRadius: 10, overflow: 'hidden' },
  action: { minHeight: 46, borderRadius: 23, backgroundColor: theme.clay, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  actionText: { color: '#14211c', fontWeight: '800', fontSize: 15 },
  email: { gap: 6, padding: 14, borderRadius: 14, backgroundColor: 'rgba(23,107,97,0.06)' },
  bookingCard: { gap: 4, padding: 14, borderRadius: 14, backgroundColor: 'rgba(23,107,97,0.1)', borderWidth: 1.5, borderColor: theme.moss },
  primary: { minHeight: 56, borderRadius: 28, backgroundColor: theme.clay, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#14211c', fontSize: 17, fontWeight: '800' },
}));
