import { ReactNode, useEffect, useState } from 'react';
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

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Motion spec (K2): durations in ms and the four curves. */
export const duration = { instant: 100, quick: 160, base: 240, slow: 360, moment: 600, reduced: 120 } as const;
export const curve = {
  decelerate: Easing.bezier(0.2, 0.7, 0.2, 1),
  accelerate: Easing.bezier(0.4, 0, 1, 1),
  standard: Easing.bezier(0.3, 0, 0.2, 1),
  pop: Easing.bezier(0.34, 1.56, 0.64, 1),
};

const springIn = { damping: 16, stiffness: 380, mass: 0.4 };
const springOut = { damping: 14, stiffness: 240, mass: 0.45 };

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
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => {
        scale.value = reduced ? 1 : withSpring(0.97, springIn);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, springOut);
      }}
      style={[style, animated]}>
      {children}
    </AnimatedPressable>
  );
}

export function Appear({ children, index = 0 }: { children: ReactNode; index?: number }) {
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
    <View style={{ height, borderRadius: 18, backgroundColor: '#e4ece7', overflow: 'hidden' }}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            top: 0,
            bottom: 0,
            width: '50%',
            backgroundColor: 'rgba(255,255,255,0.75)',
          },
          shine,
        ]}
      />
    </View>
  );
}

export function SkeletonList({ count = 3 }: { count?: number }) {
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
  const reduced = useReducedMotion();
  const shared = !reduced && tag && Platform.OS !== 'web' ? tag : undefined;
  return (
    <Animated.Text sharedTransitionTag={shared} style={style}>
      {children}
    </Animated.Text>
  );
}

export function ShakeNote({ message }: { message: string }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const opacity = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    opacity.value = withTiming(1, { duration: duration.quick });
    if (reduced) return;
    x.value = withSequence(withTiming(-7, { duration: 45 }), withSpring(0, { damping: 8, stiffness: 280 }));
  }, [message, opacity, reduced, x]);
  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: x.value }],
  }));
  return (
    <Animated.Text style={[{ color: '#B8391A', fontSize: 14, lineHeight: 20 }, animated]}>{message}</Animated.Text>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Appear>
      <View style={{ backgroundColor: '#e7f3ee', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 }}>
        <Text style={{ color: '#0c5c48', fontWeight: '700' }}>{message}</Text>
      </View>
    </Appear>
  );
}

/** Vote tally bar (K2): grows with the standard curve; the leader is coral, the rest teal. */
export function TallyBar({ fraction, leading }: { fraction: number; leading: boolean }) {
  const reduced = useReducedMotion();
  const width = useSharedValue(0);
  const lead = useSharedValue(leading ? 1 : 0);
  useEffect(() => {
    const ms = reduced ? duration.reduced : duration.base;
    width.value = withTiming(Math.max(0, Math.min(fraction, 1)), { duration: ms, easing: curve.standard });
    lead.value = withTiming(leading ? 1 : 0, { duration: ms });
  }, [fraction, leading, reduced, width, lead]);
  const fill = useAnimatedStyle(() => ({
    width: `${width.value * 100}%`,
    backgroundColor: lead.value > 0.5 ? '#FF8A65' : '#176B61',
  }));
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: '#E3E3D6', overflow: 'hidden' }}>
      <Animated.View style={[{ height: 6, borderRadius: 3 }, fill]} />
    </View>
  );
}
