/**
 * VyagoChat parts (design spec 3.8, boards 4.1–4.9). Pure views: the companion screen owns the state.
 * Status is never colour alone, and nothing here books anything: picks land on the itinerary as planned.
 */
import { Image } from 'expo-image';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { VyagoAvatar } from '@/components/itinerary/parts';
import { PressableScale, useReducedMotion } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text, theme } from '@/components/tokens';

export type DraftTile = { tab: string; day: string; title: string; city?: string | null; time?: string | null; listing?: unknown };
export type GreetingCard = { id: string; kind: string; title: string; sub: string; prompt: string; day?: string };
export type Greeting = {
  name: string;
  days_until: number | null;
  city: string | null;
  line: string;
  open_days: string[];
  cards: GreetingCard[];
  chips: string[];
};

function Icon({ name, color, size = 16 }: { name: string; color: string; size?: number }) {
  return (
    <SymbolView
      name={name as SFSymbol}
      tintColor={color}
      size={size}
      fallback={<View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: 0.35 }} />}
    />
  );
}

export function tileKey(tile: DraftTile) {
  return `${tile.day}|${tile.title}`;
}

function prettyShort(day: string) {
  const d = new Date(`${day}T12:00:00`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

function tilePhoto(tile: DraftTile): string | null {
  const images = (tile.listing as { images?: unknown } | null | undefined)?.images;
  return Array.isArray(images) && typeof images[0] === 'string' ? images[0] : null;
}

function tileWhy(tile: DraftTile): string | null {
  const l = tile.listing as { address?: string; category?: string; summary?: string } | null | undefined;
  return l?.summary || [l?.category, l?.address].filter(Boolean).join(' · ') || tile.city || null;
}

function tileSource(tile: DraftTile): string | null {
  const p = (tile.listing as { provider?: string } | null | undefined)?.provider;
  return typeof p === 'string' && p ? p : null;
}

/** ChatHeader: trip switcher pill, "What I know", History. */
export function ChatHeader({ trip, onTrip, onMemory, onHistory, left }: {
  trip: string | null; onTrip: () => void; onMemory: () => void; onHistory: () => void;
  /** Free messages left today, shown quietly once few remain (never red, never animated). */
  left?: number | null;
}) {
  useScheme();
  return (
    <View style={styles.header}>
      <View style={{ flexShrink: 1, gap: 2 }}>
        <PressableScale onPress={onTrip} style={styles.tripPill} accessibilityLabel={`Trip: ${trip ?? 'none'}. Switch trip`}>
          <Icon name="sparkle" color={theme.clay} size={18} />
          <Text style={styles.tripText} numberOfLines={1}>{trip ?? 'No trip'}</Text>
          <Icon name="chevron.down" color={theme.muted} size={12} />
        </PressableScale>
        {left != null ? (
          <Text style={{ color: theme.muted, fontSize: 12, fontWeight: '600', paddingLeft: 12 }} accessibilityLabel={`${left} free messages left today`}>
            {`${left} left today`}
          </Text>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <PressableScale onPress={onMemory} style={styles.round} accessibilityLabel="What I know about you">
          <Icon name="person" color={theme.ink} size={18} />
        </PressableScale>
        <PressableScale onPress={onHistory} style={styles.round} accessibilityLabel="Chat history">
          <Icon name="clock.arrow.circlepath" color={theme.ink} size={18} />
        </PressableScale>
      </View>
    </View>
  );
}

const CARD_ICON: Record<string, string> = { open_day: 'calendar.badge.plus', travel: 'tram.fill', booking: 'doc.text' };

/** Greeting (board 4.1). */
export function GreetingView({ greeting, onCard, onChip }: {
  greeting: Greeting; onCard: (card: GreetingCard) => void; onChip: (chip: string) => void;
}) {
  useScheme();
  const sub = greeting.days_until && greeting.city ? `${greeting.days_until} days until ${greeting.city}` : null;
  return (
    <View style={{ gap: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <VyagoAvatar size={48} breathe />
        <View style={{ flex: 1 }}>
          <Text style={styles.hi}>Hi {greeting.name}</Text>
          {sub ? <Text style={styles.muted}>{sub}</Text> : null}
        </View>
      </View>
      <Text style={styles.line} accessibilityRole="header">{greeting.line}</Text>
      {greeting.cards.length ? (
        <View style={{ gap: 10 }}>
          <Text style={styles.eyebrow}>Worth a look</Text>
          {greeting.cards.slice(0, 3).map((card) => (
            <PressableScale key={card.id} onPress={() => onCard(card)} style={styles.lookCard} accessibilityLabel={`${card.title}. ${card.sub}`}>
              <View style={styles.lookIcon}><Icon name={CARD_ICON[card.kind] ?? 'sparkle'} color={theme.clayDeep} size={20} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.lookTitle}>{card.title}</Text>
                <Text style={styles.muted}>{card.sub}</Text>
              </View>
              <Icon name="chevron.right" color={theme.muted} size={14} />
            </PressableScale>
          ))}
        </View>
      ) : null}
      <FollowUpChips chips={greeting.chips} onChip={onChip} />
    </View>
  );
}

export function UserBubble({ children }: { children: string }) {
  useScheme();
  return (
    <View style={styles.user}>
      <Text style={styles.userText}>{children}</Text>
    </View>
  );
}

/** Strip any markdown the model slips in, so no stray asterisks or hashes reach the screen. */
export function cleanReply(value: string) {
  return value
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```\w*/g, '').trim())
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Reveals a fresh reply word by word (about 1.2 s for a long one); old replies and Reduce Motion show at once. */
function useReveal(full: string, animate: boolean, onDone?: () => void) {
  const reduced = useReducedMotion();
  const words = full.split(/(\s+)/);
  const total = words.length;
  const instant = !animate || reduced;
  const [count, setCount] = useState(instant ? total : 0);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    if (instant) return;
    const step = Math.max(1, Math.ceil(total / 60));
    const timer = setInterval(() => setCount((n) => Math.min(total, n + step)), 20);
    return () => clearInterval(timer);
  }, [total, instant]);
  const shown = instant ? total : count;
  useEffect(() => {
    if (shown >= total) done.current?.();
  }, [shown, total]);
  return words.slice(0, shown).join('');
}

export function BotMessage({ children, avatar = true, animate = false, onRevealed }: {
  children: string; avatar?: boolean; animate?: boolean; onRevealed?: () => void;
}) {
  useScheme();
  const full = cleanReply(children);
  const shown = useReveal(full, animate, onRevealed);
  return (
    <View style={styles.botRow}>
      {avatar ? <VyagoAvatar size={28} /> : <View style={{ width: 28 }} />}
      <View style={styles.bot}>
        <Text style={styles.botText} accessibilityLabel={full}>{shown}</Text>
      </View>
    </View>
  );
}

/** WorkingSteps: a spinner while the companion works, then a check with the real time it took. */
export function WorkingSteps({ busy, seconds }: { busy: boolean; seconds?: number | null }) {
  useScheme();
  return (
    <View style={styles.botRow}>
      <VyagoAvatar size={28} breathe={busy} />
      <View style={styles.steps} accessibilityLiveRegion="polite">
        {busy ? <ActivityIndicator size="small" color={theme.muted} /> : <Icon name="checkmark" color={theme.mint} size={14} />}
        <Text style={styles.stepsText}>{busy ? 'Checking your trip…' : `Answered in ${(seconds ?? 0).toFixed(1)} s`}</Text>
      </View>
    </View>
  );
}

/** OptionCard (board 4.3): one drafted pick on the snap rail. */
export function OptionCard({ tile, selected, added, onToggle, onDetails, onAskMore, onNotForMe }: {
  tile: DraftTile; selected: boolean; added?: boolean;
  onToggle: () => void; onDetails?: () => void; onAskMore: () => void; onNotForMe: () => void;
}) {
  useScheme();
  const reduced = useReducedMotion();
  const fade = useSharedValue(1);
  const faded = useAnimatedStyle(() => ({ opacity: fade.value }));
  const photo = tilePhoto(tile);
  const why = tileWhy(tile);
  const source = tileSource(tile);
  const when = [prettyShort(tile.day), tile.time].filter(Boolean).join(' · ');

  function notForMe() {
    if (reduced) return onNotForMe();
    fade.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) });
    setTimeout(onNotForMe, 230);
  }

  return (
    <Animated.View style={[styles.option, selected && styles.optionOn, added && { opacity: 0.6 }, faded]}>
      <PressableScale onPress={added ? undefined : onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}
        accessibilityLabel={`${tile.title}, ${when}. ${selected ? 'Selected' : 'Not selected'}`}>
        <View style={styles.optionPhoto}>
          {photo ? <Image source={{ uri: photo }} style={{ position: 'absolute', inset: 0 }} contentFit="cover" /> : <Icon name="photo" color={theme.muted} size={22} />}
          <View style={[styles.check, selected && styles.checkOn]}>
            {selected ? <Icon name="checkmark" color={theme.mintInk} size={14} /> : null}
          </View>
        </View>
      </PressableScale>
      <View style={{ padding: 14, gap: 6 }}>
        <Text style={styles.optionName} numberOfLines={1}>{tile.title}</Text>
        {added ? <Text style={styles.muted}>Added · planned</Text> : why ? <Text style={styles.muted} numberOfLines={2}>{why}</Text> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="clock" color={theme.muted} size={13} />
          <Text style={styles.time}>{when}</Text>
        </View>
        {source ? <SourceTag label={source} /> : null}
        {added ? null : (
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
            <PressableScale onPress={onToggle} style={[styles.add, !selected && styles.addOff]} accessibilityLabel={selected ? `Remove ${tile.title} from picks` : `Add ${tile.title} to picks`}>
              <Icon name={selected ? 'checkmark' : 'plus'} color={selected ? theme.mintInk : theme.ink} size={14} />
              <Text style={[styles.addText, !selected && { color: theme.ink }]}>{selected ? 'Picked' : 'Add'}</Text>
            </PressableScale>
            {onDetails ? (
              <PressableScale onPress={onDetails} style={styles.ghost} accessibilityLabel={`Details for ${tile.title}`}>
                <Text style={styles.ghostText}>Details</Text>
              </PressableScale>
            ) : null}
            <PressableScale onPress={onAskMore} style={styles.ghostRound} accessibilityLabel={`Ask more about ${tile.title}`}>
              <Icon name="sparkle" color={theme.ink} size={15} />
            </PressableScale>
            <PressableScale onPress={notForMe} style={styles.ghostRound} accessibilityLabel={`${tile.title} is not for me`}>
              <Icon name="hand.thumbsdown" color={theme.ink} size={15} />
            </PressableScale>
          </View>
        )}
      </View>
    </Animated.View>
  );
}

export function OptionRail({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={260} decelerationRate="fast"
      contentContainerStyle={{ gap: 12, paddingLeft: 36, paddingRight: 20 }} style={{ marginHorizontal: -20 }}>
      {children}
    </ScrollView>
  );
}

export function SourceTag({ label }: { label: string }) {
  useScheme();
  return (
    <View style={styles.source}>
      <Icon name="globe" color={theme.muted} size={11} />
      <Text style={styles.sourceText} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** PickBar (board 4.4): how many picks will land, and the Review sheet. */
export function PickBar({ count, busy, onAdd, onReview }: { count: number; busy?: boolean; onAdd: () => void; onReview: () => void }) {
  useScheme();
  if (!count) return null;
  return (
    <View style={styles.pickBar}>
      <PressableScale onPress={onAdd} disabled={busy} style={{ flex: 1 }} accessibilityLabel={`Add ${count} to itinerary. They land as planned, not booked`}>
        <Text style={styles.pickText}>{busy ? 'Adding…' : `Add ${count} to itinerary`}</Text>
        <Text style={styles.pickSub}>Lands as planned · nothing is booked</Text>
      </PressableScale>
      <PressableScale onPress={onReview} style={styles.review} accessibilityLabel="Review the picks">
        <Text style={styles.reviewText}>Review</Text>
      </PressableScale>
    </View>
  );
}

/** PickReviewSheet (board 4.5): day and time for every pick before they land. */
export function PickReviewSheet({ visible, tiles, off, onToggle, onClose, onAdd }: {
  visible: boolean; tiles: DraftTile[]; off: Set<string>; onToggle: (tile: DraftTile) => void; onClose: () => void; onAdd: () => void;
}) {
  useScheme();
  const count = tiles.filter((t) => !off.has(tileKey(t))).length;
  return (
    <Sheet visible={visible} title="Day and time for picks" onClose={onClose} size="medium"
      footer={
        <PressableScale onPress={onAdd} disabled={!count} style={[styles.sheetAdd, !count && { opacity: 0.5 }]} accessibilityLabel={`Add ${count} as planned`}>
          <Text style={styles.addText}>Add {count} as planned</Text>
        </PressableScale>
      }>
      <Text style={styles.muted}>They land on these days as planned. Nothing gets booked; you can move or remove any of them.</Text>
      {tiles.map((tile) => {
        const on = !off.has(tileKey(tile));
        return (
          <PressableScale key={tileKey(tile)} onPress={() => onToggle(tile)} style={styles.reviewRow}
            accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${tile.title} on ${prettyShort(tile.day)}`}>
            <View style={[styles.check, styles.checkSmall, on && styles.checkOn]}>{on ? <Icon name="checkmark" color={theme.mintInk} size={12} /> : null}</View>
            <View style={{ flex: 1 }}>
              <Text style={styles.lookTitle}>{tile.title}</Text>
              <Text style={styles.muted}>{[prettyShort(tile.day), tile.time].filter(Boolean).join(' · ')}</Text>
            </View>
          </PressableScale>
        );
      })}
    </Sheet>
  );
}

/** ChangeReceipt (board 4.6): what landed, Undo for 10 s, and a link to the itinerary. */
export function ChangeReceipt({ label, undone, onUndo, onView }: { label: string; undone?: boolean; onUndo?: () => void; onView: () => void }) {
  useScheme();
  const reduced = useReducedMotion();
  const [live, setLive] = useState(!!onUndo && !undone);
  const progress = useSharedValue(1);
  const bar = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  const started = useRef(false);
  useEffect(() => {
    if (!live || started.current) return;
    started.current = true;
    progress.value = withTiming(0, { duration: reduced ? 0 : 10_000, easing: Easing.linear });
    const t = setTimeout(() => setLive(false), 10_000);
    return () => clearTimeout(t);
  }, [live, progress, reduced]);
  return (
    <View style={{ gap: 8, marginLeft: 36 }}>
      <View style={styles.receipt}>
        <Icon name={undone ? 'arrow.uturn.backward' : 'checkmark'} color={theme.mint} size={16} />
        <Text style={styles.receiptText}>{undone ? 'Undone. Nothing was changed.' : label}</Text>
        {live && !undone && onUndo ? (
          <PressableScale onPress={onUndo} style={styles.undo} accessibilityLabel="Undo this change">
            <Icon name="arrow.uturn.backward" color={theme.ink} size={13} />
            <Text style={styles.undoText}>Undo</Text>
          </PressableScale>
        ) : null}
        {live && !undone ? <Animated.View style={[styles.countdown, bar]} /> : null}
      </View>
      {undone ? null : (
        <PressableScale onPress={onView} style={styles.viewLink} accessibilityLabel="View on itinerary">
          <Icon name="calendar" color={theme.ink} size={14} />
          <Text style={styles.ghostText}>View on itinerary</Text>
        </PressableScale>
      )}
    </View>
  );
}

/** FollowUpChips: at most three; tapping one sends it. */
export function FollowUpChips({ chips, onChip }: { chips: string[]; onChip: (chip: string) => void }) {
  useScheme();
  if (!chips.length) return null;
  return (
    <View style={styles.chips}>
      {chips.slice(0, 3).map((chip) => (
        <PressableScale key={chip} onPress={() => onChip(chip)} style={styles.chip} accessibilityLabel={`Send: ${chip}`}>
          <Text style={styles.chipText}>{chip}</Text>
        </PressableScale>
      ))}
    </View>
  );
}

/** ContextChip: what this chat is about (a row, a place). Tap the x to talk about the whole trip again. */
export function ContextChip({ label, onClear }: { label: string; onClear: () => void }) {
  useScheme();
  return (
    <View style={styles.context}>
      <Icon name="calendar" color={theme.muted} size={12} />
      <Text style={styles.sourceText} numberOfLines={1}>About {label}</Text>
      <PressableScale onPress={onClear} accessibilityLabel={`Stop talking about ${label}`} hitSlop={10}>
        <Icon name="xmark" color={theme.muted} size={11} />
      </PressableScale>
    </View>
  );
}

/** Composer: 56 px pill, mic hint, 44 px mint send button. */
export function Composer({ value, onChange, onSend, busy }: { value: string; onChange: (v: string) => void; onSend: () => void; busy: boolean }) {
  useScheme();
  const ready = value.trim().length > 0 && !busy;
  return (
    <View style={styles.composer}>
      <TextInput value={value} onChangeText={onChange} placeholder="Message Vyago" placeholderTextColor={theme.placeholder}
        style={styles.input} onSubmitEditing={onSend} returnKeyType="send" multiline={false} accessibilityLabel="Message Vyago" />
      <Icon name="mic" color={theme.muted} size={18} />
      <PressableScale onPress={onSend} disabled={!ready} style={[styles.send, !ready && { opacity: 0.45 }]} accessibilityLabel="Send">
        {busy ? <ActivityIndicator size="small" color={theme.mintInk} /> : <Icon name="arrow.up" color={theme.mintInk} size={18} />}
      </PressableScale>
    </View>
  );
}

export type Prefs = Record<string, unknown>;

const MEMORY_LABELS: [string, string][] = [
  ['travelling_party', 'Travels'], ['pace', 'Pace'], ['budget_level', 'Budget'], ['travel_style', 'Style'],
  ['interests', 'Likes'], ['food_preferences', 'Food'], ['accommodation_preferences', 'Stays'],
  ['climate', 'Climate'], ['stay_priority', 'Picks stays by'], ['flight_stops', 'Flights'], ['accessibility_notes', 'Access needs'],
];

function show(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (Array.isArray(value)) return value.length ? value.join(', ') : null;
  return String(value).replace(/_/g, ' ');
}

/** MemorySheet (board 4.7): what the companion uses about you, straight from your travel profile. */
export function MemorySheet({ visible, prefs, onClose, onEdit }: { visible: boolean; prefs: Prefs | null; onClose: () => void; onEdit: () => void }) {
  useScheme();
  const rows = MEMORY_LABELS.map(([key, label]) => [label, show(prefs?.[key])] as const).filter(([, v]) => v);
  return (
    <Sheet visible={visible} title="What I know about you" onClose={onClose} size="medium"
      footer={
        <PressableScale onPress={onEdit} style={styles.sheetGhost} accessibilityLabel="Edit your travel profile">
          <Text style={styles.ghostText}>Edit travel profile</Text>
        </PressableScale>
      }>
      <Text style={styles.muted}>I use only this and your trips. Change or clear any of it in your profile.</Text>
      {rows.length ? rows.map(([label, value]) => (
        <View key={label} style={styles.memoryRow}>
          <Text style={styles.memoryLabel}>{label}</Text>
          <Text style={styles.memoryValue}>{value}</Text>
        </View>
      )) : <Text style={styles.muted}>Nothing yet. Fill in your travel profile and I will plan around it.</Text>}
    </Sheet>
  );
}

/** TripSwitcherSheet (board 4.8). */
export function TripSwitcherSheet({ visible, trips, current, onPick, onClose }: {
  visible: boolean; trips: { id: string; title: string; sub?: string | null }[]; current: string | null;
  onPick: (id: string) => void; onClose: () => void;
}) {
  useScheme();
  return (
    <Sheet visible={visible} title="Talk about" onClose={onClose} size="medium">
      {trips.map((trip) => {
        const on = trip.id === current;
        return (
          <PressableScale key={trip.id} onPress={() => onPick(trip.id)} style={[styles.reviewRow, on && styles.tripOn]}
            accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={trip.title}>
            <View style={{ flex: 1 }}>
              <Text style={styles.lookTitle}>{trip.title}</Text>
              {trip.sub ? <Text style={styles.muted}>{trip.sub}</Text> : null}
            </View>
            {on ? <Icon name="checkmark" color={theme.mint} size={16} /> : null}
          </PressableScale>
        );
      })}
    </Sheet>
  );
}

export type ActivityCardData = {
  id: string; source: string; kind: string; title: string; day?: string | null; end_day?: string | null;
  time?: string | null; place?: string | null; status?: string | null; detail?: string | null;
};

const ACTIVITY_ICON: Record<string, string> = {
  plan: 'calendar', activity: 'figure.walk', food: 'fork.knife', meal: 'fork.knife', stay: 'bed.double.fill', hotel: 'bed.double.fill',
  flight: 'airplane', train: 'tram.fill', transport: 'car.fill', booking: 'doc.text', place: 'mappin.and.ellipse', saved_place: 'mappin.and.ellipse',
};
const SOURCE_LABEL: Record<string, string> = { itinerary: 'On your itinerary', booking: 'Booking', place: 'Saved place' };

function activityIcon(card: ActivityCardData) {
  return ACTIVITY_ICON[card.kind] ?? ACTIVITY_ICON[card.source] ?? 'sparkle';
}

function cardWhen(card: ActivityCardData) {
  if (!card.day) return card.time ?? null;
  const day = card.end_day && card.end_day !== card.day ? `${prettyShort(card.day)} – ${prettyShort(card.end_day)}` : prettyShort(card.day);
  return card.time ? `${day} · ${card.time}` : day;
}

function ActivityTile({ card, index, onOpen }: { card: ActivityCardData; index: number; onOpen: () => void }) {
  useScheme();
  const reduced = useReducedMotion();
  const enter = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (!reduced) enter.value = withTiming(1, { duration: 320 + index * 70, easing: Easing.out(Easing.cubic) });
  }, [enter, index, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: enter.value, transform: [{ translateY: (1 - enter.value) * 12 }] }));
  const when = cardWhen(card);
  return (
    <Animated.View style={style}>
      <PressableScale onPress={onOpen} style={styles.activity} accessibilityLabel={`${card.title}${when ? `, ${when}` : ''}. Open details`}>
        <View style={styles.activityIcon}><Icon name={activityIcon(card)} color={theme.clayDeep} size={16} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.lookTitle} numberOfLines={1}>{card.title}</Text>
          {when || card.place ? <Text style={styles.muted} numberOfLines={1}>{[when, card.place].filter(Boolean).join(' · ')}</Text> : null}
        </View>
        <Icon name="chevron.right" color={theme.muted} size={12} />
      </PressableScale>
    </Animated.View>
  );
}

/** Activity cards under a reply: the itinerary items, bookings and places the reply talks about. */
export function ActivityCards({ cards, onOpen }: { cards: ActivityCardData[]; onOpen: (card: ActivityCardData) => void }) {
  if (!cards.length) return null;
  return (
    <View style={{ marginLeft: 36, gap: 8 }}>
      {cards.map((card, index) => <ActivityTile key={`${card.source}-${card.id}`} card={card} index={index} onOpen={() => onOpen(card)} />)}
    </View>
  );
}

export function ActivitySheet({ card, onClose, onAsk, onView }: {
  card: ActivityCardData | null; onClose: () => void; onAsk: (card: ActivityCardData) => void; onView?: (card: ActivityCardData) => void;
}) {
  useScheme();
  const rows: [string, string | null | undefined][] = card ? [
    ['When', cardWhen(card)],
    ['Where', card.place],
    ['Status', card.status ? card.status.charAt(0).toUpperCase() + card.status.slice(1) : null],
    ['Details', card.detail],
  ] : [];
  return (
    <Sheet visible={!!card} title={card?.title ?? ''} onClose={onClose} size="medium"
      footer={card ? (
        <View style={{ gap: 8 }}>
          <PressableScale onPress={() => onAsk(card)} style={styles.sheetAdd} accessibilityLabel={`Ask about ${card.title}`}>
            <Text style={styles.addText}>Ask about this</Text>
          </PressableScale>
          {onView ? (
            <PressableScale onPress={() => onView(card)} style={styles.sheetGhost} accessibilityLabel="Open in the trip">
              <Text style={styles.ghostText}>Open in the trip</Text>
            </PressableScale>
          ) : null}
        </View>
      ) : undefined}>
      {card ? (
        <View style={{ gap: 4 }}>
          <View style={[styles.source, { marginBottom: 8 }]}>
            <Icon name={activityIcon(card)} color={theme.muted} size={12} />
            <Text style={styles.sourceText}>{SOURCE_LABEL[card.source] ?? card.source}</Text>
          </View>
          {rows.filter(([, value]) => value).map(([label, value]) => (
            <View key={label} style={styles.memoryRow}>
              <Text style={styles.memoryLabel}>{label}</Text>
              <Text style={styles.memoryValue}>{value}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Sheet>
  );
}

export type ConversationSummary = {
  id: string; title: string | null; travel_space_id: string | null; created_at: string; updated_at: string | null;
  closed: boolean; closed_reason: string | null;
};

function ago(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Past chats for the current trip; the newest first. Chats closed by a date change open read-only. */
export function HistorySheet({ visible, trip, chats, loading, current, onPick, onNew, onDelete, onClose }: {
  visible: boolean; trip: string | null; chats: ConversationSummary[]; loading: boolean; current: string | null;
  onPick: (chat: ConversationSummary) => void; onNew: () => void; onDelete: (chat: ConversationSummary) => void; onClose: () => void;
}) {
  useScheme();
  return (
    <Sheet visible={visible} title={trip ? `Chats · ${trip}` : 'Chats'} onClose={onClose} size="large"
      footer={(
        <PressableScale onPress={onNew} style={styles.sheetAdd} accessibilityLabel="Start a new chat">
          <Text style={styles.addText}>New chat</Text>
        </PressableScale>
      )}>
      {loading ? <ActivityIndicator color={theme.muted} style={{ marginVertical: 24 }} /> : null}
      {!loading && !chats.length ? <Text style={[styles.muted, { paddingVertical: 16 }]}>No chats for this trip yet.</Text> : null}
      {chats.map((chat) => {
        const on = chat.id === current;
        return (
          <PressableScale key={chat.id} onPress={() => onPick(chat)} style={[styles.reviewRow, on && styles.tripOn]}
            accessibilityLabel={`${chat.title ?? 'Untitled chat'}${chat.closed ? ', closed' : ''}`}>
            <Icon name={chat.closed ? 'lock' : 'bubble.left.and.bubble.right'} color={chat.closed ? theme.muted : theme.mint} size={16} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.lookTitle} numberOfLines={1}>{chat.title ?? 'Untitled chat'}</Text>
              <Text style={styles.muted} numberOfLines={1}>
                {chat.closed ? (chat.closed_reason === 'dates_changed' ? 'Closed · trip dates changed' : 'Closed') : ago(chat.updated_at ?? chat.created_at)}
              </Text>
            </View>
            <PressableScale onPress={() => onDelete(chat)} style={styles.ghostRound} accessibilityLabel={`Delete ${chat.title ?? 'chat'}`}>
              <Icon name="trash" color={theme.muted} size={14} />
            </PressableScale>
          </PressableScale>
        );
      })}
    </Sheet>
  );
}

/** Shown under a chat that was closed: it can be read but not continued. */
export function ClosedNote({ reason, onNew }: { reason: string | null; onNew: () => void }) {
  useScheme();
  return (
    <View style={styles.closed}>
      <Icon name="lock" color={theme.muted} size={14} />
      <Text style={[styles.muted, { flex: 1 }]}>
        {reason === 'dates_changed' ? 'The trip dates changed after this chat, so it is read-only. Start a new chat to plan the new dates.' : 'This chat is closed.'}
      </Text>
      <PressableScale onPress={onNew} style={styles.ghost} accessibilityLabel="Start a new chat">
        <Text style={styles.ghostText}>New chat</Text>
      </PressableScale>
    </View>
  );
}

const styles = createStyles(() => ({
  activity: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.card, borderWidth: 1, borderColor: theme.line2, backgroundColor: theme.surface },
  activityIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.clayBg, alignItems: 'center', justifyContent: 'center' },
  closed: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.card, backgroundColor: theme.surface2 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  tripPill: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: theme.surface2 },
  tripText: { ...text.row, color: theme.ink, flexShrink: 1 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.surface2, alignItems: 'center', justifyContent: 'center' },
  hi: { fontSize: 22, fontWeight: '800', color: theme.ink },
  muted: { ...text.detail, color: theme.muted },
  line: { fontSize: 22, fontWeight: '700', lineHeight: 29, color: theme.ink },
  eyebrow: { ...text.eyebrow, color: theme.muted },
  lookCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.card, backgroundColor: theme.surface2 },
  lookIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.clayBg, alignItems: 'center', justifyContent: 'center' },
  lookTitle: { ...text.row, color: theme.ink },
  user: { alignSelf: 'flex-end', maxWidth: '78%', backgroundColor: theme.mint, paddingHorizontal: 16, paddingVertical: 12,
    borderTopLeftRadius: 20, borderTopRightRadius: 20, borderBottomRightRadius: 6, borderBottomLeftRadius: 20 },
  userText: { ...text.body, color: theme.mintInk },
  botRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bot: { flex: 1, backgroundColor: theme.surface2, paddingHorizontal: 16, paddingVertical: 12,
    borderTopLeftRadius: 6, borderTopRightRadius: 20, borderBottomRightRadius: 20, borderBottomLeftRadius: 20 },
  botText: { ...text.body, color: theme.ink },
  steps: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: theme.surface2 },
  stepsText: { ...text.detail, color: theme.muted },
  option: { width: 248, borderRadius: 18, borderWidth: 1.5, borderColor: theme.line2, backgroundColor: theme.surface, overflow: 'hidden' },
  optionOn: { borderColor: theme.mint, shadowColor: theme.mint, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  optionPhoto: { height: 104, backgroundColor: theme.surface3, alignItems: 'center', justifyContent: 'center' },
  check: { position: 'absolute', top: 10, right: 10, width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: theme.onAccent,
    backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' },
  checkSmall: { position: 'relative', top: 0, right: 0, width: 24, height: 24, borderColor: theme.line2, backgroundColor: 'transparent' },
  checkOn: { backgroundColor: theme.mint, borderColor: theme.mint },
  optionName: { fontSize: 15, fontWeight: '700', color: theme.ink },
  time: { ...text.detail, color: theme.ink },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 36, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: theme.mint },
  addOff: { backgroundColor: theme.surface2 },
  addText: { ...text.label, fontSize: 14, color: theme.mintInk },
  ghost: { height: 36, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: theme.surface2, justifyContent: 'center' },
  ghostRound: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.surface2, alignItems: 'center', justifyContent: 'center' },
  ghostText: { ...text.label, fontSize: 14, color: theme.ink },
  source: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: theme.surface2 },
  sourceText: { ...text.label, color: theme.muted, flexShrink: 1 },
  pickBar: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, paddingLeft: 16, borderRadius: radius.card, backgroundColor: theme.mint },
  pickText: { ...text.row, color: theme.mintInk },
  pickSub: { ...text.detail, color: theme.mintInk, opacity: 0.8 },
  review: { height: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: theme.mintInk, justifyContent: 'center' },
  reviewText: { ...text.label, fontSize: 14, color: theme.mint },
  sheetAdd: { height: 48, borderRadius: radius.pill, backgroundColor: theme.mint, alignItems: 'center', justifyContent: 'center' },
  sheetGhost: { height: 48, borderRadius: radius.pill, backgroundColor: theme.surface2, alignItems: 'center', justifyContent: 'center' },
  reviewRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 12, borderRadius: radius.row },
  tripOn: { backgroundColor: theme.mossFill },
  receipt: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.card, backgroundColor: theme.mossFill, overflow: 'hidden' },
  receiptText: { ...text.row, color: theme.ink, flex: 1 },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: theme.surface },
  undoText: { ...text.label, fontSize: 14, color: theme.ink },
  countdown: { position: 'absolute', left: 0, bottom: 0, height: 3, backgroundColor: theme.mint },
  viewLink: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: theme.surface2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1.5, borderColor: theme.coralLine, backgroundColor: theme.surface2 },
  chipText: { ...text.row, fontSize: 14, color: theme.ink },
  context: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: theme.surface2 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 56, paddingLeft: 18, paddingRight: 6, borderRadius: 28, borderWidth: 1, borderColor: theme.line2, backgroundColor: theme.surface2 },
  input: { flex: 1, ...text.body, color: theme.ink },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.mint, alignItems: 'center', justifyContent: 'center' },
  memoryRow: { flexDirection: 'row', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.line },
  memoryLabel: { ...text.detail, color: theme.muted, width: 110 },
  memoryValue: { ...text.body, color: theme.ink, flex: 1 },
}));
