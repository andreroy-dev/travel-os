import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, type LayoutChangeEvent, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutUp,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SymbolView, type SFSymbol } from 'expo-symbols';

import { PressableScale, curve, duration, spring, useReducedMotion } from '@/components/motion';
import { radius, theme } from '@/components/tokens';
import { createStyles, useScheme } from '@/components/theme';
import { select } from '@/lib/haptics';

/** True at the largest Dynamic Type sizes: layouts stack and footers stop being sticky. */
export function useBigText() {
  return useWindowDimensions().fontScale >= 1.6;
}

/**
 * The paywall's own entrance: the scrim deepens over the screen you came from while the panel
 * rises on the sheet spring. `leave` plays it backwards before navigating away.
 */
export function useRiseIn() {
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const dim = useSharedValue(0);
  const y = useSharedValue(reduced ? 0 : Math.min(140, height * 0.16));
  const fade = useSharedValue(0);
  useEffect(() => {
    dim.value = withTiming(1, { duration: reduced ? duration.reduced : duration.slow });
    fade.value = withTiming(1, { duration: reduced ? duration.reduced : duration.base, easing: curve.decelerate });
    if (!reduced) y.value = withSpring(0, spring.sheet);
  }, [dim, fade, reduced, y]);
  const scrim = useAnimatedStyle(() => ({ opacity: dim.value }));
  const panel = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateY: y.value }] }));
  const leave = (then: () => void) => {
    const ms = reduced ? duration.reduced : 200;
    fade.value = withTiming(0, { duration: ms, easing: curve.accelerate });
    dim.value = withTiming(0, { duration: ms });
    if (!reduced) y.value = withTiming(60, { duration: ms, easing: curve.accelerate });
    setTimeout(then, ms);
  };
  return { scrim, panel, leave };
}

/** The icon that greets you on the paywall: it pops in and sends one soft ring outwards. */
export function ArrivalBadge({ icon, tone = 'moss', size = 64 }: { icon: SFSymbol; tone?: 'moss' | 'clay'; size?: number }) {
  useScheme();
  const reduced = useReducedMotion();
  const scale = useSharedValue(reduced ? 1 : 0.55);
  const ring = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    scale.value = withDelay(90, withSpring(1, spring.pop));
    ring.value = withDelay(220, withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }));
  }, [reduced, ring, scale]);
  const badge = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const halo = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - ring.value), transform: [{ scale: 1 + ring.value * 0.7 }] }));
  const bg = tone === 'moss' ? theme.mossSoft : theme.clayBg;
  const fg = tone === 'moss' ? theme.moss : theme.clayDeep;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, borderWidth: 2, borderColor: fg }, halo]} />
      <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, badge]}>
        <SymbolView name={icon} size={size * 0.44} tintColor={fg} />
      </Animated.View>
    </View>
  );
}

/** Small context chip ("You've used this month's 3 free drafts"). */
export function ContextChip({ icon, label }: { icon: SFSymbol; label: string }) {
  useScheme();
  return (
    <View style={parts.chip} accessibilityRole="text">
      <SymbolView name={icon} size={14} tintColor={theme.moss} />
      <Text style={parts.chipText}>{label}</Text>
    </View>
  );
}

/** Two-option segmented control whose thumb slides between options on the select spring. */
export function SlideSegment<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  useScheme();
  const big = useBigText();
  const reduced = useReducedMotion();
  const [w, setW] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useSharedValue(0);
  const seg = w / options.length;
  useEffect(() => {
    x.value = reduced || !seg ? index * seg : withSpring(index * seg, spring.select);
  }, [index, reduced, seg, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  if (big) {
    return (
      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        {options.map((o) => (
          <PressableScale key={o.value} accessibilityRole="radio" accessibilityState={{ checked: o.value === value }} onPress={() => onChange(o.value)} style={[parts.stackOption, o.value === value && parts.stackOn]}>
            <Text style={[parts.segText, o.value === value && parts.segTextOn]}>{o.label}</Text>
          </PressableScale>
        ))}
      </View>
    );
  }
  return (
    <View style={parts.segment} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width - 8)} accessibilityRole="radiogroup">
      {seg ? <Animated.View style={[parts.thumb, { width: seg }, thumb]} /> : null}
      {options.map((o) => (
        <Pressable
          key={o.value}
          accessibilityRole="radio"
          accessibilityState={{ checked: o.value === value }}
          onPress={() => {
            if (o.value !== value) select();
            onChange(o.value);
          }}
          style={parts.segOption}>
          <Text style={[parts.segText, o.value === value && parts.segTextOn]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A selectable price card: the border warms to moss and the radio dot springs in. */
export function ChoiceCard({
  selected,
  onPress,
  title,
  badge,
  line,
  sub,
  label,
  compact,
}: {
  selected: boolean;
  onPress: () => void;
  title: string;
  badge?: string | null;
  line: string;
  sub?: string | null;
  label: string;
  compact?: boolean;
}) {
  useScheme();
  const reduced = useReducedMotion();
  const on = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    on.value = reduced ? (selected ? 1 : 0) : withTiming(selected ? 1 : 0, { duration: duration.quick, easing: curve.standard });
  }, [on, reduced, selected]);
  const lineOff = theme.line;
  const lineOn = theme.moss;
  const cardOff = theme.card;
  const cardOn = theme.mossSoft;
  const frame = useAnimatedStyle(() => ({
    borderColor: interpolateColor(on.value, [0, 1], [lineOff, lineOn]),
    backgroundColor: interpolateColor(on.value, [0, 1], [cardOff, cardOn]),
  }));
  const dot = useAnimatedStyle(() => ({ transform: [{ scale: on.value }], opacity: on.value }));
  return (
    <PressableScale
      onPress={() => {
        if (!selected) select();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}>
      <Animated.View style={[parts.card, compact && parts.cardCompact, frame]}>
        <View style={[parts.radio, selected && { borderColor: theme.moss }]}>
          <Animated.View style={[parts.radioDot, dot]} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={parts.cardTitle}>{title}</Text>
            {badge ? (
              <Animated.View entering={reduced ? FadeIn : FadeIn.springify().dampingRatio(0.6)} style={parts.save}>
                <Text style={parts.saveText}>{badge}</Text>
              </Animated.View>
            ) : null}
          </View>
          <Text style={parts.cardLine}>{line}</Text>
          {sub ? <Text style={parts.cardSub}>{sub}</Text> : null}
        </View>
      </Animated.View>
    </PressableScale>
  );
}

/** The paywall's primary button: its label cross-fades when the choice changes. */
export function CtaButton({ label, onPress, busy, busyLabel, disabled }: { label: string; onPress: () => void; busy?: boolean; busyLabel?: string; disabled?: boolean }) {
  useScheme();
  const reduced = useReducedMotion();
  const shown = busy ? busyLabel ?? label : label;
  return (
    <PressableScale onPress={onPress} disabled={disabled || busy} accessibilityLabel={shown} style={[parts.cta, (disabled || busy) && { opacity: 0.85 }]}>
      <View style={parts.ctaInner}>
        {busy ? <ActivityIndicator color={theme.onAccent} /> : null}
        <Animated.Text
          key={shown}
          entering={reduced ? FadeIn.duration(duration.reduced) : FadeInDown.duration(duration.quick)}
          exiting={reduced ? FadeOut.duration(duration.reduced) : FadeOutUp.duration(duration.instant)}
          style={parts.ctaText}>
          {shown}
        </Animated.Text>
      </View>
    </PressableScale>
  );
}

/** A benefit row: icon, title and the free comparison underneath. */
export function Benefit({ icon, title, body }: { icon: SFSymbol; title: string; body?: string }) {
  useScheme();
  return (
    <View style={parts.benefit}>
      <View style={parts.benefitIcon}>
        <SymbolView name={icon} size={18} tintColor={theme.moss} />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={parts.benefitTitle}>{title}</Text>
        {body ? <Text style={parts.cardSub}>{body}</Text> : null}
      </View>
    </View>
  );
}

/** Usage meter: the fill grows in, moss below 80%, amber from 80%, red from 95%. */
export function UsageMeter({ label, used, limit, text, delay = 0 }: { label: string; used: number; limit: number | null; text: string; delay?: number }) {
  useScheme();
  const reduced = useReducedMotion();
  const fraction = limit ? Math.min(1, used / limit) : 0;
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = reduced ? fraction : withDelay(delay, withTiming(fraction, { duration: duration.moment, easing: curve.decelerate }));
  }, [delay, fraction, reduced, w]);
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  const color = fraction >= 0.95 ? theme.danger : fraction >= 0.8 ? theme.warning : theme.moss;
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={`${label}, ${text}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <Text style={parts.meterLabel}>{label}</Text>
        <Text style={[parts.cardSub, fraction >= 0.8 && { color }]}>{text}</Text>
      </View>
      {limit ? (
        <View style={parts.track}>
          <Animated.View style={[parts.fill, { backgroundColor: color }, fill]} />
        </View>
      ) : null}
    </View>
  );
}

/** A divider with a small caps label ("FOR THIS TRIP ONLY"). */
export function Divider({ label }: { label: string }) {
  useScheme();
  return (
    <View style={parts.divider}>
      <View style={parts.rule} />
      <Text style={parts.dividerText}>{label}</Text>
      <View style={parts.rule} />
    </View>
  );
}

/** A gentle shimmer while store prices load. Static under Reduce Motion. */
export function PriceShimmer({ rows = 2 }: { rows?: number }) {
  useScheme();
  const reduced = useReducedMotion();
  const o = useSharedValue(0.55);
  useEffect(() => {
    if (!reduced) o.value = withRepeat(withSequence(withTiming(1, { duration: 650 }), withTiming(0.55, { duration: 650 })), -1);
  }, [o, reduced]);
  const pulse = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <View style={{ gap: 10 }} accessibilityLabel="Getting prices" accessibilityRole="progressbar">
      {Array.from({ length: rows }).map((_, i) => (
        <Animated.View key={i} style={[parts.shimmer, pulse]} />
      ))}
      <Text style={[parts.cardSub, { textAlign: 'center' }]}>Getting prices…</Text>
    </View>
  );
}

export function Section({ children }: { children: ReactNode }) {
  return <View style={{ gap: 10 }}>{children}</View>;
}

export const parts = createStyles(() => ({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: theme.mossSoft,
    maxWidth: '100%',
  },
  chipText: { color: theme.moss, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  segment: { flexDirection: 'row', backgroundColor: theme.segmentTrack, borderRadius: radius.pill, padding: 4, minHeight: 48 },
  thumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: radius.pill,
    backgroundColor: theme.card,
    shadowColor: theme.shadow,
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segOption: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, minHeight: 40 },
  segText: { color: theme.muted, fontWeight: '600', fontSize: 15, textAlign: 'center' },
  segTextOn: { color: theme.ink, fontWeight: '800' },
  stackOption: { padding: 14, borderRadius: radius.row, borderWidth: 1.5, borderColor: theme.line, backgroundColor: theme.card },
  stackOn: { borderColor: theme.moss, backgroundColor: theme.mossSoft },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: radius.card, borderWidth: 1.5, minHeight: 72 },
  cardCompact: { padding: 12, minHeight: 56 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: theme.outline, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: theme.moss },
  cardTitle: { color: theme.ink, fontSize: 17, fontWeight: '800' },
  cardLine: { color: theme.ink, fontSize: 15, fontWeight: '600' },
  cardSub: { color: theme.muted, fontSize: 14 },
  save: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: theme.moss },
  saveText: { color: theme.onAccent, fontSize: 12, fontWeight: '800' },
  cta: { minHeight: 54, borderRadius: radius.pill, backgroundColor: theme.moss, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  ctaInner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ctaText: { color: theme.onAccent, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  benefit: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  benefitIcon: { width: 36, height: 36, borderRadius: radius.icon, backgroundColor: theme.mossSoft, alignItems: 'center', justifyContent: 'center' },
  benefitTitle: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  meterLabel: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  track: { height: 8, borderRadius: 4, backgroundColor: theme.trackOff, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: theme.outline },
  dividerText: { color: theme.faint, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  shimmer: { height: 72, borderRadius: radius.card, backgroundColor: theme.surfaceMuted },
}));
