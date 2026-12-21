import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { type SFSymbol } from 'expo-symbols';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, withDelay, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { curve, duration, useReducedMotion } from '@/components/motion';
import { FlightMap, MAP_OVERLAP } from '@/components/onboarding/FlightMap';
import { createStyles, useScheme } from '@/components/theme';
import { space, theme } from '@/components/tokens';
import { locate, type MapPoint } from '@/lib/geo';

/** Light-on-dark lockup, for the night map. */
const LOCKUP = require('@/assets/images/brand/lockup-dark.png');

/** Soft lights on the map: the same kind of places onboarding asks about next. */
const LIGHTS: MapPoint[] = (
  [
    ['Lisbon', 'PT'],
    ['Kyoto', 'JP'],
    ['Cape Town', 'ZA'],
    ['Reykjavik', 'IS'],
    ['Mexico City', 'MX'],
    ['Denpasar', 'ID'],
    ['Marrakesh', 'MA'],
    ['New York', 'US'],
    ['Sydney', 'AU'],
    ['Rio de Janeiro', 'BR'],
  ] as const
)
  .map(([name, country]) => locate(name, country))
  .filter((p): p is MapPoint => !!p);
const NO_PILLS: { icon: SFSymbol; text: string }[] = [];

export type Direction = 'forward' | 'back';

/**
 * The frame every sign-in step sits in, built from the same parts as onboarding: the night map on top
 * (with its progress bar) and the rounded paper panel under it. Steps slide in from the side they come
 * from, so moving from email to code to your name reads as one journey rather than separate screens.
 */
export function AuthShell({
  step,
  direction,
  share,
  progress,
  brand,
  footer,
  children,
}: {
  /** Changing this slides the old step out and the new one in. */
  step: string;
  direction: Direction;
  /** How much of the screen height the map takes. */
  share: number;
  progress: number | null;
  /** Show the Vyago lockup over the map (the first screen). */
  brand?: boolean;
  /** Pinned under the panel, above the keyboard: the step's main action. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  useScheme();
  const insets = useSafeAreaInsets();
  const { height: screen, width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const mapHeight = Math.round(screen * share);
  const shift = Math.round(Math.min(width, 520) * 0.32) * (direction === 'forward' ? 1 : -1);
  const entering = reduced ? FadeIn.duration(duration.reduced) : slideIn(shift);
  const exiting = reduced ? FadeOut.duration(duration.instant) : slideOut(-shift);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <FlightMap
        height={mapHeight}
        topInset={insets.top}
        progress={progress}
        places={LIGHTS}
        home={null}
        destination={null}
        flight={0}
        pills={NO_PILLS}
        compact={typing}
      />
      {brand && !typing ? (
        <View pointerEvents="none" style={[styles.brand, { top: insets.top, height: mapHeight - insets.top - MAP_OVERLAP }]}>
          <Animated.View entering={reduced ? FadeIn : ZoomIn.duration(duration.moment).easing(curve.decelerate).delay(120)} exiting={FadeOut.duration(duration.quick)}>
            <Image source={LOCKUP} style={styles.lockup} contentFit="contain" accessibilityLabel="Vyago" />
          </Animated.View>
        </View>
      ) : null}
      <KeyboardAvoidingView style={styles.panel} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View key={step} entering={entering} exiting={exiting} style={styles.column}>
            {children}
          </Animated.View>
        </ScrollView>
        {footer ? (
          <View style={[styles.bar, { paddingBottom: typing ? space.md : Math.max(insets.bottom, space.md) }]}>
            <View style={styles.column}>{footer}</View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

/** The new step glides in from the side and settles; a short delay lets the old one clear first. */
function slideIn(from: number) {
  return () => {
    'worklet';
    const ease = { duration: 420, easing: curve.decelerate };
    return {
      initialValues: { opacity: 0, transform: [{ translateX: from }] },
      animations: {
        opacity: withDelay(70, withTiming(1, { duration: 260 })),
        transform: [{ translateX: withDelay(70, withTiming(0, ease)) }],
      },
    };
  };
}

function slideOut(to: number) {
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 1, transform: [{ translateX: 0 }] },
      animations: {
        opacity: withTiming(0, { duration: 160 }),
        transform: [{ translateX: withTiming(to, { duration: 240, easing: curve.accelerate }) }],
      },
    };
  };
}

const styles = createStyles(() => ({
  root: { flex: 1, width: '100%', minHeight: Platform.OS === 'web' ? '100vh' : undefined, backgroundColor: theme.paper },
  brand: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  lockup: { width: 196, aspectRatio: 900 / 247 },
  panel: { flex: 1, marginTop: -MAP_OVERLAP, borderTopLeftRadius: MAP_OVERLAP, borderTopRightRadius: MAP_OVERLAP, backgroundColor: theme.paper, overflow: 'hidden' },
  scroll: { flex: 1 },
  body: { paddingHorizontal: space.xl, paddingTop: space.xxl, paddingBottom: space.xl },
  column: { width: '100%', maxWidth: 460, alignSelf: 'center' },
  bar: { paddingHorizontal: space.xl, paddingTop: space.md, borderTopWidth: 1, borderTopColor: theme.line, backgroundColor: theme.paper },
}));
