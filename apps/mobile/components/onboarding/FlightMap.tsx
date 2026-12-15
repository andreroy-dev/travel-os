import { Image } from 'expo-image';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useMemo, useRef } from 'react';
import { ScrollView, type ScrollViewInstance, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInRight,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { curve, duration, useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { radius, space, theme, type } from '@/components/tokens';
import { MAP_ASPECT, type MapPoint } from '@/lib/geo';

/** How far the panel under the map overlaps it, so its rounded corners sit on the map. */
export const MAP_OVERLAP = 24;

const WORLD = require('@/assets/images/world-dots.png');
/** The map is laid out once at this width and only ever scaled, so the camera never triggers layout. */
const BASE = 1000;
const DOTS = 28;
const BEND = 0.26;
const MOVE = { duration: 900, easing: curve.standard };
const WORLD_CENTRE: MapPoint = { x: 0.55, y: MAP_ASPECT * 0.52 };

export type Place = { name: string; at: MapPoint };
type Camera = { x: number; y: number; z: number; fy: number };

/** A point on the curved route between two places. The curve always bows upwards. */
function onRoute(t: number, ax: number, ay: number, bx: number, by: number) {
  'worklet';
  const dx = bx - ax;
  const dy = by - ay;
  const up = dx < 0 ? -1 : 1;
  const qx = (ax + bx) / 2 + dy * BEND * up;
  const qy = (ay + by) / 2 - dx * BEND * up;
  const u = 1 - t;
  return {
    x: u * u * ax + 2 * u * t * qx + t * t * bx,
    y: u * u * ay + 2 * u * t * qy + t * t * by,
    angle: Math.atan2(u * (qy - ay) + t * (by - qy), u * (qx - ax) + t * (bx - qx)),
  };
}

/** The copy of `to` closest to `from`, so a route takes the short way around the world. */
function nearest(to: MapPoint, from: number): MapPoint {
  return { x: to.x - Math.round(to.x - from), y: to.y };
}

/**
 * The picture at the top of onboarding: a world map that flies to the place the person picks, then draws the
 * route from home and moves a plane along it as they answer. Everything on it is decoration, apart from the
 * progress bar and the trip so far.
 */
export function FlightMap({
  height,
  topInset,
  progress,
  places,
  home,
  destination,
  flight,
  flightMs = 900,
  pills,
  compact,
}: {
  height: number;
  topInset: number;
  /** 0 to 1, or null to hide the bar. */
  progress: number | null;
  /** Shown as soft lights while nothing is chosen. */
  places: MapPoint[];
  home: Place | null;
  destination: Place | null;
  /** How far along the route the plane is, 0 to 1. */
  flight: number;
  flightMs?: number;
  pills: { icon: SFSymbol; text: string }[];
  /** A thin strip while the keyboard is open. */
  compact: boolean;
}) {
  useScheme();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const mode = !destination ? 'world' : home ? 'route' : 'pin';

  // The camera: the map point in the middle, the width of the world in points, and the screen height it centres on.
  const cx = useSharedValue(WORLD_CENTRE.x);
  const cy = useSharedValue(WORLD_CENTRE.y);
  const cz = useSharedValue(width * 1.25);
  const fy = useSharedValue((topInset + height - MAP_OVERLAP) / 2);
  const tall = useSharedValue(height);
  const idle = useSharedValue(1);
  const drift = useSharedValue(0);
  const ax = useSharedValue(0);
  const ay = useSharedValue(0);
  const bx = useSharedValue(0);
  const by = useSharedValue(0);
  const draw = useSharedValue(0);
  const plane = useSharedValue(0);
  const routeOn = useSharedValue(0);
  const pinOn = useSharedValue(0);
  const homeOn = useSharedValue(0);
  const ring = useSharedValue(0);
  const last = useRef({ mode: 'world' as 'world' | 'pin' | 'route', cx: WORLD_CENTRE.x, bx: 0 });

  const cam = useDerivedValue<Camera>(() => ({ x: cx.value + drift.value * idle.value * 0.05, y: cy.value, z: cz.value, fy: fy.value }));

  const target = useMemo(() => {
    const top = topInset + 30;
    const bottom = height - MAP_OVERLAP - (pills.length ? 44 : 12);
    const middle = (top + bottom) / 2;
    if (mode === 'world') return { x: WORLD_CENTRE.x, y: WORLD_CENTRE.y, z: Math.max(width * 1.25, (height * 1.1) / MAP_ASPECT), fy: (topInset + height - MAP_OVERLAP) / 2, a: null, b: null, above: false };
    if (mode === 'pin') return { x: destination!.at.x, y: destination!.at.y, z: width * 2.4, fy: middle - 6, a: null, b: destination!.at, above: false };
    const a = home!.at;
    const b = nearest(destination!.at, a.x);
    const pts = [a, b, ...[0.25, 0.5, 0.75].map((t) => onRoute(t, a.x, a.y, b.x, b.y))];
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const z = Math.max(width * 0.9, Math.min(width * 4, (width - 110) / Math.max(x1 - x0, 0.001), (bottom - top - 34) / Math.max(y1 - y0, 0.001)));
    const close = Math.abs(a.x - b.x) * z < 110 && Math.abs(a.y - b.y) * z < 26;
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z, fy: middle - 8, a, b, above: close };
  }, [mode, home, destination, width, height, topInset, pills.length]);

  useEffect(() => {
    const to = (v: SharedValue<number>, n: number, wait = 0) => {
      v.value = reduced ? n : wait ? withDelay(wait, withTiming(n, MOVE)) : withTiming(n, MOVE);
    };
    const fade = (v: SharedValue<number>, n: number, wait = 0) => {
      v.value = withDelay(reduced ? 0 : wait, withTiming(n, { duration: reduced ? duration.reduced : duration.slow }));
    };
    const { a, b } = target;
    const before = last.current;
    if (b) {
      // The map repeats sideways: hop to the copy nearest this route without anything appearing to move.
      const hop = before.mode === 'world' ? 0 : Math.round(b.x - before.bx);
      if (hop) cx.value = before.cx + hop;
      if (before.mode !== 'route' || hop) {
        bx.value = b.x;
        by.value = b.y;
      } else {
        to(bx, b.x);
        to(by, b.y);
      }
    }
    if (a) {
      if (before.mode === 'route') {
        to(ax, a.x);
        to(ay, a.y);
      } else {
        ax.value = a.x;
        ay.value = a.y;
        plane.value = 0;
        draw.value = reduced ? 1 : 0;
        if (!reduced) draw.value = withDelay(350, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.cubic) }));
      }
    }
    to(cx, target.x);
    to(cy, target.y);
    to(cz, target.z);
    to(fy, target.fy);
    fade(idle, mode === 'world' ? 1 : 0);
    fade(pinOn, b ? 1 : 0, b && before.mode === 'world' ? 320 : 0);
    fade(homeOn, a ? 1 : 0, a && before.mode !== 'route' ? 260 : 0);
    fade(routeOn, a ? 1 : 0);
    last.current = { mode, cx: target.x, bx: b?.x ?? 0 };
  }, [target, mode, reduced, ax, ay, bx, by, cx, cy, cz, fy, draw, plane, idle, pinOn, homeOn, routeOn]);

  useEffect(() => {
    const n = compact ? topInset + 44 : height;
    tall.value = reduced ? n : withTiming(n, { duration: compact ? duration.base : 480, easing: curve.standard });
  }, [compact, height, reduced, tall, topInset]);

  useEffect(() => {
    if (mode !== 'route') return;
    plane.value = reduced ? flight : withTiming(flight, { duration: flightMs, easing: Easing.inOut(Easing.cubic) });
  }, [flight, flightMs, mode, plane, reduced]);

  // Quiet loops: the rings around the pin, the lights on the cities and the slow drift of the world.
  useEffect(() => {
    if (reduced) return;
    ring.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.linear }), -1, false);
    drift.value = withRepeat(withTiming(1, { duration: 12000, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => {
      cancelAnimation(ring);
      cancelAnimation(drift);
    };
  }, [reduced, ring, drift]);

  // Before anything is chosen, a plane hops between the places on offer.
  useEffect(() => {
    if (mode !== 'world' || reduced || places.length < 2) return;
    let leg = 0;
    const fly = () => {
      const a = places[leg % places.length];
      const b = places[(leg + 1) % places.length];
      leg += 1;
      ax.value = a.x;
      ay.value = a.y;
      bx.value = b.x;
      by.value = b.y;
      draw.value = 0;
      plane.value = 0;
      routeOn.value = withTiming(1, { duration: duration.base });
      draw.value = withTiming(1, { duration: 1300, easing: Easing.out(Easing.cubic) });
      plane.value = withDelay(300, withTiming(1, { duration: 3300, easing: Easing.inOut(Easing.cubic) }));
      routeOn.value = withDelay(3500, withTiming(0, { duration: 500 }));
    };
    const start = setTimeout(fly, 500);
    const timer = setInterval(fly, 4500);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
    };
  }, [mode, places, reduced, ax, ay, bx, by, draw, plane, routeOn]);

  const frame = useAnimatedStyle(() => ({ height: tall.value }));
  const world = useAnimatedStyle(() => {
    const c = cam.value;
    return { transform: [{ translateX: (-1 - c.x) * c.z + width / 2 }, { translateY: -c.y * c.z + c.fy }, { scale: c.z / BASE }] };
  });
  const planeStyle = useAnimatedStyle(() => {
    const c = cam.value;
    const p = onRoute(plane.value, ax.value, ay.value, bx.value, by.value);
    return {
      opacity: routeOn.value * Math.min(1, draw.value * 4) * Math.min(1, (1 - plane.value) * 16),
      transform: [{ translateX: (p.x - c.x) * c.z + width / 2 - 13 }, { translateY: (p.y - c.y) * c.z + c.fy - 13 }, { rotate: `${p.angle}rad` }],
    };
  });

  return (
    <Animated.View style={[styles.frame, frame]}>
      <View style={styles.fill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {/* The row is 3000pt wide, so it must never be flattened into one offscreen layer: a phone at 3x
            would need a 9000px texture, which is over the GPU limit and draws nothing. Each 1000pt tile
            fades in and carries its own opacity instead. */}
        <Animated.View style={[styles.world, world]}>
          {[0, 1, 2].map((i) => (
            <Animated.View key={i} entering={FadeIn.duration(600)} style={styles.tile}>
              <Image source={WORLD} style={styles.tileImage} contentFit="fill" tintColor={theme.onHero} />
            </Animated.View>
          ))}
        </Animated.View>
        {places.map((p, i) => (
          <CityLight key={i} at={p} phase={i / places.length} cam={cam} width={width} on={idle} ring={ring} />
        ))}
        {Array.from({ length: DOTS }, (_, i) => (
          <RouteDot key={i} t={(i + 0.5) / DOTS} cam={cam} width={width} ax={ax} ay={ay} bx={bx} by={by} draw={draw} plane={plane} on={routeOn} />
        ))}
        <Marker x={ax} y={ay} cam={cam} width={width} on={homeOn} label={home?.name ?? ''} color={theme.onHero} />
        <Marker x={bx} y={by} cam={cam} width={width} on={pinOn} label={destination?.name ?? ''} color={theme.clay} ring={ring} above={target.above} />
        <Animated.View style={[styles.plane, planeStyle]}>
          <SymbolView name="airplane" size={24} tintColor={theme.onHero} fallback={<Text style={styles.planeText}>✈</Text>} />
        </Animated.View>
      </View>

      <View style={[styles.progress, { top: topInset + 8 }]}>
        <Progress value={progress} />
      </View>
      {pills.length && !compact ? <TripPills pills={pills} /> : null}
    </Animated.View>
  );
}

function CityLight({ at, phase, cam, width, on, ring }: { at: MapPoint; phase: number; cam: SharedValue<Camera>; width: number; on: SharedValue<number>; ring: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const c = cam.value;
    const wave = 0.5 + 0.5 * Math.sin((ring.value + phase) * Math.PI * 2);
    return {
      opacity: on.value * (0.55 + 0.45 * wave),
      transform: [{ translateX: (at.x - c.x) * c.z + width / 2 - 4 }, { translateY: (at.y - c.y) * c.z + c.fy - 4 }, { scale: 0.75 + 0.35 * wave }],
    };
  });
  return <Animated.View style={[styles.light, style]} />;
}

type Route = { cam: SharedValue<Camera>; width: number; ax: SharedValue<number>; ay: SharedValue<number>; bx: SharedValue<number>; by: SharedValue<number>; draw: SharedValue<number>; plane: SharedValue<number>; on: SharedValue<number> };

function RouteDot({ t, cam, width, ax, ay, bx, by, draw, plane, on }: Route & { t: number }) {
  const style = useAnimatedStyle(() => {
    const c = cam.value;
    const p = onRoute(t, ax.value, ay.value, bx.value, by.value);
    const shown = Math.max(0, Math.min(1, (draw.value - t) * DOTS + 1));
    return {
      opacity: on.value * shown * (t <= plane.value ? 1 : 0.4),
      transform: [{ translateX: (p.x - c.x) * c.z + width / 2 - 1.5 }, { translateY: (p.y - c.y) * c.z + c.fy - 1.5 }],
    };
  });
  return <Animated.View style={[styles.dot, style]} />;
}

function Marker({ x, y, cam, width, on, label, color, ring, above }: { x: SharedValue<number>; y: SharedValue<number>; cam: SharedValue<Camera>; width: number; on: SharedValue<number>; label: string; color: string; ring?: SharedValue<number>; above?: boolean }) {
  const pin = useAnimatedStyle(() => {
    const c = cam.value;
    return {
      opacity: on.value,
      transform: [{ translateX: (x.value - c.x) * c.z + width / 2 - 6 }, { translateY: (y.value - c.y) * c.z + c.fy - 6 }, { scale: 0.4 + 0.6 * on.value }],
    };
  });
  const text = useAnimatedStyle(() => {
    const c = cam.value;
    const at = (x.value - c.x) * c.z + width / 2 - 80;
    return {
      opacity: on.value,
      // Keep the name on screen when the place is near an edge.
      transform: [{ translateX: Math.max(-36, Math.min(width - 124, at)) }, { translateY: (y.value - c.y) * c.z + c.fy + (above ? -34 : 11) }],
    };
  });
  return (
    <>
      <Animated.View style={[styles.pin, pin]}>
        {ring ? (
          <>
            <Ring ring={ring} phase={0} color={color} />
            <Ring ring={ring} phase={0.5} color={color} />
          </>
        ) : null}
        <View style={[styles.pinDot, { backgroundColor: color }]} />
      </Animated.View>
      <Animated.View style={[styles.label, text]}>
        <Text style={styles.labelText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {label}
        </Text>
      </Animated.View>
    </>
  );
}

function Ring({ ring, phase, color }: { ring: SharedValue<number>; phase: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const t = (ring.value + phase) % 1;
    return { opacity: 0.55 * (1 - t), transform: [{ scale: 1 + t * 3.4 }] };
  });
  return <Animated.View style={[styles.ring, { borderColor: color }, style]} />;
}

/** A thin bar that fills as the person moves through the questions. */
function Progress({ value }: { value: number | null }) {
  const reduced = useReducedMotion();
  const fill = useSharedValue(value ?? 0);
  const opacity = useSharedValue(value == null ? 0 : 1);
  useEffect(() => {
    opacity.value = withTiming(value == null ? 0 : 1, { duration: value == null ? duration.quick : duration.slow });
    fill.value = withTiming(value ?? 0, { duration: reduced ? duration.reduced : 900, easing: Easing.out(Easing.cubic) });
  }, [value, fill, opacity, reduced]);
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }));
  const shown = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      accessible={value != null}
      accessibilityRole="progressbar"
      accessibilityLabel="Setup progress"
      accessibilityValue={{ min: 0, max: 100, now: Math.round((value ?? 0) * 100) }}
      accessibilityElementsHidden={value == null}
      importantForAccessibility={value == null ? 'no-hide-descendants' : 'yes'}
      style={[styles.track, shown]}>
      <Animated.View style={[styles.trackFill, bar]} />
    </Animated.View>
  );
}

/** The answers so far, one pill each, along the bottom of the map. */
function TripPills({ pills }: { pills: { icon: SFSymbol; text: string }[] }) {
  const reduced = useReducedMotion();
  const list = useRef<ScrollViewInstance>(null);
  return (
    <Animated.View entering={FadeIn.duration(duration.base)} style={styles.pills} accessible accessibilityLabel={`Your trip so far: ${pills.map((p) => p.text).join(', ')}`}>
      <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow} onContentSizeChange={() => list.current?.scrollToEnd({ animated: !reduced })}>
        {pills.map((pill) => (
          <Animated.View key={`${pill.icon}-${pill.text}`} entering={reduced ? FadeIn.duration(duration.reduced) : FadeInRight.duration(duration.slow)} style={styles.pill}>
            <SymbolView name={pill.icon} size={12} tintColor={theme.onHeroMuted} />
            <Text style={styles.pillText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {pill.text}
            </Text>
          </Animated.View>
        ))}
      </ScrollView>
    </Animated.View>
  );
}

const styles = createStyles(() => ({
  frame: { backgroundColor: theme.heroDeep, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  world: { position: 'absolute', left: 0, top: 0, width: BASE * 3, height: BASE * MAP_ASPECT, flexDirection: 'row', transformOrigin: 'top left' },
  tile: { width: BASE, height: BASE * MAP_ASPECT },
  tileImage: { width: BASE, height: BASE * MAP_ASPECT, opacity: 0.32 },
  light: { position: 'absolute', left: 0, top: 0, width: 8, height: 8, borderRadius: 4, backgroundColor: theme.clay },
  dot: { position: 'absolute', left: 0, top: 0, width: 3, height: 3, borderRadius: 1.5, backgroundColor: theme.onHero },
  plane: { position: 'absolute', left: 0, top: 0, width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  planeText: { color: theme.onHero, fontSize: 22, lineHeight: 26 },
  pin: { position: 'absolute', left: 0, top: 0, width: 12, height: 12, alignItems: 'center', justifyContent: 'center' },
  pinDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: theme.heroDeep },
  ring: { position: 'absolute', width: 12, height: 12, borderRadius: 6, borderWidth: 1 },
  label: { position: 'absolute', left: 0, top: 0, width: 160, alignItems: 'center' },
  labelText: { ...type.footnote, color: theme.onHero, fontWeight: '700' },
  progress: { position: 'absolute', left: space.xl, right: space.xl },
  track: { height: 4, borderRadius: 2, backgroundColor: theme.heroTrack, overflow: 'hidden' },
  trackFill: { width: '100%', height: 4, borderRadius: 2, backgroundColor: theme.heroFill, transformOrigin: 'left' },
  pills: { position: 'absolute', left: 0, right: 0, bottom: MAP_OVERLAP + 10 },
  pillRow: { gap: 6, paddingHorizontal: space.xl },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28, maxWidth: 260, paddingHorizontal: 11, borderRadius: radius.pill, backgroundColor: theme.heroStrong, borderWidth: 1, borderColor: theme.heroTrack },
  pillText: { ...type.footnote, color: theme.onHero, fontWeight: '600', flexShrink: 1 },
}));
