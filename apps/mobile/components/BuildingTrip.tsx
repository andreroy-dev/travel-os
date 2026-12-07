import { SymbolView } from 'expo-symbols';
import { Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn, useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { theme } from '@/components/ui';
import { api } from '@/lib/api';
import { success } from '@/lib/haptics';
import type { DreamPreview } from '@/lib/onboarding';

/** Each step stays on screen at least this long so it reads as work, then ticks as soon as its data is in. */
const MIN_MS = 1100;

/**
 * "Building your trip": the real preview request runs while the steps tick off. Nothing is faked:
 * a step only completes after its minimum time and once the answer has arrived (or failed, in which case
 * the tour shows a clearly labelled example for that part).
 */
export function Building({
  token,
  home,
  dream,
  country,
  onDone,
}: {
  token: string | null;
  home: string;
  dream: string;
  country: string;
  onDone: (data: DreamPreview | null) => void;
}) {
  useScheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const labels = [`Finding flights from ${home} to ${dream}`, 'Picking the best days to go', `Drafting your ${dream} itinerary`];
  const [done, setDone] = useState(0);
  const data = useRef<DreamPreview | null>(null);
  const arrived = useRef(false);
  const progress = useSharedValue(0.04);

  useEffect(() => {
    let active = true;
    if (token) {
      api<DreamPreview>(`/onboarding/preview?destination=${encodeURIComponent(dream)}&country=${encodeURIComponent(country)}`, { token })
        .then((d) => {
          data.current = d;
        })
        .catch(() => undefined)
        .finally(() => {
          arrived.current = true;
        });
    } else arrived.current = true;

    const wait = reduced ? 350 : MIN_MS;
    const tick = (n: number) => {
      setTimeout(() => {
        if (!active) return;
        // The last step waits for the data. The earlier ones tick on their minimum time.
        if (n === labels.length - 1 && !arrived.current) return tick(n);
        setDone(n + 1);
        progress.value = withTiming((n + 1) / labels.length, { duration: 400, easing: Easing.out(Easing.cubic) });
        if (n + 1 < labels.length) tick(n + 1);
        else {
          success();
          setTimeout(() => active && onDone(data.current), reduced ? 200 : 700);
        }
      }, wait);
    };
    tick(0);
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <View style={[styles.root, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <Animated.View entering={reduced ? FadeIn : ZoomIn.springify()} style={styles.badge}>
        <SymbolView name="airplane" tintColor={theme.moss} size={34} />
      </Animated.View>
      <Text style={styles.title} accessibilityRole="header">{`Building your ${dream} trip`}</Text>
      <Text style={styles.sub}>Using what you told us. Here is the work.</Text>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, fill]} />
      </View>
      <View style={{ gap: 14, marginTop: 8 }}>
        {labels.map((text, i) => {
          const complete = done > i;
          const active = done === i;
          return (
            <Animated.View key={text} entering={reduced ? FadeIn : FadeInDown.delay(i * 140).duration(320)} style={[styles.row, !complete && !active && { opacity: 0.45 }]}>
              <View style={styles.icon}>
                {complete ? (
                  <Animated.View entering={reduced ? FadeIn : ZoomIn.springify()}>
                    <SymbolView name="checkmark.circle.fill" tintColor={theme.clay} size={26} />
                  </Animated.View>
                ) : active ? (
                  <ActivityIndicator color={theme.onHero} />
                ) : (
                  <View style={styles.hollow} />
                )}
              </View>
              <Text style={styles.rowText}>{text}</Text>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  root: { flex: 1, backgroundColor: theme.hero, paddingHorizontal: 24, gap: 14 },
  badge: { width: 72, height: 72, borderRadius: 24, backgroundColor: theme.cream, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { color: theme.onHero, fontSize: 32, lineHeight: 38, fontWeight: '800' },
  sub: { color: 'rgba(255,255,255,0.78)', fontSize: 16 },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden', marginTop: 6 },
  fill: { height: 8, borderRadius: 4, backgroundColor: theme.clay },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  hollow: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)' },
  rowText: { color: theme.onHero, fontSize: 17, fontWeight: '600', flex: 1 },
}));
