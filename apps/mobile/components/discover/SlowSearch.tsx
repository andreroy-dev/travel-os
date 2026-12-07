import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { SkeletonBlock, useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';

const STEPS: Record<string, string[]> = {
  stay: ['Asking hotels for live rates', 'Checking rooms for your dates', 'Comparing prices'],
  flight: ['Looking up fares', 'Checking return flights', 'Sorting the cheapest first'],
  rooms: ['Loading rooms', 'Checking prices for your dates', 'Reading guest reviews'],
  default: ['Asking providers', 'Gathering results', 'Almost there'],
};
const ICONS: Record<string, SFSymbol> = { rooms: 'bed.double.fill', stay: 'bed.double.fill', flight: 'airplane', ground: 'tram.fill', default: 'sparkle.magnifyingglass' };

/** True once `active` has lasted longer than `ms`; quick loads never flip it. */
export function useSlow(active: boolean, ms = 1000) {
  // Counts each load; the timer marks only the load it was started for, so a finished load is never slow.
  const [run, setRun] = useState(0);
  const [slowRun, setSlowRun] = useState(-1);
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (active) setRun((n) => n + 1);
  }
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlowRun(run), ms);
    return () => clearTimeout(timer);
  }, [active, ms, run]);
  return active && slowRun === run;
}

/** Shown once a Discover search has taken more than a second; quicker answers keep the dimmed results. */
export function SlowSearch({ kind, place, compact }: { kind: string; place?: string | null; compact?: boolean }) {
  useScheme();
  const reduced = useReducedMotion();
  const steps = STEPS[kind] ?? STEPS.default;
  const [step, setStep] = useState(0);
  const bob = useSharedValue(0);
  const ring = useSharedValue(0);

  useEffect(() => {
    const timer = setInterval(() => setStep((s) => (s + 1) % steps.length), 1800);
    return () => clearInterval(timer);
  }, [steps.length]);
  useEffect(() => {
    if (reduced) return;
    bob.value = withRepeat(withSequence(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 700, easing: Easing.inOut(Easing.quad) })), -1, false);
    ring.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false);
  }, [reduced, bob, ring]);

  const iconStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -6 * bob.value }, { rotate: kind === 'flight' ? `${-8 * bob.value}deg` : '0deg' }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - ring.value), transform: [{ scale: 1 + ring.value * 0.9 }] }));

  return (
    <View style={styles.wrap} accessibilityRole="progressbar" accessibilityLabel={`${steps[step]}${place ? ` in ${place}` : ''}`}>
      <View style={styles.hero}>
        <Animated.View style={[styles.ring, ringStyle]} />
        <Animated.View style={[styles.badge, iconStyle]}>
          <SymbolView name={ICONS[kind] ?? ICONS.default} size={28} tintColor={theme.moss} />
        </Animated.View>
        <Text style={styles.title}>{steps[step]}…</Text>
        {place ? <Text style={styles.body}>{place}</Text> : null}
      </View>
      {compact ? null : <SkeletonBlock height={180} />}
      <SkeletonBlock height={96} />
    </View>
  );
}

const styles = createStyles(() => ({
  wrap: { gap: 14 },
  hero: { alignItems: 'center', paddingVertical: 22, gap: 8 },
  ring: { position: 'absolute', top: 22, width: 64, height: 64, borderRadius: 32, backgroundColor: theme.mossSoft },
  badge: { width: 64, height: 64, borderRadius: 32, backgroundColor: theme.mossSoft, alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.ink, fontSize: 17, fontWeight: '800', marginTop: 6 },
  body: { color: theme.muted, fontSize: 14 },
}));
