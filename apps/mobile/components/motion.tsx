import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleProp,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { elevation, radius, theme } from '@/components/tokens';
import { useScheme } from '@/components/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Motion spec (K2): durations in ms and the four curves. */
export const duration = { instant: 100, quick: 160, base: 240, slow: 360, moment: 600, reduced: 120 } as const;
export const curve = {
  decelerate: Easing.bezier(0.2, 0.7, 0.2, 1),
  accelerate: Easing.bezier(0.4, 0, 1, 1),
  standard: Easing.bezier(0.3, 0, 0.2, 1),
  pop: Easing.bezier(0.34, 1.56, 0.64, 1),
};

/** Plan 3.3 springs. Press: settle without bounce. Select: stiff and nearly critically damped. Pop: one bounce. */
export const spring = {
  press: { duration: 250, dampingRatio: 1 },
  select: { stiffness: 1400, damping: 67, mass: 1 },
  pop: { duration: 350, dampingRatio: 0.6 },
  sheet: { dampingRatio: 0.95, duration: 420 },
} as const;

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduced(value);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

export function PressableScale({
  children,
  onPress,
  style,
  disabled,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
  hitSlop,
  onLongPress,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'tab' | 'radio' | 'checkbox' | 'link';
  accessibilityState?: { selected?: boolean; checked?: boolean };
  hitSlop?: number;
  onLongPress?: () => void;
}) {
  useScheme();
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled, ...accessibilityState }}
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => {
        scale.value = reduced ? 1 : withTiming(0.97, { duration: duration.instant });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, spring.press);
      }}
      style={[style, animated]}>
      {children}
    </AnimatedPressable>
  );
}

export function Appear({ children, index = 0 }: { children: ReactNode; index?: number }) {
  useScheme();
  const reduced = useReducedMotion();
  const opacity = useSharedValue(0);
  const y = useSharedValue(reduced ? 0 : 12);
  useEffect(() => {
    // Reduced motion: no slide, no stagger, a 120 ms cross-fade.
    if (reduced) {
      opacity.value = withTiming(1, { duration: duration.reduced });
      y.value = 0;
      return;
    }
    const delay = Math.min(index, 8) * 40;
    opacity.value = withDelay(delay, withTiming(1, { duration: duration.base, easing: curve.decelerate }));
    y.value = withDelay(delay, withTiming(0, { duration: duration.base, easing: curve.decelerate }));
  }, [index, opacity, reduced, y]);
  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: y.value }],
  }));
  return <Animated.View style={animated}>{children}</Animated.View>;
}

export function FadePanel({ panelKey, children }: { panelKey: string; children: ReactNode }) {
  useScheme();
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  const x = useSharedValue(0);
  useEffect(() => {
    if (reduced) {
      x.value = 0;
      opacity.value = 0.35;
      opacity.value = withTiming(1, { duration: duration.reduced });
      return;
    }
    opacity.value = 0.35;
    x.value = 24;
    opacity.value = withTiming(1, { duration: duration.quick });
    x.value = withTiming(0, { duration: duration.slow, easing: curve.decelerate });
  }, [panelKey, opacity, reduced, x]);
  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: x.value }],
  }));
  return <Animated.View style={[{ gap: 14 }, animated]}>{children}</Animated.View>;
}

export function SkeletonBlock({ height = 76 }: { height?: number }) {
  useScheme();
  const reduced = useReducedMotion();
  const shift = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    shift.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.linear }), -1, false);
  }, [reduced, shift]);
  const shine = useAnimatedStyle(() => ({
    opacity: reduced ? 0.35 : 0.8,
    transform: [{ translateX: reduced ? 0 : (shift.value - 0.5) * 360 }],
  }));
  return (
    <View style={{ height, borderRadius: 18, backgroundColor: theme.surfaceMuted, overflow: 'hidden' }}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            top: 0,
            bottom: 0,
            width: '50%',
            backgroundColor: theme.shimmer,
          },
          shine,
        ]}
      />
    </View>
  );
}

export function SkeletonList({ count = 3 }: { count?: number }) {
  useScheme();
  return (
    <View style={{ gap: 12 }}>
      {Array.from({ length: count }, (_, index) => (
        <SkeletonBlock key={index} height={index === 0 ? 108 : 78} />
      ))}
    </View>
  );
}

export function SharedTitle({
  tag,
  style,
  children,
}: {
  tag?: string;
  style?: StyleProp<TextStyle>;
  children: string;
}) {
  useScheme();
  const reduced = useReducedMotion();
  const shared = !reduced && tag && Platform.OS !== 'web' ? tag : undefined;
  return (
    <Animated.Text sharedTransitionTag={shared} style={style}>
      {children}
    </Animated.Text>
  );
}

/** An error line that rises into place. It does not shake. */
export function RiseNote({ message }: { message: string }) {
  useScheme();
  const reduced = useReducedMotion();
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = 0;
    shown.value = withTiming(1, { duration: reduced ? duration.reduced : duration.base, easing: curve.decelerate });
  }, [message, reduced, shown]);
  const animated = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: reduced ? 0 : (1 - shown.value) * 6 }],
  }));
  return (
    <Animated.Text accessibilityRole="alert" style={[{ color: theme.danger, fontSize: 15, lineHeight: 20 }, animated]}>{message}</Animated.Text>
  );
}

/**
 * A short confirmation. With `action` it shows a button (usually Undo) and stays 4 s.
 * Pass a new `id` each time to show the same message again.
 */
export function Toast({
  message,
  action,
  onAction,
  onHide,
  id,
  tone = 'positive',
}: {
  message: string | null;
  action?: string;
  onAction?: () => void;
  onHide?: () => void;
  id?: string | number;
  tone?: 'positive' | 'negative';
}) {
  useScheme();
  const reduced = useReducedMotion();
  const opacity = useSharedValue(0);
  const y = useSharedValue(12);
  useEffect(() => {
    if (!message) return;
    opacity.value = withTiming(1, { duration: reduced ? duration.reduced : 250, easing: curve.decelerate });
    y.value = reduced ? 0 : withTiming(0, { duration: 250, easing: curve.decelerate });
    if (!onHide) return;
    const timer = setTimeout(() => {
      opacity.value = withTiming(0, { duration: 200, easing: curve.accelerate });
      setTimeout(onHide, 210);
    }, action ? 4000 : 2600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, id]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateY: y.value }] }));
  if (!message) return null;
  const negative = tone === 'negative';
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[
        {
          backgroundColor: negative ? theme.negativeSoft : theme.positiveSoft,
          borderRadius: radius.row,
          paddingLeft: 14,
          paddingRight: action ? 6 : 14,
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        },
        animated,
      ]}>
      <Text style={{ flex: 1, color: negative ? theme.negative : theme.positive, fontWeight: '700', fontSize: 15 }}>
        {message}
      </Text>
      {action && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          hitSlop={6}
          style={{ minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: theme.surface }}>
          <Text style={{ color: theme.ink, fontWeight: '700', fontSize: 14 }}>{action}</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

/** A floating toast pinned above the bottom edge, for screens whose list scrolls. */
export function FloatingToast(props: Parameters<typeof Toast>[0] & { bottom?: number }) {
  useScheme();
  if (!props.message) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: props.bottom ?? 96 }}>
      <View style={[{ borderRadius: radius.row }, elevation.floating]}>
        <Toast {...props} />
      </View>
    </View>
  );
}

/** Scales 1 → 1.2 → 1 when `trigger` changes (save, heart). */
export function Pop({ trigger, children }: { trigger: unknown; children: ReactNode }) {
  useScheme();
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced) return;
    scale.value = withSequence(withTiming(1.2, { duration: 120 }), withSpring(1, spring.pop));
  }, [trigger, reduced, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={animated}>{children}</Animated.View>;
}

/** Vote tally bar (K2): grows with the standard curve; the leader is coral, the rest teal. */
export function TallyBar({ fraction, leading }: { fraction: number; leading: boolean }) {
  useScheme();
  const reduced = useReducedMotion();
  const width = useSharedValue(0);
  const lead = useSharedValue(leading ? 1 : 0);
  useEffect(() => {
    const ms = reduced ? duration.reduced : duration.base;
    width.value = withTiming(Math.max(0, Math.min(fraction, 1)), { duration: ms, easing: curve.standard });
    lead.value = withTiming(leading ? 1 : 0, { duration: ms });
  }, [fraction, leading, reduced, width, lead]);
  // Plain strings, not the live `theme` object: a worklet must not capture an object that later changes.
  const leadColor = theme.clay;
  const restColor = theme.moss;
  const fill = useAnimatedStyle(() => ({
    width: `${width.value * 100}%`,
    backgroundColor: lead.value > 0.5 ? leadColor : restColor,
  }));
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.line, overflow: 'hidden' }}>
      <Animated.View style={[{ height: 6, borderRadius: 3 }, fill]} />
    </View>
  );
}
