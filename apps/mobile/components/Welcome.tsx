import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInRight,
  FadeOut,
  FadeOutLeft,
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
import { select, success } from '@/lib/haptics';

const PAGES = [
  { eyebrow: 'WELCOME TO VYAGO', title: 'Trips that plan themselves', body: 'Flights, stays and things to do, found for you and kept in one place.' },
  { eyebrow: 'TRAVEL TOGETHER', title: 'Friends vote, trips happen', body: 'Drop an idea, let everyone vote, and the winner lands on your itinerary.' },
  { eyebrow: 'LET US START', title: 'Let us start with a dream', body: 'Tell us where you would love to go. We will build the trip while you watch.' },
] as const;

/** Three screens before sign-in, first launch only. Each one is a small looping demo, not a feature list. */
export function Welcome({ onDone }: { onDone: () => void }) {
  useScheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [page, setPage] = useState(0);
  const last = page === PAGES.length - 1;
  const copy = PAGES[page];

  return (
    <View style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.top}>
        <View style={styles.dots}>
          {PAGES.map((_, i) => (
            <Dot key={i} on={i === page} />
          ))}
        </View>
        <Pressable accessibilityRole="button" onPress={onDone} hitSlop={12} style={styles.skip}>
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      </View>

      <View style={styles.stage}>
        <Animated.View
          key={page}
          entering={reduced ? FadeIn.duration(120) : FadeInRight.duration(380)}
          exiting={reduced ? FadeOut.duration(80) : FadeOutLeft.duration(180)}
          style={styles.demo}>
          {page === 0 ? <PreviewDemo /> : page === 1 ? <VoteDemo /> : <DreamDemo />}
        </Animated.View>
      </View>

      <Animated.View key={`t${page}`} entering={reduced ? FadeIn : FadeInDown.delay(120).duration(360)} style={{ gap: 10 }}>
        <Text style={styles.eyebrow}>{copy.eyebrow}</Text>
        <Text style={styles.title} accessibilityRole="header">{copy.title}</Text>
        <Text style={styles.body}>{copy.body}</Text>
      </Animated.View>

      <PressableScale
        onPress={() => {
          if (last) {
            success();
            onDone();
          } else {
            select();
            setPage(page + 1);
          }
        }}
        style={styles.primary}>
        <Text style={styles.primaryText}>{last ? 'Start with my dream' : 'Next'}</Text>
      </PressableScale>
    </View>
  );
}

function Dot({ on }: { on: boolean }) {
  const w = useSharedValue(on ? 26 : 8);
  useEffect(() => {
    w.value = withSpring(on ? 26 : 8, { damping: 14, stiffness: 200 });
  }, [on, w]);
  const style = useAnimatedStyle(() => ({ width: w.value }));
  return <Animated.View style={[styles.dot, on && styles.dotOn, style]} />;
}

/** A looping value from 0 to 1 and back, for the ambient demos. Stays still with Reduce Motion. */
function useLoop(ms: number, delay = 0) {
  const reduced = useReducedMotion();
  const v = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) {
      v.value = 1;
      return;
    }
    v.value = withDelay(delay, withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [reduced, ms, delay, v]);
  return v;
}

function PreviewDemo() {
  const a = useLoop(1800);
  const b = useLoop(2400, 300);
  const plane = useAnimatedStyle(() => ({ transform: [{ translateX: -70 + a.value * 140 }, { translateY: -8 * Math.sin(a.value * Math.PI) }, { rotate: '-8deg' }] }));
  const card = useAnimatedStyle(() => ({ transform: [{ translateY: -5 + b.value * 10 }] }));
  const price = useAnimatedStyle(() => ({ opacity: 0.55 + a.value * 0.45 }));
  return (
    <View style={styles.demoBox}>
      <Animated.View style={[styles.card, card]}>
        <Text style={styles.cardKicker}>FLIGHT FROM HOME</Text>
        <View style={styles.routeRow}>
          <Text style={styles.code}>HOME</Text>
          <View style={styles.line}>
            <Animated.View style={plane}>
              <SymbolView name="airplane" tintColor={theme.moss} size={22} />
            </Animated.View>
          </View>
          <Text style={styles.code}>DREAM</Text>
        </View>
        <Animated.Text style={[styles.price, price]}>Cheapest days found</Animated.Text>
      </Animated.View>
      <View style={[styles.card, { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
        <View style={styles.tileIcon}>
          <SymbolView name="fork.knife" tintColor={theme.moss} size={18} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Day 1 · Dinner pick</Text>
          <Text style={styles.cardSub}>Drafted from what you like</Text>
        </View>
      </View>
    </View>
  );
}

function VoteDemo() {
  const reduced = useReducedMotion();
  const fills = [0.9, 0.55, 0.25];
  return (
    <View style={styles.demoBox}>
      <View style={styles.card}>
        <Text style={styles.cardKicker}>SATURDAY DINNER</Text>
        {['Rooftop grill', 'Street food crawl', 'Sushi bar'].map((name, i) => (
          <View key={name} style={{ gap: 6, marginTop: 12 }}>
            <View style={styles.routeRow}>
              <Text style={styles.cardTitle}>{name}</Text>
              {i === 0 ? <Check /> : null}
            </View>
            <View style={styles.bar}>
              <Fill to={fills[i]} delay={400 + i * 250} reduced={reduced} win={i === 0} />
            </View>
          </View>
        ))}
      </View>
      <View style={styles.avatars}>
        {['A', 'M', 'S'].map((x, i) => (
          <Animated.View key={x} entering={reduced ? undefined : FadeInDown.delay(300 + i * 200).springify()} style={[styles.avatar, { marginLeft: i ? -10 : 0 }]}>
            <Text style={styles.avatarText}>{x}</Text>
          </Animated.View>
        ))}
        <Text style={styles.voted}>voted</Text>
      </View>
    </View>
  );
}

function Check() {
  const loop = useLoop(900);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 0.9 + loop.value * 0.2 }] }));
  return (
    <Animated.View style={style}>
      <SymbolView name="checkmark.circle.fill" tintColor={theme.moss} size={22} />
    </Animated.View>
  );
}

function Fill({ to, delay, reduced, win }: { to: number; delay: number; reduced: boolean; win: boolean }) {
  const w = useSharedValue(reduced ? to : 0);
  useEffect(() => {
    if (!reduced) w.value = withDelay(delay, withTiming(to, { duration: 900, easing: Easing.out(Easing.cubic) }));
  }, [to, delay, reduced, w]);
  const style = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return <Animated.View style={[styles.barFill, win && { backgroundColor: theme.clay }, style]} />;
}

const PLACES = ['Lisbon', 'Kyoto', 'Bali', 'Cape Town', 'Patagonia', 'Santorini', 'Marrakech', 'Iceland'];

function DreamDemo() {
  return (
    <View style={[styles.demoBox, styles.cloud]}>
      {PLACES.map((p, i) => (
        <Floater key={p} label={p} index={i} />
      ))}
    </View>
  );
}

function Floater({ label, index }: { label: string; index: number }) {
  const reduced = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    v.value = withDelay(index * 160, withRepeat(withSequence(withTiming(1, { duration: 1800 + index * 130 }), withTiming(0, { duration: 1800 + index * 130 })), -1));
  }, [index, reduced, v]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -7 + v.value * 14 }] }));
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.delay(index * 110).duration(400)} style={style}>
      <View style={[styles.floater, index % 3 === 0 && { backgroundColor: theme.clay }]}>
        <Text style={[styles.floaterText, index % 3 === 0 && { color: '#14211c' }]}>{label}</Text>
      </View>
    </Animated.View>
  );
}

const styles = createStyles(() => ({
  root: { flex: 1, backgroundColor: theme.hero, paddingHorizontal: 22, gap: 18 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)' },
  dotOn: { backgroundColor: theme.clay },
  skip: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  skipText: { color: theme.onHero, fontSize: 16, fontWeight: '600' },
  stage: { flex: 1, justifyContent: 'center' },
  demo: { alignItems: 'center' },
  demoBox: { width: '100%', maxWidth: 340 },
  cloud: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  card: { backgroundColor: theme.cream, borderRadius: 22, padding: 18 },
  cardKicker: { color: theme.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  cardTitle: { color: '#14211c', fontSize: 16, fontWeight: '700' },
  cardSub: { color: theme.muted, fontSize: 13, marginTop: 2 },
  routeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  code: { color: '#14211c', fontSize: 22, fontWeight: '800' },
  line: { flex: 1, height: 2, backgroundColor: 'rgba(23,107,97,0.25)', marginHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  price: { color: theme.moss, fontSize: 15, fontWeight: '700', marginTop: 12 },
  tileIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(23,107,97,0.12)', alignItems: 'center', justifyContent: 'center' },
  bar: { height: 8, borderRadius: 4, backgroundColor: 'rgba(23,107,97,0.14)', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: theme.moss },
  avatars: { flexDirection: 'row', alignItems: 'center', marginTop: 16, justifyContent: 'center' },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: theme.clay, borderWidth: 2, borderColor: theme.hero, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#14211c', fontWeight: '800' },
  voted: { color: theme.onHero, marginLeft: 10, fontSize: 14, fontWeight: '600' },
  floater: { backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 11 },
  floaterText: { color: theme.onHero, fontSize: 16, fontWeight: '700' },
  eyebrow: { color: 'rgba(255,255,255,0.78)', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  title: { color: theme.onHero, fontSize: 34, lineHeight: 40, fontWeight: '800' },
  body: { color: 'rgba(255,255,255,0.78)', fontSize: 17, lineHeight: 24 },
  primary: { minHeight: 56, borderRadius: 28, backgroundColor: theme.clay, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#14211c', fontSize: 17, fontWeight: '800' },
}));
