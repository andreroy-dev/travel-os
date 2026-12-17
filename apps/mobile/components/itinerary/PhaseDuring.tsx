/** "On the trip" pieces of the trip space: the right-now card (12.3), its start moment (12.10) and today's map. */
import { Image } from 'expo-image';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { curve, duration, PressableScale, useReducedMotion } from '@/components/motion';
import { TripMap, type MapPoint } from '@/components/TripMap';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { theme } from '@/components/ui';
import { success } from '@/lib/haptics';
import type { Stop, TodayPlan } from '@/lib/tripPhase';

/** The clock, once a minute and whenever the app comes back to the front. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 60_000);
    const app = AppState.addEventListener('change', (state) => state === 'active' && tick());
    return () => {
      clearInterval(timer);
      app.remove();
    };
  }, []);
  return now;
}

const JOURNEYS = new Set(['flight', 'train', 'bus', 'ferry', 'cruise', 'transport', 'transfer', 'journey']);

export function NowCard({
  plan,
  clock,
  day,
  preview,
  photo,
  icon,
  detail,
  canDirect,
  ticket,
  onOpen,
  onDirections,
  onTicket,
  onMap,
  onIdeas,
}: {
  plan: TodayPlan;
  /** Local time where the trip is, "13:40". */
  clock: string;
  day: number | null;
  /** Peeking at day 1 from outside the trip. */
  preview: boolean;
  photo: string | null;
  icon: SFSymbol;
  detail: string;
  canDirect: boolean;
  /** Button text when the stop has a booking to show. */
  ticket: string | null;
  onOpen: (stop: Stop) => void;
  onDirections: (stop: Stop) => void;
  onTicket: (stop: Stop) => void;
  onMap: () => void;
  /** Left out when the assistant is off. */
  onIdeas?: () => void;
}) {
  useScheme();
  const stop = plan.current ?? plan.next;
  const first = !preview && day === 1 && stop && JOURNEYS.has(stop.item.kind) && plan.index === 1;
  const eyebrow = preview
    ? 'PREVIEW · DAY 1'
    : first
      ? 'DAY 1 · YOUR TRIP HAS STARTED'
      : plan.current
        ? `RIGHT NOW · ${clock}`
        : plan.next
          ? plan.next.time
            ? `NEXT UP · ${plan.next.time}`
            : 'NEXT UP'
          : `TODAY · ${clock}`;
  const idle = !stop;
  return (
    <View style={styles.hero}>
      <View style={styles.head}>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        {stop && plan.stops.length > 1 && !first ? (
          <Text style={styles.count}>
            Stop {plan.index} of {plan.stops.length} today
          </Text>
        ) : null}
      </View>
      {stop ? (
        <PressableScale onPress={() => onOpen(stop)} accessibilityRole="button" accessibilityLabel={`${stop.item.title}. ${detail}`} style={styles.stop}>
          {photo ? (
            <Image source={{ uri: photo }} style={styles.photo} contentFit="cover" transition={150} />
          ) : (
            <View style={[styles.photo, styles.tile]}>
              <SymbolView name={icon} size={24} tintColor={theme.mint} fallback={<View />} />
            </View>
          )}
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.title} numberOfLines={2}>
              {stop.item.title}
            </Text>
            {detail ? (
              <Text style={styles.detail} numberOfLines={2}>
                {detail}
              </Text>
            ) : null}
          </View>
        </PressableScale>
      ) : (
        <View style={{ gap: 3 }}>
          <Text style={styles.title}>{plan.stops.length ? 'That was today’s plan' : 'Today is open'}</Text>
          <Text style={styles.detail}>{plan.stops.length ? 'Nothing else is planned for today.' : 'Nothing is planned yet.'}</Text>
        </View>
      )}
      {stop && (canDirect || ticket || first) ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {ticket && first ? <HeroButton main icon="ticket" label={ticket} onPress={() => onTicket(stop)} /> : null}
          {first ? <HeroButton icon="map" label="Map" onPress={onMap} /> : null}
          {canDirect && !first ? <HeroButton main icon="figure.walk" label="Directions" onPress={() => onDirections(stop)} /> : null}
          {ticket && !first ? <HeroButton main={!canDirect} icon="ticket" label={ticket} onPress={() => onTicket(stop)} /> : null}
        </View>
      ) : null}
      {plan.line || (idle && onIdeas) ? (
        <View style={styles.next}>
          {plan.line ? <Text style={styles.nextLabel}>Next</Text> : null}
          <Text style={styles.nextText} numberOfLines={2}>
            {plan.line ?? 'Want something to do nearby?'}
          </Text>
          {onIdeas ? (
            <PressableScale onPress={onIdeas} hitSlop={12} accessibilityRole="button" accessibilityLabel="Ideas for the free time">
              <Text style={styles.ideas}>✦ Ideas</Text>
            </PressableScale>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function HeroButton({ icon, label, onPress, main }: { icon: SFSymbol; label: string; onPress: () => void; main?: boolean }) {
  const ink = main ? theme.mintInk : theme.ink;
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.button, { backgroundColor: main ? theme.mint : theme.surface2 }]}>
      <SymbolView name={icon} size={16} tintColor={ink} fallback={<View />} />
      <Text style={[styles.buttonText, { color: ink }]} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

/**
 * The first time the trip space opens on or after the start date, the countdown card flips away and the
 * day-one card flips in. `play` is true for that one visit only.
 */
export function StartMoment({ play, day, children }: { play: boolean; day: number | null; children: ReactNode }) {
  useScheme();
  const reduced = useReducedMotion();
  // The first open can be days into the trip.
  const late = day != null && day > 1;
  const out = useSharedValue(play ? 0 : 1);
  const back = useSharedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) return;
    success();
    const hold = 500;
    out.value = withDelay(hold, withTiming(1, { duration: reduced ? 200 : duration.slow, easing: curve.accelerate }));
    back.value = withDelay(hold + (reduced ? 0 : duration.slow), withTiming(1, { duration: reduced ? 200 : 420, easing: curve.decelerate }));
    // Plays once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const outStyle = useAnimatedStyle(() => ({
    opacity: 1 - out.value,
    transform: reduced ? [] : [{ perspective: 900 }, { rotateX: `${out.value * 70}deg` }],
  }));
  const inStyle = useAnimatedStyle(() => ({
    opacity: back.value,
    transform: reduced ? [] : [{ perspective: 900 }, { translateY: (1 - back.value) * 24 }, { rotateX: `${(back.value - 1) * 70}deg` }],
  }));
  if (!play) return <>{children}</>;
  return (
    <View>
      <Animated.View style={inStyle}>{children}</Animated.View>
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.countdown, outStyle]}>
        <Text style={styles.eyebrow}>{late ? `DAY ${day}` : 'COUNTDOWN'}</Text>
        <Text style={styles.title}>{late ? 'Your trip has started' : 'Your trip starts today'}</Text>
      </Animated.View>
    </View>
  );
}

/** Pieces under the card rise one after another, 60 ms apart, in the start moment. */
export function Rise({ play, index, children }: { play: boolean; index: number; children: ReactNode }) {
  const reduced = useReducedMotion();
  const shown = useSharedValue(play ? 0 : 1);
  useEffect(() => {
    if (play) shown.value = withDelay((reduced ? 500 : 860) + index * 60, withTiming(1, { duration: reduced ? 200 : duration.slow, easing: curve.decelerate }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: reduced ? 0 : (1 - shown.value) * 16 }] }));
  return play ? <Animated.View style={style}>{children}</Animated.View> : <>{children}</>;
}

/** Map points for a day's stops: done grey, current coral, the rest mint, joined in order. */
export function stopPoints(stops: Stop[]): MapPoint[] {
  return stops
    .filter((s) => s.item.latitude != null && s.item.longitude != null)
    .map((s, index) => ({
      id: s.item.id,
      kind: 'item',
      title: s.item.title,
      subtitle: s.time,
      latitude: s.item.latitude as number,
      longitude: s.item.longitude as number,
      order: index + 1,
      address: s.item.location_label,
      starts_on: s.item.starts_on,
      state: s.state,
    }));
}

export function TodayMap({ stops, onPress }: { stops: Stop[]; onPress: () => void }) {
  useScheme();
  const points = useMemo(() => stopPoints(stops), [stops]);
  if (!points.length) return null;
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={`Map of today, ${points.length} ${points.length === 1 ? 'stop' : 'stops'}. Opens full screen`} style={styles.map}>
      <View pointerEvents="none" style={{ flex: 1 }}>
        <TripMap points={points} selected={null} onSelect={() => undefined} compact />
      </View>
    </PressableScale>
  );
}

const styles = createStyles(() => ({
  hero: { backgroundColor: theme.header, borderRadius: radius.hero, padding: 16, gap: 14 },
  countdown: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.card, borderRadius: radius.hero, padding: 16, gap: 8, justifyContent: 'center', transformOrigin: 'top' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  eyebrow: { ...text.eyebrow, color: theme.clayDeep, flexShrink: 1 },
  count: { ...text.label, color: theme.muted },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  photo: { width: 56, height: 56, borderRadius: radius.row },
  tile: { backgroundColor: theme.surface2, alignItems: 'center', justifyContent: 'center' },
  title: { ...text.title, color: theme.ink },
  detail: { ...text.detail, color: theme.muted },
  button: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.row, paddingHorizontal: 12 },
  buttonText: { ...text.row },
  next: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 12 },
  nextLabel: { ...text.label, color: theme.muted },
  nextText: { ...text.detail, flex: 1, color: theme.ink },
  ideas: { ...text.label, color: theme.clayDeep },
  map: { height: 150, borderRadius: radius.card, overflow: 'hidden', backgroundColor: theme.mossSoft },
}));
