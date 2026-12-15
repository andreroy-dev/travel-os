import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { createStyles, useScheme } from '@/components/theme';
import { theme, tints } from '@/components/tokens';
import { useReducedMotion } from '@/components/motion';

const LINEAR = Easing.linear;

/** A small seeded random so every screen draws the same sky between renders. */
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

function Blob({ size, color, top, left, dx, dy, duration }: { size: number; color: string; top: number; left: number; dx: number; dy: number; duration: number }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    t.value = withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(t);
  }, [duration, reduced, t]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(t.value, [0, 1], [0, dx]) }, { translateY: interpolate(t.value, [0, 1], [0, dy]) }, { scale: interpolate(t.value, [0, 1], [1, 1.12]) }],
  }));
  return (
    <Animated.View
      style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, top, left, backgroundColor: color, opacity: 0.55 }, style]}
    />
  );
}

function Cloud({ y, width, duration, from, opacity, screen }: { y: number; width: number; duration: number; from: number; opacity: number; screen: number }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(from * screen);
  useEffect(() => {
    if (reduced) return;
    const end = screen + 40;
    const first = Math.max(1, duration * (1 - (from * screen + width) / (screen + width + 40)));
    x.value = withSequence(
      withTiming(end, { duration: first, easing: LINEAR }),
      withRepeat(withSequence(withTiming(-width - 40, { duration: 0 }), withTiming(end, { duration, easing: LINEAR })), -1, false),
    );
    return () => cancelAnimation(x);
  }, [duration, from, reduced, screen, width, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Animated.View style={[{ position: 'absolute', top: y, left: 0, width, height: width * 0.3, opacity }, style]}>
      <View style={[styles.puff, { left: 0, bottom: 0, width: width * 0.62, height: width * 0.22 }]} />
      <View style={[styles.puff, { left: width * 0.22, bottom: width * 0.06, width: width * 0.4, height: width * 0.24 }]} />
      <View style={[styles.puff, { left: width * 0.42, bottom: 0, width: width * 0.58, height: width * 0.2 }]} />
    </Animated.View>
  );
}

function Streak({ y, width, duration, delay, screen }: { y: number; width: number; duration: number; delay: number; screen: number }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(-width);
  useEffect(() => {
    if (reduced) return;
    x.value = withDelay(delay, withRepeat(withSequence(withTiming(-width, { duration: 0 }), withTiming(screen + width, { duration, easing: Easing.in(Easing.quad) })), -1, false));
    return () => cancelAnimation(x);
  }, [delay, duration, reduced, screen, width, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return <Animated.View style={[{ position: 'absolute', top: y, left: 0, width, height: 2, borderRadius: 1, backgroundColor: theme.moss, opacity: 0.16 }, style]} />;
}

function Twinkle({ x, y, size, delay }: { x: number; y: number; size: number; delay: number }) {
  const reduced = useReducedMotion();
  const o = useSharedValue(reduced ? 0.5 : 0.1);
  useEffect(() => {
    if (reduced) return;
    o.value = withDelay(delay, withRepeat(withSequence(withTiming(0.9, { duration: 900 }), withTiming(0.1, { duration: 1200 })), -1, false));
    return () => cancelAnimation(o);
  }, [delay, o, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: 0.6 + o.value * 0.6 }] }));
  return <Animated.View style={[{ position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: size / 2, backgroundColor: theme.clay }, style]} />;
}

function PlaneGlyph({ size, color }: { size: number; color: string }) {
  return (
    <SymbolView
      name="airplane"
      size={size}
      tintColor={color}
      fallback={<Text style={{ fontSize: size, color, lineHeight: size + 4 }}>✈</Text>}
    />
  );
}

/** One pass of the plane across the screen along a gentle arc, with a trail of puffs behind it. */
function PlanePass({ pass, lane, width, height }: { pass: number; lane: number; width: number; height: number }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(reduced ? 0.5 : -0.2);
  useEffect(() => {
    if (reduced) {
      t.value = 0.5;
      return;
    }
    t.value = -0.2;
    t.value = withTiming(1.2, { duration: 2800, easing: Easing.inOut(Easing.cubic) });
  }, [pass, reduced, t]);

  const baseY = height * (0.16 + 0.12 * lane);
  const amp = height * 0.08;
  const at = (u: number) => {
    'worklet';
    return { x: -60 + u * (width + 120), y: baseY - Math.sin(Math.min(Math.max(u, 0), 1) * Math.PI) * amp + u * height * 0.1 };
  };

  const plane = useAnimatedStyle(() => {
    const p = at(t.value);
    const q = at(t.value + 0.01);
    const angle = Math.atan2(q.y - p.y, q.x - p.x);
    return { transform: [{ translateX: p.x - 20 }, { translateY: p.y - 20 }, { rotate: `${angle}rad` }] };
  });

  const trail = useMemo(() => [1, 2, 3, 4, 5, 6], []);

  return (
    <>
      {trail.map((i) => (
        <TrailPuff key={i} t={t} lag={i * 0.028} at={at} index={i} />
      ))}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }, plane]}>
        <PlaneGlyph size={38} color={theme.moss} />
      </Animated.View>
    </>
  );
}

function TrailPuff({ t, lag, at, index }: { t: { value: number }; lag: number; at: (u: number) => { x: number; y: number }; index: number }) {
  const style = useAnimatedStyle(() => {
    const p = at(t.value - lag);
    const visible = t.value - lag > 0 && t.value - lag < 1;
    return {
      opacity: visible ? 0.5 - index * 0.07 : 0,
      transform: [{ translateX: p.x - 4 }, { translateY: p.y + 2 }, { scale: 1.6 - index * 0.17 }],
    };
  });
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 8, height: 8, borderRadius: 4, backgroundColor: theme.surface }, style]} />;
}

/** A small, distant plane that keeps crossing the top of the sky on its own. */
function FarPlane({ width }: { width: number }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(-40);
  useEffect(() => {
    if (reduced) return;
    x.value = withRepeat(withSequence(withTiming(-40, { duration: 0 }), withTiming(width + 40, { duration: 16000, easing: LINEAR })), -1, false);
    return () => cancelAnimation(x);
  }, [reduced, width, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: '-0.12rad' }] }));
  if (reduced) return null;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 70, left: 0, opacity: 0.3 }, style]}>
      <PlaneGlyph size={18} color={theme.muted} />
    </Animated.View>
  );
}

/**
 * The moving sky behind every onboarding screen: drifting colour, clouds on three layers, speed lines,
 * twinkles, a faraway plane that never stops and a plane that flies across once per screen (`pass`).
 * Everything stands still under Reduce Motion except the single plane, which holds mid-screen.
 */
export function Backdrop({ pass, lane = 0 }: { pass: number; lane?: number }) {
  useScheme();
  const { width, height } = useWindowDimensions();
  const rand = useMemo(() => seeded(42), []);
  const clouds = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => ({
        y: 90 + rand() * (height * 0.7),
        width: 90 + rand() * 120,
        duration: 26000 + rand() * 30000,
        from: rand(),
        opacity: 0.35 + (i % 3) * 0.18,
      })),
    [height, rand],
  );
  const streaks = useMemo(
    () => Array.from({ length: 7 }, (_, i) => ({ y: 60 + rand() * (height * 0.8), width: 60 + rand() * 90, duration: 1800 + rand() * 2200, delay: i * 350 })),
    [height, rand],
  );
  const stars = useMemo(
    () => Array.from({ length: 16 }, (_, i) => ({ x: rand() * width, y: rand() * height * 0.85, size: 3 + rand() * 4, delay: i * 240 })),
    [height, rand, width],
  );

  return (
    <View pointerEvents="none" style={styles.fill}>
      <Blob size={340} color={tints.teal[0]} top={-90} left={-110} dx={60} dy={40} duration={7000} />
      <Blob size={280} color={tints.coral[0]} top={height * 0.38} left={width - 190} dx={-50} dy={-30} duration={8500} />
      <Blob size={240} color={tints.sky[0]} top={height * 0.72} left={-70} dx={50} dy={-40} duration={9500} />
      {stars.map((s, i) => (
        <Twinkle key={i} {...s} />
      ))}
      {streaks.map((s, i) => (
        <Streak key={i} {...s} screen={width} />
      ))}
      {clouds.map((c, i) => (
        <Cloud key={i} {...c} screen={width} />
      ))}
      <FarPlane width={width} />
      <PlanePass pass={pass} lane={lane} width={width} height={height} />
    </View>
  );
}

/** The progress bar: a track, a fill and a tiny plane riding the front of it. Absent until `progress` is set. */
export function ProgressTrail({ progress }: { progress: number | null }) {
  useScheme();
  const reduced = useReducedMotion();
  const [track, setTrack] = useState(0);
  const fill = useSharedValue(0);
  const show = useSharedValue(0);
  useEffect(() => {
    if (progress == null) {
      show.value = withTiming(0, { duration: 160 });
      return;
    }
    show.value = withTiming(1, { duration: reduced ? 120 : 360 });
    fill.value = withTiming(progress, { duration: reduced ? 120 : 900, easing: Easing.out(Easing.cubic) });
  }, [fill, progress, reduced, show]);
  const wrap = useAnimatedStyle(() => ({ opacity: show.value, transform: [{ translateY: (1 - show.value) * -10 }] }));
  const bar = useAnimatedStyle(() => ({ width: Math.max(8, fill.value * track) }));
  const head = useAnimatedStyle(() => ({ transform: [{ translateX: Math.max(8, fill.value * track) - 14 }] }));
  return (
    <Animated.View
      style={[styles.trail, wrap]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round((progress ?? 0) * 100) }}
      importantForAccessibility={progress == null ? 'no-hide-descendants' : 'yes'}>
      <View style={styles.track} onLayout={(e) => setTrack(e.nativeEvent.layout.width)}>
        <Animated.View style={[styles.fillBar, bar]} />
        <Animated.View style={[styles.head, head]}>
          <PlaneGlyph size={16} color={theme.clayDeep} />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = createStyles(() => ({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  puff: { position: 'absolute', borderRadius: 999, backgroundColor: theme.surface },
  trail: { height: 20, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: theme.surfaceMuted, justifyContent: 'center' },
  fillBar: { height: 6, borderRadius: 3, backgroundColor: theme.moss },
  head: { position: 'absolute', left: 0, top: -6, width: 28, height: 18, alignItems: 'center', justifyContent: 'center' },
}));
