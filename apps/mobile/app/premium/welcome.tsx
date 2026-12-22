import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SymbolView, type SFSymbol } from 'expo-symbols';

import { Appear, spring, useReducedMotion } from '@/components/motion';
import { Benefit, ContextChip, CtaButton, useRiseIn } from '@/components/paywall/parts';
import { theme } from '@/components/tokens';
import { createStyles, useScheme } from '@/components/theme';
import { goBack } from '@/lib/nav';
import { PASS_TIERS, dropContinuation, takeContinuation, type PassTier, type Trigger } from '@/lib/paywall';

type Params = { kind?: 'keeper' | 'premium' | 'pass'; tier?: PassTier; trip?: string; tripName?: string; trigger?: Trigger; pending?: string; confirming?: string };

type Copy = { chip: string; headline: string; body: string; benefits: [SFSymbol, string][]; button: string };

function copyFor(p: Params): Copy {
  const trip = p.tripName || 'your trip';
  if (p.kind === 'pass') {
    const t = PASS_TIERS.find((x) => x.tier === p.tier) ?? PASS_TIERS[1];
    const until = new Date(Date.now() + t.days * 86400000).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
    const waiting = Number(p.pending) || 0;
    return {
      chip: `${t.label} pass · ${trip}`,
      headline: `Everyone on ${trip} now has ${t.storage} and the full film`,
      body: `The pass lasts until ${until}, then ends on its own.${waiting ? ` The ${waiting} photo${waiting === 1 ? '' : 's'} that were waiting carry on uploading.` : ''}`,
      benefits: [
        ['photo.on.rectangle', `${t.storage} shared by everyone on the trip`],
        ['video', 'Videos up to 1 GB'],
        ['film', 'The full film, no watermark'],
      ],
      button: p.trigger === 'film' ? 'Watch the full film' : 'Back to sharing photos',
    };
  }
  const name = p.kind === 'keeper' ? 'Memory Keeper' : 'Premium';
  if (p.trigger === 'drafts') {
    return {
      chip: `${name} is on`,
      headline: 'Your draft carries on',
      body: p.tripName ? `We're building your ${p.tripName} itinerary now.` : "We're building your itinerary now.",
      benefits: [
        ['list.bullet.rectangle', 'Unlimited itinerary drafts'],
        ['sparkles', '150 AI messages a day'],
        ['suitcase', 'Unlimited active trips'],
      ],
      button: 'Back to my itinerary',
    };
  }
  if (p.trigger === 'film') {
    return {
      chip: `${name} is on`,
      headline: 'The full film is yours',
      body: 'No watermark, and a "my trip" cut for each of you.',
      benefits: [
        ['film', 'The full trip film'],
        ['person.2', 'A personal cut for every traveller'],
        ['photo.on.rectangle', p.kind === 'keeper' ? '75 GB, kept after the trip ends' : '100 GB of photos'],
      ],
      button: 'Watch the full film',
    };
  }
  const back =
    p.trigger === 'ai_daily' || p.trigger === 'ai_monthly'
      ? 'Back to the chat'
      : p.trigger === 'trips'
        ? 'Start my new trip'
        : p.trigger === 'storage' || p.trigger === 'video'
          ? 'Back to sharing photos'
          : 'Back to my trip';
  return p.kind === 'keeper'
    ? {
        chip: 'Memory Keeper is on',
        headline: 'Every photo, kept',
        body: 'Your photos and films stay in original quality, long after the trip ends.',
        benefits: [
          ['photo.on.rectangle', '75 GB of original-quality photos'],
          ['video', 'Videos up to 2 GB'],
          ['film', 'Full trip films and personal cuts'],
        ],
        button: back,
      }
    : {
        chip: 'Premium is on',
        headline: 'Plan without counting',
        body: 'Your limits are lifted. Nothing changes in how your data is handled.',
        benefits: [
          ['list.bullet.rectangle', 'Unlimited itinerary drafts'],
          ['sparkles', '150 AI messages a day'],
          ['suitcase', 'Unlimited active trips'],
          ['photo.on.rectangle', '100 GB of photos, videos up to 5 GB'],
        ],
        button: back,
      };
}

/** Paid, but our server hasn't heard from the store yet, so don't claim it is on. */
function confirmingCopy(p: Params): Copy {
  const copy = copyFor(p);
  const name = p.kind === 'pass' ? copy.chip : p.kind === 'keeper' ? 'Memory Keeper' : 'Premium';
  return {
    ...copy,
    chip: name,
    button: 'Got it',
    headline: 'Thanks, your purchase went through',
    body: "We're still confirming it with the store. It unlocks on its own, usually within a few minutes, and you don't need to buy it again.",
  };
}

const BURST = 10;

/** The check: the disc swells, the tick pops a beat later, and a ring of dots flies outwards. */
function Celebration() {
  useScheme();
  const reduced = useReducedMotion();
  const disc = useSharedValue(reduced ? 1 : 0);
  const tick = useSharedValue(reduced ? 1 : 0);
  const burst = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    disc.value = withSpring(1, spring.pop);
    tick.value = withDelay(180, withSpring(1, { duration: 380, dampingRatio: 0.5 }));
    burst.value = withDelay(140, withTiming(1, { duration: 800, easing: Easing.out(Easing.cubic) }));
  }, [burst, disc, reduced, tick]);
  const discStyle = useAnimatedStyle(() => ({ transform: [{ scale: disc.value }] }));
  const tickStyle = useAnimatedStyle(() => ({ opacity: tick.value, transform: [{ scale: 0.4 + tick.value * 0.6 }, { rotate: `${(1 - tick.value) * -25}deg` }] }));
  const colors = [theme.moss, theme.mint, theme.coral, theme.clay];
  return (
    <View style={styles.celebrate} importantForAccessibility="no-hide-descendants">
      {!reduced &&
        Array.from({ length: BURST }).map((_, i) => <Dot key={i} index={i} progress={burst} color={colors[i % colors.length]} />)}
      <Animated.View style={[styles.disc, discStyle]}>
        <Animated.View style={tickStyle}>
          <SymbolView name="checkmark" size={40} weight="bold" tintColor={theme.onAccent} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function Dot({ index, progress, color }: { index: number; progress: ReturnType<typeof useSharedValue<number>>; color: string }) {
  const angle = (index / BURST) * Math.PI * 2;
  const reach = 70 + (index % 3) * 10;
  const style = useAnimatedStyle(() => ({
    opacity: progress.value < 0.05 ? 0 : 1 - progress.value,
    transform: [
      { translateX: Math.cos(angle) * reach * progress.value },
      { translateY: Math.sin(angle) * reach * progress.value },
      { scale: 1 - progress.value * 0.5 },
    ],
  }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

/** Wireframe C: what you got, then one button straight back to where you were. */
export default function WelcomeScreen() {
  useScheme();
  const router = useRouter();
  const params = useLocalSearchParams<Params>();
  const insets = useSafeAreaInsets();
  const { scrim, panel, leave } = useRiseIn();
  const confirming = params.confirming === '1';
  const copy = confirming ? confirmingCopy(params) : copyFor(params);

  const back = () => {
    // Not unlocked yet, so retrying the original action would only hit the limit again.
    const then = confirming ? null : takeContinuation();
    if (confirming) dropContinuation();
    leave(() => {
      if (router.canGoBack()) goBack();
      then?.();
    });
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => sub.remove();
  });

  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }, scrim]} />
      <Animated.View style={[styles.panel, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }, panel]}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Celebration />
          <Appear index={2}>
            <ContextChip icon="checkmark.seal" label={copy.chip} />
          </Appear>
          <Appear index={3}>
            <Text style={styles.headline} accessibilityRole="header" accessibilityLiveRegion="polite">
              {copy.headline}
            </Text>
          </Appear>
          <Appear index={4}>
            <Text style={styles.body}>{copy.body}</Text>
          </Appear>
          <View style={styles.box}>
            {copy.benefits.map(([icon, title], i) => (
              <Appear key={title} index={5 + i}>
                <Benefit icon={icon} title={title} body={confirming ? 'Unlocking' : 'Active now'} />
              </Appear>
            ))}
          </View>
        </ScrollView>
        <Appear index={8}>
          <CtaButton label={copy.button} onPress={back} />
        </Appear>
      </Animated.View>
    </View>
  );
}

const styles = createStyles(() => ({
  panel: { flex: 1, backgroundColor: theme.paper, paddingHorizontal: 20, gap: 12 },
  scroll: { gap: 16, alignItems: 'stretch' },
  celebrate: { height: 150, alignItems: 'center', justifyContent: 'center' },
  disc: { width: 88, height: 88, borderRadius: 44, backgroundColor: theme.moss, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', width: 10, height: 10, borderRadius: 5 },
  headline: { color: theme.ink, fontSize: 28, lineHeight: 34, fontWeight: '800', textAlign: 'center' },
  body: { color: theme.muted, fontSize: 16, lineHeight: 22, textAlign: 'center' },
  box: { backgroundColor: theme.card, borderRadius: 20, padding: 16, gap: 14, borderWidth: 1, borderColor: theme.line },
}));
