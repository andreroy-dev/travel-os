import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  FadeOutUp,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { PressableScale, spring, useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { radius, space, theme, tints, type, type Tint } from '@/components/tokens';
import { light, select } from '@/lib/haptics';

/** The big question and the line under it. */
export function Ask({ title, hint }: { title: string; hint?: string }) {
  useScheme();
  return (
    <View style={styles.ask}>
      <Text style={styles.askTitle} accessibilityRole="header">
        {title}
      </Text>
      {hint ? <Text style={styles.askHint}>{hint}</Text> : null}
    </View>
  );
}

/** A line that answers what the person just chose, so the app feels like it is listening. */
export function Reaction({ text }: { text: string | null }) {
  useScheme();
  const reduced = useReducedMotion();
  if (!text) return null;
  return (
    <Animated.View key={text} entering={reduced ? undefined : FadeInDown.springify().damping(16)} exiting={reduced ? undefined : FadeOutUp.duration(120)} style={styles.reaction}>
      <SymbolView name="sparkles" size={16} tintColor={theme.clayDeep} />
      <Text style={styles.reactionText}>{text}</Text>
    </Animated.View>
  );
}

export function OptionCard({
  icon,
  tint = 'teal',
  title,
  sub,
  selected,
  onPress,
}: {
  icon: SFSymbol;
  tint?: Tint;
  title: string;
  sub?: string;
  selected: boolean;
  onPress: () => void;
}) {
  useScheme();
  const [bg, fg] = tints[tint];
  return (
    <PressableScale
      onPress={() => {
        select();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={sub ? `${title}. ${sub}` : title}
      style={[styles.option, selected && styles.optionOn]}>
      <View style={[styles.optionIcon, { backgroundColor: bg }]}>
        <SymbolView name={icon} size={22} tintColor={fg} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.optionTitle}>{title}</Text>
        {sub ? <Text style={styles.optionSub}>{sub}</Text> : null}
      </View>
      <SymbolView name={selected ? 'checkmark.circle.fill' : 'circle'} size={22} tintColor={selected ? theme.moss : theme.outline} />
    </PressableScale>
  );
}

/** A tile with a picture and a name: the dream-destination grid. */
export function PhotoTile({ name, sub, color, icon, selected, onPress }: { name: string; sub: string; color: Tint; icon: SFSymbol; selected: boolean; onPress: () => void }) {
  useScheme();
  const [bg, fg] = tints[color];
  return (
    <PressableScale
      onPress={() => {
        select();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${name}, ${sub}`}
      style={[styles.tile, { backgroundColor: bg }, selected && styles.tileOn]}>
      <SymbolView name={icon} size={34} tintColor={fg} />
      <View>
        <Text style={[styles.tileName, { color: fg }]}>{name}</Text>
        <Text style={[styles.tileSub, { color: fg }]}>{sub}</Text>
      </View>
      {selected ? (
        <View style={styles.tileCheck}>
          <SymbolView name="checkmark" size={12} tintColor={theme.onAccent} />
        </View>
      ) : null}
    </PressableScale>
  );
}

/** A slider made of labelled stops: tapping a stop moves a bobbing thumb to it. */
export function StopSlider({ label, stops, value, onChange }: { label: string; stops: string[]; value: number; onChange: (index: number) => void }) {
  useScheme();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const step = width > 0 && stops.length > 1 ? (width - 28) / (stops.length - 1) : 0;
  useEffect(() => {
    x.value = withSpring(value * step, spring.select);
  }, [step, value, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const fill = useAnimatedStyle(() => ({ width: x.value + 14 }));
  return (
    <View style={styles.slider} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: stops[value] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(Math.max(0, Math.min(stops.length - 1, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
      <View style={styles.sliderHead}>
        <Text style={styles.sliderLabel}>{label}</Text>
        <Text style={styles.sliderValue}>{stops[value]}</Text>
      </View>
      <View style={styles.sliderTrack} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <View style={styles.sliderRail} />
        <Animated.View style={[styles.sliderFill, fill]} />
        {stops.map((_, i) => (
          <PressableScale key={i} onPress={() => { light(); onChange(i); }} style={[styles.sliderHit, { left: i * step - 8 }]}>
            <View style={[styles.sliderDot, i <= value && styles.sliderDotOn]} />
          </PressableScale>
        ))}
        <Animated.View pointerEvents="none" style={[styles.sliderThumb, thumb]} />
      </View>
      <View style={styles.sliderEnds}>
        <Text style={styles.sliderEnd}>{stops[0]}</Text>
        <Text style={styles.sliderEnd}>{stops[stops.length - 1]}</Text>
      </View>
    </View>
  );
}

/** A number stepper with a springy count. */
export function Counter({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  useScheme();
  const bump = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: bump.value }] }));
  function set(next: number) {
    if (next < min || next > max) return;
    light();
    bump.value = withSequence(withTiming(1.25, { duration: 90 }), withSpring(1, spring.pop));
    onChange(next);
  }
  return (
    <View style={styles.counter}>
      <Text style={styles.counterLabel}>{label}</Text>
      <View style={styles.counterRow}>
        <PressableScale onPress={() => set(value - 1)} accessibilityLabel={`Fewer, ${label}`} style={[styles.counterBtn, value <= min && { opacity: 0.35 }]}>
          <SymbolView name="minus" size={16} tintColor={theme.ink} />
        </PressableScale>
        <Animated.Text style={[styles.counterValue, style]}>{value}</Animated.Text>
        <PressableScale onPress={() => set(value + 1)} accessibilityLabel={`More, ${label}`} style={[styles.counterBtn, value >= max && { opacity: 0.35 }]}>
          <SymbolView name="plus" size={16} tintColor={theme.ink} />
        </PressableScale>
      </View>
    </View>
  );
}

/** The card that fills in as the person answers: the trip taking shape. */
export function TripCard({ lines }: { lines: { icon: SFSymbol; text: string }[] }) {
  useScheme();
  if (!lines.length) return null;
  return (
    <View style={styles.trip} accessibilityLabel="Your trip so far">
      <Text style={styles.tripHead}>YOUR TRIP SO FAR</Text>
      {lines.map((line) => (
        <Animated.View key={line.text} entering={FadeInDown.duration(260)} style={styles.tripLine}>
          <SymbolView name={line.icon} size={14} tintColor={theme.onHeroMuted} />
          <Text style={styles.tripText} numberOfLines={1}>
            {line.text}
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

export function Example({ children }: { children?: ReactNode }) {
  useScheme();
  return (
    <View style={styles.example}>
      <Text style={styles.exampleText}>{children ?? 'Example'}</Text>
    </View>
  );
}

const styles = createStyles(() => ({
  ask: { gap: space.sm, marginBottom: space.lg },
  askTitle: { ...type.title1, color: theme.ink, fontWeight: '800' },
  askHint: { ...type.body, color: theme.muted },
  reaction: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.coralSoft, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9, alignSelf: 'flex-start', marginTop: space.md },
  reactionText: { ...type.subhead, color: theme.clayDeep, fontWeight: '600', flexShrink: 1 },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: theme.surface, borderRadius: radius.card, borderWidth: 1.5, borderColor: theme.line, padding: space.lg, marginBottom: space.sm },
  optionOn: { borderColor: theme.moss, backgroundColor: theme.mossSoft },
  optionIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  optionTitle: { ...type.headline, color: theme.ink, fontWeight: '700' },
  optionSub: { ...type.footnote, color: theme.muted, marginTop: 2 },
  tile: { width: '48%', minHeight: 104, borderRadius: radius.card, padding: space.lg, justifyContent: 'space-between', borderWidth: 2, borderColor: 'transparent' },
  tileOn: { borderColor: theme.moss },
  tileName: { ...type.headline, fontWeight: '800' },
  tileSub: { ...type.caption, opacity: 0.8 },
  tileCheck: { position: 'absolute', top: 10, right: 10, width: 22, height: 22, borderRadius: 11, backgroundColor: theme.moss, alignItems: 'center', justifyContent: 'center' },
  slider: { backgroundColor: theme.surface, borderRadius: radius.card, borderWidth: 1, borderColor: theme.line, padding: space.lg, marginBottom: space.md },
  sliderHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: space.md },
  sliderLabel: { ...type.subhead, color: theme.muted, fontWeight: '600' },
  sliderValue: { ...type.headline, color: theme.moss, fontWeight: '800' },
  sliderTrack: { height: 28, justifyContent: 'center', marginHorizontal: 0 },
  sliderRail: { height: 6, borderRadius: 3, backgroundColor: theme.surfaceMuted },
  sliderFill: { position: 'absolute', left: 0, height: 6, borderRadius: 3, backgroundColor: theme.moss },
  sliderHit: { position: 'absolute', top: 0, width: 44, height: 28, marginLeft: -14, alignItems: 'center', justifyContent: 'center' },
  sliderDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.outline },
  sliderDotOn: { backgroundColor: theme.onAccent },
  sliderThumb: { position: 'absolute', left: 0, top: 0, width: 28, height: 28, borderRadius: 14, backgroundColor: theme.surface, borderWidth: 4, borderColor: theme.moss },
  sliderEnds: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  sliderEnd: { ...type.caption, color: theme.faint },
  counter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.surface, borderRadius: radius.card, borderWidth: 1, borderColor: theme.line, padding: space.lg, marginTop: space.sm },
  counterLabel: { ...type.headline, color: theme.ink, fontWeight: '700' },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  counterBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  counterValue: { ...type.title2, color: theme.ink, fontWeight: '800', minWidth: 28, textAlign: 'center' },
  trip: { backgroundColor: theme.hero, borderRadius: radius.card, padding: space.lg, gap: 6 },
  tripHead: { ...type.caption, color: theme.onHeroMuted, fontWeight: '800', letterSpacing: 1 },
  tripLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tripText: { ...type.subhead, color: theme.onHero, fontWeight: '600', flexShrink: 1 },
  example: { backgroundColor: theme.warningSoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  exampleText: { ...type.caption, color: theme.warning, fontWeight: '700' },
}));
