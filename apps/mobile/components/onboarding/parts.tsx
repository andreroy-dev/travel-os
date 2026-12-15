import { Image } from 'expo-image';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useState, type ReactNode } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import { curve, duration, PressableScale, spring, useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { elevation, radius, space, theme, tints, type, type Tint } from '@/components/tokens';
import { money, type Listing } from '@/lib/discover';
import { light, select } from '@/lib/haptics';

/** Brings a piece of a step in after the one before it. `index` sets its place in the queue. */
export function Rise({ index = 0, style, children }: { index?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const reduced = useReducedMotion();
  const entering = reduced
    ? FadeIn.duration(duration.reduced)
    : FadeInDown.duration(duration.slow)
        .easing(curve.decelerate)
        .delay(Math.min(index, 8) * 45)
        .withInitialValues({ opacity: 0, transform: [{ translateY: 14 }] });
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

/** The question and the line under it. Once the person answers, the reply takes the place of the hint. */
export function Ask({ title, hint, reply }: { title: string; hint?: string; reply?: string | null }) {
  useScheme();
  const line = reply || hint;
  return (
    <View style={styles.ask}>
      <Text style={styles.askTitle} accessibilityRole="header">
        {title}
      </Text>
      {line ? (
        <View style={styles.askLine} accessibilityLiveRegion="polite">
          <Animated.Text key={line} entering={FadeIn.duration(duration.base).delay(60)} exiting={FadeOut.duration(duration.instant)} style={[styles.askHint, reply ? styles.askReply : null]}>
            {line}
          </Animated.Text>
        </View>
      ) : null}
    </View>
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
  const fg = tints[tint][1];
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
      <View style={styles.optionIcon}>
        <SymbolView name={icon} size={24} tintColor={selected ? theme.moss : fg} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.optionTitle}>{title}</Text>
        {sub ? <Text style={styles.optionSub}>{sub}</Text> : null}
      </View>
      <Check on={selected} />
    </PressableScale>
  );
}

/** An empty ring that fills with a tick. */
function Check({ on }: { on: boolean }) {
  return (
    <View style={styles.check}>
      {on ? (
        <Animated.View entering={ZoomIn.duration(duration.base)} exiting={FadeOut.duration(duration.instant)}>
          <SymbolView name="checkmark.circle.fill" size={22} tintColor={theme.moss} />
        </Animated.View>
      ) : (
        <View style={styles.checkRing} />
      )}
    </View>
  );
}

/** One place on offer: its name, what it is known for and a small symbol. */
export function PlaceTile({ name, sub, color, icon, selected, onPress }: { name: string; sub: string; color: Tint; icon: SFSymbol; selected: boolean; onPress: () => void }) {
  useScheme();
  const fg = tints[color][1];
  return (
    <PressableScale
      onPress={() => {
        select();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${name}, ${sub}`}
      style={[styles.tile, selected && styles.tileOn]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.tileName, selected && { color: theme.onHero }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.tileSub, selected && { color: theme.onHeroMuted }]} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <SymbolView name={selected ? 'checkmark' : icon} size={selected ? 16 : 20} tintColor={selected ? theme.onHero : fg} />
    </PressableScale>
  );
}

/** A slider made of labelled stops: tapping a stop moves the thumb to it. */
export function StopSlider({ label, stops, value, onChange }: { label: string; stops: string[]; value: number; onChange: (index: number) => void }) {
  useScheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const from = useSharedValue(0);
  const over = useSharedValue(value);
  // The stop under the thumb while it is being dragged. The answer is only saved on release.
  const [dragging, setDragging] = useState<number | null>(null);
  const shown = dragging ?? value;
  const step = width > 0 && stops.length > 1 ? (width - 28) / (stops.length - 1) : 0;
  useEffect(() => {
    x.value = reduced ? value * step : withSpring(value * step, spring.select);
  }, [step, value, x, reduced]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const fill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value + 14 - width }] }));
  const last = stops.length - 1;
  function hover(index: number) {
    select();
    setDragging(index);
  }
  function drop(index: number) {
    setDragging(null);
    if (index !== value) onChange(index);
  }
  const drag = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onActivate: () => {
      'worklet';
      from.value = x.value;
      over.value = value;
    },
    onUpdate: (event) => {
      'worklet';
      if (step === 0) return;
      x.value = Math.max(0, Math.min(last * step, from.value + event.translationX));
      const index = Math.round(x.value / step);
      if (index !== over.value) {
        over.value = index;
        runOnJS(hover)(index);
      }
    },
    onDeactivate: () => {
      'worklet';
      x.value = reduced ? over.value * step : withSpring(over.value * step, spring.select);
      runOnJS(drop)(over.value);
    },
  });
  return (
    <View style={styles.slider} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: stops[value] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(Math.max(0, Math.min(stops.length - 1, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
      <View style={styles.sliderHead}>
        <Text style={styles.sliderLabel}>{label}</Text>
        <Animated.Text key={stops[shown]} entering={FadeIn.duration(duration.base)} style={styles.sliderValue}>
          {stops[shown]}
        </Animated.Text>
      </View>
      <GestureDetector gesture={drag}>
        <View style={styles.sliderTrack} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          <View style={styles.sliderRail}>{width > 0 ? <Animated.View style={[styles.sliderFill, fill]} /> : null}</View>
          {stops.map((_, i) => (
            <PressableScale key={i} onPress={() => { light(); onChange(i); }} style={[styles.sliderHit, { left: i * step - 8 }]}>
              <View style={[styles.sliderDot, i <= shown && styles.sliderDotOn]} />
            </PressableScale>
          ))}
          <Animated.View pointerEvents="none" style={[styles.sliderThumb, thumb]} />
        </View>
      </GestureDetector>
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
  const reduced = useReducedMotion();
  const bump = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: bump.value }] }));
  function set(next: number) {
    if (next < min || next > max) return;
    light();
    if (!reduced) bump.value = withSequence(withTiming(1.15, { duration: 90 }), withSpring(1, spring.press));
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

/** One line of the list shown while the trip is built: waiting, working, then ticked off. */
export function BuildStep({ text, state }: { text: string; state: 'waiting' | 'active' | 'done' }) {
  useScheme();
  return (
    <View style={styles.build} accessible accessibilityLabel={`${text}, ${state === 'done' ? 'done' : state === 'active' ? 'in progress' : 'waiting'}`}>
      <View style={styles.check}>
        {state === 'done' ? (
          <Animated.View entering={ZoomIn.duration(duration.base)}>
            <SymbolView name="checkmark.circle.fill" size={22} tintColor={theme.moss} />
          </Animated.View>
        ) : state === 'active' ? (
          <Spinner />
        ) : (
          <View style={styles.checkRing} />
        )}
      </View>
      <Text style={[styles.buildText, state === 'waiting' && { color: theme.muted, fontWeight: '500' }]}>{text}</Text>
    </View>
  );
}

function Spinner() {
  const reduced = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    turn.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(turn);
  }, [reduced, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }));
  return <Animated.View style={[styles.spinner, style]} />;
}

/** How a reminder will look: a banner that drops in from the map. */
export function AlertPreview({ place }: { place: string }) {
  useScheme();
  const reduced = useReducedMotion();
  const entering = reduced ? FadeIn.duration(duration.reduced) : FadeInUp.duration(duration.moment).easing(curve.decelerate).delay(500).withInitialValues({ opacity: 0, transform: [{ translateY: -56 }] });
  return (
    <View style={{ gap: space.md }}>
      <Animated.View entering={entering} style={styles.alert} accessible accessibilityLabel={`Example reminder. Your trip to ${place} is coming up.`}>
        <View style={styles.alertIcon}>
          <SymbolView name="airplane.departure" size={20} tintColor={theme.onHero} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.alertTitle}>Your trip to {place} is coming up</Text>
          <Text style={styles.alertText}>Open your plan to check the details.</Text>
        </View>
      </Animated.View>
      <Text style={styles.alertCaption}>An example of a reminder</Text>
    </View>
  );
}

/** A plain line for when live information is missing. */
export function Note({ children }: { children: ReactNode }) {
  useScheme();
  return <Text style={styles.note}>{children}</Text>;
}

/** A small stay option: a thumbnail, the name and the price a night. Deliberately compact, it is a suggestion. */
export function StayCard({ stay, nights }: { stay: Listing; nights: number }) {
  useScheme();
  const photo = stay.images?.[0];
  const price = stay.price_amount ? Number(stay.price_amount) : null;
  // Stay prices are a night rate or the whole stay depending on the provider.
  const perNight = price == null ? null : stay.price_basis === 'total' ? price / Math.max(1, nights) : price;
  return (
    <View style={styles.stay}>
      {photo ? <Image source={{ uri: photo }} style={styles.stayPhoto} contentFit="cover" /> : (
        <View style={[styles.stayPhoto, styles.stayBlank]}><SymbolView name="bed.double.fill" size={20} tintColor={theme.moss} /></View>
      )}
      <View style={styles.stayText}>
        <Text style={styles.tileName} numberOfLines={1}>{stay.name}</Text>
        <Text style={styles.tileSub} numberOfLines={1}>
          {perNight != null ? `${money(perNight, stay.price_currency)} a night` : 'Price on request'}{stay.rating ? `  ·  ${stay.rating.toFixed(1)} rating` : ''}
        </Text>
      </View>
    </View>
  );
}

/** One thing to do. Only activities get a tile like this, meals stay plain lines. */
export function ActivityTile({ title, listing }: { title: string; listing: Record<string, unknown> }) {
  useScheme();
  const images = listing.images as string[] | undefined;
  const photo = images?.[0];
  const rating = typeof listing.rating === 'number' ? listing.rating : null;
  return (
    <View style={styles.activity}>
      {photo ? <Image source={{ uri: photo }} style={styles.activityPhoto} contentFit="cover" /> : (
        <View style={[styles.activityPhoto, styles.stayBlank]}><SymbolView name="figure.walk" size={18} tintColor={theme.clay} /></View>
      )}
      <View style={styles.stayText}>
        <Text style={styles.tileName} numberOfLines={2}>{title}</Text>
        {rating ? <Text style={styles.tileSub}>{rating.toFixed(1)} rating</Text> : null}
      </View>
    </View>
  );
}

/** A flight: route, times and price, in a card that looks different from a stay or an activity. */
export function FlightTile({ flight }: { flight: Listing }) {
  useScheme();
  const when = flight.start_at ? new Date(flight.start_at) : null;
  return (
    <View style={styles.flight}>
      <SymbolView name="airplane" size={18} tintColor={theme.onAccent} />
      <View style={styles.stayText}>
        <Text style={styles.flightName} numberOfLines={1}>{flight.name}</Text>
        {when ? <Text style={styles.flightSub}>{when.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}{flight.stops === 0 ? '  ·  Direct' : ''}</Text> : null}
      </View>
      <Text style={styles.flightPrice}>{flight.price_amount ? money(Number(flight.price_amount), flight.price_currency) : 'See price'}</Text>
    </View>
  );
}

const styles = createStyles(() => ({
  ask: { gap: space.sm, marginBottom: space.lg },
  askTitle: { ...type.title1, color: theme.ink, fontWeight: '800' },
  askLine: { minHeight: 44 },
  askHint: { ...type.callout, color: theme.muted },
  askReply: { color: theme.moss, fontWeight: '600' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 68, backgroundColor: theme.surface, borderRadius: radius.row, borderWidth: 1.5, borderColor: theme.line, paddingHorizontal: space.lg, paddingVertical: space.md, marginBottom: space.sm },
  optionOn: { borderColor: theme.moss, backgroundColor: theme.mossSoft },
  optionIcon: { width: 32, alignItems: 'center' },
  optionTitle: { ...type.headline, color: theme.ink, fontWeight: '700' },
  optionSub: { ...type.footnote, color: theme.muted, marginTop: 2 },
  check: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  checkRing: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: theme.outline },
  tile: { width: '100%', minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.row, paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line },
  tileOn: { backgroundColor: theme.heroStrong, borderColor: theme.heroStrong },
  tileName: { ...type.headline, color: theme.ink, fontWeight: '700' },
  tileSub: { ...type.footnote, color: theme.muted },
  stay: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, marginBottom: space.sm, borderRadius: radius.row, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line },
  stayPhoto: { width: 52, height: 52, borderRadius: radius.row - 4 },
  stayBlank: { alignItems: 'center', justifyContent: 'center', backgroundColor: theme.mossSoft },
  stayText: { flex: 1, gap: 2 },
  activity: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.card, backgroundColor: theme.elevated, borderWidth: 1, borderColor: theme.line, ...elevation.card },
  activityPhoto: { width: 64, height: 64, borderRadius: radius.row },
  flight: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, marginBottom: space.sm, borderRadius: radius.card, backgroundColor: theme.moss },
  flightName: { ...type.headline, color: theme.onAccent, fontWeight: '700' },
  flightSub: { ...type.footnote, color: theme.onAccent, opacity: 0.8 },
  flightPrice: { ...type.headline, color: theme.onAccent, fontWeight: '800', fontVariant: ['tabular-nums'] },
  slider: { paddingBottom: space.lg, marginBottom: space.lg, borderBottomWidth: 1, borderBottomColor: theme.line },
  sliderHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: space.xs },
  sliderLabel: { ...type.subhead, color: theme.muted, fontWeight: '600' },
  sliderValue: { ...type.title3, color: theme.ink, fontWeight: '800' },
  sliderTrack: { height: 44, justifyContent: 'center' },
  sliderRail: { height: 6, borderRadius: 3, backgroundColor: theme.trackOff, overflow: 'hidden' },
  sliderFill: { position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, backgroundColor: theme.moss },
  sliderHit: { position: 'absolute', top: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sliderDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: theme.muted },
  sliderDotOn: { backgroundColor: theme.onAccent },
  sliderThumb: { position: 'absolute', left: 0, top: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: theme.surface, borderWidth: 4, borderColor: theme.moss },
  sliderEnds: { flexDirection: 'row', justifyContent: 'space-between' },
  sliderEnd: { ...type.footnote, color: theme.muted },
  counter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.md },
  counterLabel: { ...type.headline, color: theme.ink, fontWeight: '700', flexShrink: 1 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  counterBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  counterValue: { ...type.title2, color: theme.ink, fontWeight: '800', minWidth: 32, textAlign: 'center' },
  build: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, paddingVertical: space.xs },
  buildText: { ...type.callout, color: theme.ink, fontWeight: '600', flex: 1 },
  spinner: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: theme.clay, borderTopColor: 'transparent' },
  alert: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: theme.elevated, borderRadius: radius.card, padding: space.lg, borderWidth: 1, borderColor: theme.line, ...elevation.card },
  alertIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: theme.hero, alignItems: 'center', justifyContent: 'center' },
  alertTitle: { ...type.subhead, color: theme.ink, fontWeight: '700' },
  alertText: { ...type.subhead, color: theme.muted },
  alertCaption: { ...type.footnote, color: theme.muted, textAlign: 'center' },
  note: { ...type.subhead, color: theme.muted },
}));
