import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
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
import { ChoiceCard, CtaButton, parts } from '@/components/paywall/parts';
import { Sheet } from '@/components/Sheet';
import { radius, theme } from '@/components/tokens';
import { createStyles, useScheme } from '@/components/theme';
import { Button, ErrorNote } from '@/components/ui';
import { localToday } from '@/lib/dates';
import { warning } from '@/lib/haptics';
import { listPrices } from '@/lib/plan';
import { PASS_TIERS, VIDEO_LIMITS, formatBytes, monthName, openPaywall, openPaywallThen, type PassTier, type PaywallParams } from '@/lib/paywall';

/**
 * Leaving a limit sheet: it slides away first, and only once it has gone does the paywall rise
 * (or the other action run), so the two never stack or jump.
 */
function useHandoff(onClose: () => void) {
  const [key, setKey] = useState(0);
  const next = useRef<{ params?: PaywallParams; then?: () => void; after?: () => void } | null>(null);
  const handoff = (params: PaywallParams, then?: () => void) => {
    next.current = { params, then };
    setKey((k) => k + 1);
  };
  const closeThen = (after: () => void) => {
    next.current = { after };
    setKey((k) => k + 1);
  };
  const closed = () => {
    onClose();
    const n = next.current;
    next.current = null;
    if (n?.params) {
      if (n.then) openPaywallThen(n.params, n.then);
      else openPaywall(n.params);
    }
    n?.after?.();
  };
  return { dismissKey: key, handoff, closeThen, closed };
}

/** The top of every limit sheet: the icon gives a small shake, then the title and body. */
function LimitHead({ icon, title, body }: { icon: SFSymbol; title: string; body: string }) {
  useScheme();
  const reduced = useReducedMotion();
  const wiggle = useSharedValue(0);
  useEffect(() => {
    warning();
    if (reduced) return;
    wiggle.value = withDelay(
      280,
      withSequence(withTiming(-8, { duration: 70 }), withRepeat(withTiming(8, { duration: 110 }), 3, true), withSpring(0, spring.press)),
    );
  }, [reduced, wiggle]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${wiggle.value}deg` }] }));
  return (
    <View style={m.head} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Animated.View style={[m.headIcon, iconStyle]}>
        <SymbolView name={icon} size={24} tintColor={theme.clayDeep} />
      </Animated.View>
      <Text style={m.title}>{title}</Text>
      <Text style={m.body}>{body}</Text>
    </View>
  );
}

/** A bar that fills to its value when it appears (amber from 80%, red from 95%). */
export function FillBar({ fraction, label, marker }: { fraction: number; label?: string; marker?: number }) {
  useScheme();
  const reduced = useReducedMotion();
  const w = useSharedValue(reduced ? Math.min(1, fraction) : 0);
  useEffect(() => {
    const to = Math.min(1, fraction);
    w.value = reduced ? to : withDelay(120, withTiming(to, { duration: duration.moment, easing: curve.decelerate }));
  }, [fraction, reduced, w]);
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  const color = fraction >= 0.95 ? theme.danger : fraction >= 0.8 ? theme.warning : theme.moss;
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={label}>
      <View style={parts.track}>
        <Animated.View style={[parts.fill, { backgroundColor: color }, fill]} />
      </View>
      {marker != null ? <View style={[m.marker, { left: `${Math.min(99, marker * 100)}%` }]} /> : null}
      {label ? <Text style={[parts.cardSub, fraction >= 0.95 && { color: theme.danger, fontWeight: '700' }]}>{label}</Text> : null}
    </View>
  );
}

function FreeBox({ items }: { items: [SFSymbol, string][] }) {
  useScheme();
  return (
    <View style={m.freeBox}>
      <Text style={m.eyebrow}>FREE, ANY TIME</Text>
      {items.map(([icon, label]) => (
        <View key={label} style={m.freeRow}>
          <SymbolView name={icon} size={16} tintColor={theme.moss} />
          <Text style={m.freeText}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

// ——— D2 · Itinerary drafts ————————————————————————————————————————————————

export function DraftLimitSheet({ visible, onClose, trip, tripName, onEditByHand, onRetry }: {
  visible: boolean;
  onClose: () => void;
  trip?: string;
  tripName?: string;
  onEditByHand: () => void;
  /** Runs after a purchase: build the draft that was refused. */
  onRetry?: () => void;
}) {
  const { dismissKey, handoff, closeThen, closed } = useHandoff(onClose);
  return (
    <Sheet
      visible={visible}
      title="Itinerary drafts"
      size="medium"
      dismissKey={dismissKey}
      onClose={closed}
      footer={
        <View style={{ gap: 8 }}>
          <CtaButton label="Get Premium · unlimited drafts" onPress={() => handoff({ trigger: 'drafts', trip, tripName }, onRetry)} />
          <Button label="Edit by hand" variant="secondary" onPress={() => closeThen(onEditByHand)} />
        </View>
      }>
      <LimitHead icon="list.bullet.rectangle" title="You've used this month's 3 free drafts" body={`New drafts come back on 1 ${monthName()}. Until then, you can still shape this trip yourself.`} />
      <FreeBox
        items={[
          ['pencil', 'Edit your itinerary by hand'],
          ['mappin.and.ellipse', 'Add places from Discover'],
          ['sparkles', 'Ask the companion (8 a day)'],
        ]}
      />
    </Sheet>
  );
}

// ——— D3 · Active trips ——————————————————————————————————————————————————

export type ArchivableTrip = { id: string; title: string; ended: string | null };

/** Trips that are over (completed, or past their end date), most recently ended first. */
export function finishedTrips(spaces: { id: string; title: string; status: string; end_date?: string | null }[]): ArchivableTrip[] {
  const today = localToday();
  return spaces
    .filter((t) => t.status !== 'archived' && (t.status === 'completed' || (t.end_date != null && t.end_date < today)))
    .sort((a, b) => (b.end_date ?? '').localeCompare(a.end_date ?? ''))
    .map((t) => ({ id: t.id, title: t.title, ended: t.end_date ?? null }));
}

export function TripLimitSheet({ visible, onClose, finished, onArchive, onRetry }: {
  visible: boolean;
  onClose: () => void;
  finished: ArchivableTrip[];
  /** Archive the trip; resolve when done. The sheet then closes and `onRetry` runs. */
  onArchive: (id: string) => Promise<void>;
  onRetry?: () => void;
}) {
  useScheme();
  const { dismissKey, handoff, closeThen, closed } = useHandoff(onClose);
  const [picked, setPicked] = useState<string | null>(finished[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // Reset the choice each time the sheet opens (during render, not in an effect).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setPicked(finished[0]?.id ?? null);
      setGone(null);
      setFailed(false);
    }
  }
  const archive = async () => {
    if (!picked) return;
    setBusy(true);
    setFailed(false);
    try {
      await onArchive(picked);
      setGone(picked);
      setTimeout(() => closeThen(() => onRetry?.()), 420);
    } catch {
      warning();
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      visible={visible}
      title="Active trips"
      dismissKey={dismissKey}
      onClose={closed}
      footer={
        <View style={{ gap: 8 }}>
          {finished.length ? <Button label="Archive a trip" variant="secondary" busy={busy} busyLabel="Archiving…" disabled={!picked} onPress={() => void archive()} /> : null}
          <CtaButton label="Get Premium · unlimited trips" onPress={() => handoff({ trigger: 'trips' }, onRetry)} />
        </View>
      }>
      <LimitHead
        icon="suitcase"
        title="You have 5 active trips, the most on Free"
        body="Archive a finished trip to make room. Archived trips keep everything, and you can bring them back any time."
      />
      {finished.length ? (
        <View style={{ gap: 8 }}>
          <Text style={m.eyebrow}>FINISHED · READY TO ARCHIVE</Text>
          {finished.map((t) =>
            gone === t.id ? null : (
              <Animated.View key={t.id} layout={LinearTransition.springify().dampingRatio(0.9)} exiting={FadeOut.duration(duration.quick)}>
                <ChoiceCard
                  compact
                  selected={picked === t.id}
                  onPress={() => setPicked(t.id)}
                  title={t.title}
                  line={t.ended ? `Ended ${new Date(`${t.ended}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : 'Finished'}
                  label={`${t.title}${picked === t.id ? ', selected' : ''}`}
                />
              </Animated.View>
            ),
          )}
        </View>
      ) : (
        <Text style={parts.cardSub}>None of your trips have ended yet. You can archive any trip from its menu on the Trips tab.</Text>
      )}
      {failed ? <ErrorNote message="Could not archive that trip. Check your connection and try again." /> : null}
    </Sheet>
  );
}

// ——— D4 · Photo storage full ———————————————————————————————————————————

export function StorageFullSheet({ visible, onClose, trip, tripName, shared, total, used, limit, daysLeft, onRetry }: {
  visible: boolean;
  onClose: () => void;
  trip: string;
  tripName: string;
  shared: number;
  total: number;
  used: number;
  limit: number;
  daysLeft?: number | null;
  /** Resume the uploads after a purchase. */
  onRetry?: () => void;
}) {
  useScheme();
  const { dismissKey, handoff, closeThen, closed } = useHandoff(onClose);
  const tier: PassTier = daysLeft == null ? 'week' : (PASS_TIERS.find((t) => t.days >= daysLeft)?.tier ?? 'month');
  const t = PASS_TIERS.find((x) => x.tier === tier)!;
  const [pick, setPick] = useState<'pass' | 'keeper'>('pass');
  const waiting = Math.max(0, total - shared);
  return (
    <Sheet
      visible={visible}
      title="Photo storage"
      dismissKey={dismissKey}
      onClose={closed}
      footer={
        <View style={{ gap: 8 }}>
          <CtaButton
            label={pick === 'pass' ? 'See Trip Pass options' : 'See Memory Keeper'}
            onPress={() =>
              handoff(
                pick === 'pass'
                  ? { trigger: 'storage', trip, tripName, tier, pending: String(waiting) }
                  : { trigger: 'after_trip', trip, tripName, pending: String(waiting) },
                onRetry,
              )
            }
          />
          <Button label="Not now" variant="quiet" onPress={() => closeThen(() => undefined)} />
        </View>
      }>
      <LimitHead
        icon="photo.on.rectangle"
        title={total > shared ? `${shared} of ${total} photos shared — your ${formatBytes(limit)} is full` : `Your ${formatBytes(limit)} is full`}
        body={`${waiting ? `The other ${waiting} are still on your phone, waiting. ` : ''}Add space for this trip, or for every trip.`}
      />
      <FillBar fraction={limit ? used / limit : 1} label={`${formatBytes(used)} of ${formatBytes(limit)} used · Full`} />
      <ChoiceCard
        selected={pick === 'pass'}
        onPress={() => setPick('pass')}
        title={`Trip Pass · ${t.label}`}
        line={`${t.storage} · ${t.price} once`}
        sub={`For everyone on this trip · lasts ${t.days} days`}
        label={`Trip Pass, ${t.label}, ${t.storage}, ${t.price} once, for everyone on this trip${pick === 'pass' ? ', selected' : ''}`}
      />
      <ChoiceCard
        selected={pick === 'keeper'}
        onPress={() => setPick('keeper')}
        title="Memory Keeper"
        line={`75 GB · ${listPrices.keeper.yearly}/year`}
        sub="For all your trips, kept after they end"
        label={`Memory Keeper, 75 GB, ${listPrices.keeper.yearly} a year, for all your trips${pick === 'keeper' ? ', selected' : ''}`}
      />
    </Sheet>
  );
}

// ——— D5 · Video too large ———————————————————————————————————————————————

export function VideoTooLargeSheet({ visible, onClose, trip, tripName, bytes, onPickShorter }: {
  visible: boolean;
  onClose: () => void;
  trip: string;
  tripName: string;
  bytes: number;
  onPickShorter: () => void;
}) {
  useScheme();
  const { dismissKey, handoff, closeThen, closed } = useHandoff(onClose);
  const fits = (limit: number) => bytes <= limit;
  const options: [string, string, number][] = [
    ['Trip Pass', 'Videos up to 1 GB, for this trip', VIDEO_LIMITS.trip_pass],
    ['Memory Keeper', 'Videos up to 2 GB, every trip', VIDEO_LIMITS.keeper],
    ['Premium', 'Videos up to 5 GB, every trip', VIDEO_LIMITS.premium],
  ];
  const usable = options.filter(([, , l]) => fits(l));
  // Show the two smallest options that fit.
  const shown = usable.slice(0, 2);
  const scale = Math.max(bytes, VIDEO_LIMITS.free) * 1.15;
  return (
    <Sheet
      visible={visible}
      title="Video size"
      size="medium"
      dismissKey={dismissKey}
      onClose={closed}
      footer={
        <View style={{ gap: 8 }}>
          {shown.length ? <CtaButton label="See options" onPress={() => handoff({ trigger: 'video', trip, tripName, bytes: String(bytes) })} /> : null}
          <Button label="Pick a shorter video" variant={shown.length ? 'secondary' : 'primary'} onPress={() => closeThen(onPickShorter)} />
        </View>
      }>
      <LimitHead
        icon="video"
        title={`This video is ${formatBytes(bytes)}`}
        body={
          shown.length
            ? 'Videos on Free can be up to 100 MB. Pick a shorter one, or add room for longer videos.'
            : 'Videos can be up to 5 GB on any plan. Pick a shorter one, or trim it in Photos first.'
        }
      />
      <FillBar fraction={bytes / scale} marker={VIDEO_LIMITS.free / scale} label={`Free limit: 100 MB · this video: ${formatBytes(bytes)}`} />
      {shown.map(([name, line]) => (
        <View key={name} style={m.option}>
          <SymbolView name="checkmark.circle" size={18} tintColor={theme.moss} />
          <View style={{ flex: 1 }}>
            <Text style={m.optionTitle}>{name}</Text>
            <Text style={parts.cardSub}>{line}</Text>
          </View>
        </View>
      ))}
    </Sheet>
  );
}

// ——— D1 · AI messages (inline, replaces the composer) ————————————————————————

export function AiLimitCard({ kind, onUpgrade }: { kind: 'ai_daily' | 'ai_monthly'; onUpgrade: () => void }) {
  useScheme();
  const reduced = useReducedMotion();
  const [slim, setSlim] = useState(false);
  const daily = kind === 'ai_daily';
  const back = daily ? 'Messages back tomorrow' : `Messages back on 1 ${monthName()}`;
  if (slim) {
    return (
      <Animated.View
        entering={reduced ? FadeIn : FadeInDown.springify().dampingRatio(0.9)}
        layout={LinearTransition.springify().dampingRatio(0.9)}
        style={m.slim}
        accessibilityRole="text">
        <SymbolView name="moon.zzz" size={14} tintColor={theme.muted} />
        <Text style={m.slimText}>{back}</Text>
        <Pressable onPress={onUpgrade} hitSlop={10} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={m.slimLink}>Get Premium</Text>
        </Pressable>
      </Animated.View>
    );
  }
  return (
    <Animated.View
      entering={reduced ? FadeIn : FadeInDown.springify().dampingRatio(0.75)}
      exiting={FadeOut.duration(duration.quick)}
      layout={LinearTransition.springify().dampingRatio(0.9)}
      style={m.aiCard}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite">
      <Text style={m.title}>{daily ? "That's today's 8 free messages." : "That's this month's 40 free messages."}</Text>
      <Text style={m.body}>
        {daily ? 'They come back tomorrow.' : `They come back on 1 ${monthName()}.`} Your trip, bookings and itinerary all still work.
      </Text>
      <View style={m.row}>
        <View style={{ flex: 1 }}>
          <Button label="OK" variant="secondary" onPress={() => setSlim(true)} />
        </View>
        <View style={{ flex: 1 }}>
          <CtaButton label="Get Premium" onPress={onUpgrade} />
        </View>
      </View>
    </Animated.View>
  );
}

// ——— G · AI resting (not a paywall) ————————————————————————————————————————

export function AiResting({ month, planner, onEditByHand }: { month?: boolean; planner?: boolean; onEditByHand?: () => void }) {
  useScheme();
  const reduced = useReducedMotion();
  const until = month ? `until 1 ${monthName()}` : 'for today';
  return (
    <Animated.View entering={reduced ? FadeIn : FadeIn.duration(duration.slow)} style={m.resting} accessibilityRole="text">
      <SymbolView name="moon.stars" size={22} tintColor={theme.muted} />
      <Text style={m.restTitle}>{planner ? `The planner is resting ${until}` : `AI is resting ${until}`}</Text>
      <Text style={m.body}>
        {planner
          ? 'You can still edit your itinerary by hand.'
          : `Your saved trips, bookings and itineraries all still work. The companion will be back ${month ? 'next month' : 'tomorrow morning'}.`}
      </Text>
      {planner && onEditByHand ? (
        <View style={{ gap: 8, alignSelf: 'stretch' }}>
          <Button label="Build my itinerary" variant="secondary" disabled disabledReason="The planner is resting" onPress={() => undefined} />
          <Button label="Edit by hand" onPress={onEditByHand} />
        </View>
      ) : null}
    </Animated.View>
  );
}

// ——— D6 · Trip film ————————————————————————————————————————————————————————

export function UnlockFilmBar({ fullLength, onUnlock }: { fullLength?: string | null; onUnlock: () => void }) {
  useScheme();
  const reduced = useReducedMotion();
  const sheen = useSharedValue(0);
  useEffect(() => {
    if (!reduced) sheen.value = withDelay(700, withRepeat(withSequence(withTiming(1, { duration: 1400 }), withTiming(1, { duration: 2600 }), withTiming(0, { duration: 0 })), -1));
  }, [reduced, sheen]);
  const shine = useAnimatedStyle(() => ({ opacity: 0.18 * (1 - sheen.value), transform: [{ translateX: -120 + sheen.value * 520 }, { skewX: '-20deg' }] }));
  return (
    <Animated.View entering={reduced ? FadeIn : FadeInDown.delay(300).springify().dampingRatio(0.85)} style={{ gap: 6 }}>
      <PressableScale onPress={onUnlock} accessibilityLabel={`Unlock the full film${fullLength ? `, all ${fullLength}` : ''}, no watermark, plus a cut for each of you`} style={m.unlock}>
        {!reduced ? <Animated.View pointerEvents="none" style={[m.sheen, shine]} /> : null}
        <SymbolView name="lock.open" size={20} tintColor={theme.onAccent} />
        <View style={{ flex: 1 }}>
          <Text style={m.unlockTitle}>Unlock the full film</Text>
          <Text style={m.unlockSub}>{`${fullLength ? `All ${fullLength}, ` : ''}no watermark, plus a cut for each of you`}</Text>
        </View>
        <SymbolView name="chevron.right" size={14} tintColor={theme.onAccent} />
      </PressableScale>
      <Text style={[parts.cardSub, { textAlign: 'center' }]}>{`Week pass for this trip, ${PASS_TIERS.find((t) => t.tier === 'week')?.price} once, or with Memory Keeper.`}</Text>
    </Animated.View>
  );
}

// ——— E · Nudges ——————————————————————————————————————————————————————————

/** "1 free draft left this month": a small chip that pops in once. */
export function NudgeChip({ label, onPress }: { label: string; onPress?: () => void }) {
  useScheme();
  const reduced = useReducedMotion();
  return (
    <Animated.View entering={reduced ? FadeIn : FadeIn.springify().dampingRatio(0.6)} style={{ alignSelf: 'flex-start' }}>
      <PressableScale onPress={onPress} accessibilityLabel={label} style={m.nudge} disabled={!onPress}>
        <SymbolView name="info.circle" size={13} tintColor={theme.clayDeep} />
        <Text style={m.nudgeText}>{label}</Text>
      </PressableScale>
    </Animated.View>
  );
}

/** Memories storage bar: moss, then amber "Getting full" from 80%, red "Almost full" from 95%. */
export function StorageBar({ used, limit, onPress }: { used: number; limit: number; onPress: () => void }) {
  useScheme();
  const f = limit ? used / limit : 0;
  const state = f >= 0.95 ? 'Almost full' : f >= 0.8 ? 'Getting full' : null;
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={`Photo storage, ${formatBytes(used)} of ${formatBytes(limit)} used${state ? `, ${state}` : ''}. Opens your plan`} style={m.storage}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={m.optionTitle}>Shared storage</Text>
        {state ? <Text style={[m.storageState, { color: f >= 0.95 ? theme.danger : theme.warning }]}>{state}</Text> : null}
      </View>
      <FillBar fraction={f} label={`${formatBytes(used)} of ${formatBytes(limit)} used`} />
    </PressableScale>
  );
}

/** After a trip ends: keep the photos forever. */
export function AfterTripCard({ city, safeUntil, onSee, onDismiss }: { city: string; safeUntil?: string | null; onSee: () => void; onDismiss: () => void }) {
  useScheme();
  const reduced = useReducedMotion();
  return (
    <Animated.View entering={reduced ? FadeIn : FadeInDown.springify().dampingRatio(0.85)} exiting={FadeOut.duration(duration.quick)} layout={LinearTransition} style={m.after}>
      <View style={m.headIconSmall}>
        <SymbolView name="heart" size={18} tintColor={theme.moss} />
      </View>
      <Text style={m.title}>{safeUntil ? `Your ${city} photos are safe until ${safeUntil}` : `Your ${city} photos, kept for good`}</Text>
      <Text style={m.body}>Keep them forever, in original quality, with Memory Keeper.</Text>
      <View style={m.row}>
        <View style={{ flex: 1 }}>
          <Button label="Dismiss" variant="quiet" onPress={onDismiss} />
        </View>
        <View style={{ flex: 1.4 }}>
          <Button label="See Memory Keeper" onPress={onSee} />
        </View>
      </View>
    </Animated.View>
  );
}

const m = createStyles(() => ({
  head: { gap: 8, alignItems: 'flex-start', paddingBottom: 6 },
  headIcon: { width: 48, height: 48, borderRadius: radius.icon, backgroundColor: theme.clayBg, alignItems: 'center', justifyContent: 'center' },
  headIconSmall: { width: 36, height: 36, borderRadius: radius.icon, backgroundColor: theme.mossSoft, alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.ink, fontSize: 20, lineHeight: 26, fontWeight: '800' },
  body: { color: theme.muted, fontSize: 15, lineHeight: 21 },
  eyebrow: { color: theme.faint, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  freeBox: { backgroundColor: theme.surfaceMuted, borderRadius: radius.row, padding: 14, gap: 10 },
  freeRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  freeText: { color: theme.ink, fontSize: 15, fontWeight: '600' },
  marker: { position: 'absolute', top: -3, width: 2, height: 14, backgroundColor: theme.ink, borderRadius: 1 },
  option: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: radius.row, backgroundColor: theme.surfaceMuted },
  optionTitle: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  aiCard: { margin: 12, padding: 16, gap: 10, borderRadius: radius.card, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  slim: { marginHorizontal: 12, marginVertical: 8, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: theme.surfaceMuted, flexDirection: 'row', alignItems: 'center', gap: 8 },
  slimText: { flex: 1, color: theme.muted, fontSize: 14, fontWeight: '600' },
  slimLink: { color: theme.moss, fontSize: 14, fontWeight: '800' },
  resting: {
    margin: 12,
    padding: 18,
    gap: 8,
    alignItems: 'center',
    borderRadius: radius.card,
    backgroundColor: theme.surfaceMuted,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: theme.outline,
  },
  restTitle: { color: theme.ink, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  unlock: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: radius.card, backgroundColor: theme.moss, overflow: 'hidden', minHeight: 64 },
  sheen: { position: 'absolute', top: -20, bottom: -20, width: 80, backgroundColor: '#ffffff' },
  unlockTitle: { color: theme.onAccent, fontSize: 16, fontWeight: '800' },
  unlockSub: { color: theme.onAccent, fontSize: 13, opacity: 0.85 },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: theme.clayBg },
  nudgeText: { color: theme.clayDeep, fontSize: 13, fontWeight: '700' },
  storage: { gap: 8, padding: 14, borderRadius: radius.card, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  storageState: { fontSize: 13, fontWeight: '800' },
  after: { gap: 8, padding: 16, borderRadius: radius.card, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
}));
