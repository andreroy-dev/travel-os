/**
 * Itinerary building blocks for the Vyago redesign (spec sections 3.1 to 3.5). Rows have no card and no
 * border: a time column, a rail with a status dot, a 40 px tile, and the words. Status always shows as an
 * icon plus a word, never by colour alone.
 */
import { Image } from 'expo-image';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useRef } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { PressableScale, useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { radius, size, text, theme } from '@/components/tokens';
import { STATUS_LABEL, type RowFilter, type RowStatus } from '@/lib/rowStatus';

/** Item kind → SF Symbol (spec 3.1). */
export function kindIcon(kind: string, tab?: string | null): SFSymbol {
  const k = (tab || kind || '').toLowerCase();
  if (k.includes('flight')) return 'airplane';
  if (k.includes('stay') || k.includes('accommodation') || k.includes('hotel')) return 'bed.double';
  if (k.includes('food') || k.includes('meal') || k.includes('restaurant') || k.includes('dining')) return 'fork.knife';
  if (k.includes('train') || k.includes('bus') || k.includes('transport') || k.includes('journey')) return 'tram';
  if (k.includes('activity') || k.includes('event') || k.includes('ticket')) return 'ticket';
  if (k.includes('vote') || k.includes('decision')) return 'person.2';
  return 'mappin';
}

function Icon({ name, color, size: s = 14 }: { name: string; color: string; size?: number }) {
  return (
    <SymbolView
      name={name as SFSymbol}
      tintColor={color}
      size={s}
      fallback={<View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: color, opacity: 0.35 }} />}
    />
  );
}

/** Spec 2.x status label: icon + word. */
export function StatusLabel({ status, suffix }: { status: RowStatus; suffix?: string }) {
  useScheme();
  const { label, icon } = STATUS_LABEL[status];
  const look = {
    booked: [styles.labelBooked, theme.mintInk],
    confirmed: [styles.labelConfirmed, theme.mint],
    planned: [styles.labelPlanned, theme.clayDeep],
    done: [styles.labelDone, theme.muted],
    toDecide: [styles.labelDecide, theme.clayDeep],
  } as const;
  const [box, color] = look[status];
  return (
    <View style={[styles.label, box]} accessibilityLabel={label}>
      <Icon name={icon} color={color} size={11} />
      <Text style={[styles.labelText, { color }]}>{`${label}${suffix ? ` ${suffix}` : ''}`}</Text>
    </View>
  );
}

/** A small neutral chip (e.g. "Booking import"). */
export function RowChip({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'coral' }) {
  useScheme();
  return (
    <View style={[styles.label, tone === 'coral' ? styles.labelNew : styles.labelDone]}>
      <Text style={[styles.labelText, { color: tone === 'coral' ? theme.coralInk : theme.muted }]}>{label}</Text>
    </View>
  );
}

function RailDot({ status }: { status: RowStatus }) {
  useScheme();
  if (status === 'booked') return <View style={[styles.dot, { backgroundColor: theme.mint }]} />;
  if (status === 'confirmed') return <View style={[styles.dot, { borderWidth: 2, borderColor: theme.mint, backgroundColor: theme.paper }]} />;
  if (status === 'toDecide') return <View style={[styles.dot, { backgroundColor: theme.clay }]} />;
  if (status === 'done') return <View style={[styles.dot, { backgroundColor: theme.line2 }]} />;
  return <View style={[styles.dot, { borderWidth: 2, borderStyle: 'dashed', borderColor: theme.clayDeep, backgroundColor: theme.paper }]} />;
}

/** 40×40 tile: the place photo with a kind badge, or the kind icon on surface2. */
export function RowTile({ photo, icon, size: s = 40 }: { photo?: string | null; icon: SFSymbol; size?: number }) {
  useScheme();
  if (photo) {
    return (
      <View style={{ width: s, height: s, borderRadius: radius.icon, overflow: 'hidden' }}>
        <Image source={{ uri: photo }} style={{ width: s, height: s }} contentFit="cover" />
        <View style={styles.badge}>
          <Icon name={icon} color="#FFFFFF" size={10} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ width: s, height: s, borderRadius: radius.icon, backgroundColor: theme.surface2, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} color={theme.muted} size={s * 0.45} />
    </View>
  );
}

/** Spec 3.1 ItineraryRow. */
export function ItineraryRow({
  time,
  title,
  detail,
  status,
  icon,
  photo,
  extras,
  last,
  onPress,
  onLongPress,
}: {
  time: string;
  title: string;
  detail?: string | null;
  status: RowStatus;
  icon: SFSymbol;
  photo?: string | null;
  extras?: React.ReactNode;
  last?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  useScheme();
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityLabel={`${time || 'Any time'}, ${title}, ${STATUS_LABEL[status].label}`}
      style={[styles.row, status === 'done' && { opacity: 0.55 }]}>
      <Text style={styles.time}>{time}</Text>
      <View style={styles.rail}>
        <View style={[styles.railLine, status === 'planned' ? styles.railDotted : status === 'booked' ? styles.railBooked : null, last && { bottom: '50%' }]} />
        <RailDot status={status} />
      </View>
      <View style={styles.content}>
        <RowTile photo={photo} icon={icon} />
        <View style={styles.words}>
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          {detail ? <Text style={styles.detail} numberOfLines={1}>{detail}</Text> : null}
          <View style={styles.extras}>
            <StatusLabel status={status} />
            {extras}
          </View>
        </View>
      </View>
    </PressableScale>
  );
}

/** Spec 3.2 NightBand: "Stay · night 1 of 5", or an overnight flight. */
export function NightBand({ label, transit, onPress }: { label: string; transit?: boolean; onPress?: () => void }) {
  useScheme();
  return (
    <PressableScale onPress={onPress} disabled={!onPress} accessibilityLabel={label} style={styles.band}>
      <Icon name={transit ? 'airplane' : 'moon.fill'} color={theme.muted} size={14} />
      <Text style={styles.bandText} numberOfLines={1}>{label}</Text>
      {onPress ? <Icon name="chevron.right" color={theme.muted} size={11} /> : null}
    </PressableScale>
  );
}

/** Spec 3.2 OpenSlot: a dashed gap you can fill. */
export function OpenSlot({ label, onPress }: { label: string; onPress: () => void }) {
  useScheme();
  return (
    <PressableScale onPress={onPress} accessibilityLabel={label} style={styles.open}>
      <Icon name="plus" color={theme.muted} size={13} />
      <Text style={styles.openText} numberOfLines={1}>{label}</Text>
    </PressableScale>
  );
}

/** Spec 3.2 GapAlert: missing travel or a night with nowhere to stay. */
export function GapAlert({ label, icon = 'tram', onPress }: { label: string; icon?: string; onPress: () => void }) {
  useScheme();
  return (
    <PressableScale onPress={onPress} accessibilityLabel={`${label}. Sort out`} style={styles.gap}>
      <Icon name={icon} color={theme.danger} size={14} />
      <Text style={styles.gapText} numberOfLines={1}>{label}</Text>
      <Text style={styles.gapAction}>Sort out ›</Text>
    </PressableScale>
  );
}

/** Spec 3.3 DayHeader. */
export function DayHeader({ weekday, sub, today, confirmed }: { weekday: string; sub: string; today?: boolean; confirmed?: boolean }) {
  useScheme();
  return (
    <View style={styles.dayHead} accessibilityRole="header">
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={styles.dayName}>{weekday}</Text>
          {today ? <Text style={styles.today}>TODAY</Text> : null}
        </View>
        <Text style={styles.daySub}>{sub}</Text>
      </View>
      {confirmed ? (
        <View style={styles.dayOk}>
          <Icon name="checkmark.circle.fill" color={theme.mint} size={14} />
          <Text style={styles.dayOkText}>Day confirmed</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Spec 3.3 CityBand: tap to fold that city. */
export function CityBand({ city, sub, open, onPress }: { city: string; sub: string; open: boolean; onPress: () => void }) {
  useScheme();
  return (
    <PressableScale onPress={onPress} accessibilityLabel={`${city}, ${sub}`} accessibilityState={{ checked: open }} style={styles.city}>
      <Icon name="mappin" color={theme.mint} size={16} />
      <View style={{ flex: 1 }}>
        <Text style={styles.cityName}>{city}</Text>
        <Text style={styles.citySub}>{sub}</Text>
      </View>
      <Icon name={open ? 'chevron.up' : 'chevron.down'} color={theme.muted} size={12} />
    </PressableScale>
  );
}

export type DayPill = { date: string; weekday: string; day: string; gaps: boolean; dim?: boolean };

/** Spec 3.3 DayPills: scrolls the active day into view. */
export function DayPills({ days, active, onPick }: { days: DayPill[]; active: string | null; onPick: (date: string) => void }) {
  useScheme();
  const ref = useRef<{ scrollTo: (o: { x: number; animated: boolean }) => void } | null>(null);
  useEffect(() => {
    const index = days.findIndex((d) => d.date === active);
    if (index > 2) ref.current?.scrollTo({ x: (index - 2) * 54, animated: true });
  }, [active, days]);
  return (
    <ScrollView ref={ref as never} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
      {days.map((d) => {
        const on = d.date === active;
        return (
          <PressableScale
            key={d.date}
            onPress={() => onPick(d.date)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${d.weekday} ${d.day}${d.gaps ? ', has gaps' : ''}`}
            style={[styles.pill, on && styles.pillOn, d.dim && !on && { opacity: 0.4 }]}>
            <Text style={[styles.pillWeek, on && { color: theme.mintInk }]}>{d.weekday.slice(0, 3).toUpperCase()}</Text>
            <Text style={[styles.pillDay, on && { color: theme.mintInk }]}>{d.day}</Text>
            <View style={[styles.pillDot, { backgroundColor: on ? theme.mintInk : d.gaps ? theme.clayDeep : theme.mint }]} />
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

const FILTERS: { key: RowFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'booked', label: 'Booked' },
  { key: 'toDecide', label: 'To decide' },
  { key: 'open', label: 'Open' },
];

/** Spec 3.3 SummaryStrip: counts that double as filters. */
export function SummaryStrip({ counts, active, onPick }: { counts: Record<RowFilter, number>; active: RowFilter; onPick: (f: RowFilter) => void }) {
  useScheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
      {FILTERS.map((f) => {
        const on = f.key === active;
        return (
          <PressableScale
            key={f.key}
            onPress={() => onPick(on && f.key !== 'all' ? 'all' : f.key)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={[styles.filter, on && styles.filterOn]}>
            <Text style={[styles.filterText, on && { color: theme.mintInk }]}>{`${f.label} ${counts[f.key]}`}</Text>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

/** Spec 3.4 AttentionRow. Hidden when there is nothing to sort out. */
export function AttentionRow({ count, onPress }: { count: number; onPress: () => void }) {
  useScheme();
  if (count <= 0) return null;
  return (
    <PressableScale onPress={onPress} accessibilityLabel={`Needs attention, ${count}`} style={styles.attention}>
      <Icon name="exclamationmark.triangle.fill" color={theme.danger} size={15} />
      <Text style={styles.attentionText}>Needs attention</Text>
      <View style={styles.attentionCount}>
        <Text style={styles.attentionCountText}>{count}</Text>
      </View>
      <Icon name="chevron.right" color={theme.danger} size={12} />
    </PressableScale>
  );
}

/** The coral Vyago avatar; breathes slowly unless Reduce Motion is on. */
export function VyagoAvatar({ size: s = 40, breathe }: { size?: number; breathe?: boolean }) {
  useScheme();
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!breathe || reduced) return;
    scale.value = withRepeat(withSequence(withTiming(1.06, { duration: 1400 }), withTiming(1, { duration: 1400 })), -1);
  }, [breathe, reduced, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[{ width: s, height: s, borderRadius: s / 2, backgroundColor: theme.clay, alignItems: 'center', justifyContent: 'center' }, animated]}>
      <Icon name="sparkles" color={theme.coralInk} size={s * 0.45} />
    </Animated.View>
  );
}

/** Spec 3.5 AskBar. */
export function AskBar({ hint = 'Ask Vyago about this trip', onPress }: { hint?: string; onPress: () => void }) {
  useScheme();
  return (
    <PressableScale onPress={onPress} accessibilityLabel={hint} style={styles.ask}>
      <VyagoAvatar breathe />
      <Text style={styles.askHint} numberOfLines={1}>{hint}</Text>
      <Icon name="mic" color={theme.muted} size={18} />
    </PressableScale>
  );
}

const styles = createStyles(() => ({
  label: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  labelText: { ...text.label },
  labelBooked: { backgroundColor: theme.mint },
  labelConfirmed: { backgroundColor: theme.mossFill },
  labelPlanned: { borderWidth: 1, borderStyle: 'dashed', borderColor: theme.clayDeep },
  labelDone: { backgroundColor: theme.surface2 },
  labelDecide: { backgroundColor: theme.clayBg },
  labelNew: { backgroundColor: theme.clay },
  badge: { position: 'absolute', right: 2, bottom: 2, width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', minHeight: size.rowMin },
  time: { width: 46, ...text.detail, fontWeight: '700', color: theme.ink, paddingTop: 12 },
  rail: { width: 22, alignItems: 'center' },
  railLine: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: theme.line },
  railBooked: { backgroundColor: theme.mint },
  railDotted: { width: 0, borderLeftWidth: 2, borderStyle: 'dotted', borderColor: theme.line2, backgroundColor: 'transparent' },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 15 },
  content: { flex: 1, flexDirection: 'row', gap: 12, paddingVertical: 10, paddingLeft: 6, borderBottomWidth: 1, borderBottomColor: theme.line },
  words: { flex: 1, gap: 3 },
  title: { ...text.row, color: theme.ink },
  detail: { ...text.detail, color: theme.muted },
  extras: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 3 },
  band: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36, borderRadius: radius.icon, backgroundColor: theme.card, paddingHorizontal: 12, marginLeft: 68, marginVertical: 4 },
  bandText: { flex: 1, ...text.detail, color: theme.muted },
  open: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: radius.icon, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.line2, paddingHorizontal: 12, marginLeft: 68, marginVertical: 4 },
  openText: { flex: 1, ...text.detail, color: theme.muted },
  gap: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: radius.icon, backgroundColor: theme.dangerBg, paddingHorizontal: 12, marginVertical: 4 },
  gapText: { flex: 1, ...text.detail, fontWeight: '600', color: theme.ink },
  gapAction: { ...text.label, color: theme.danger },
  dayHead: { flexDirection: 'row', alignItems: 'flex-end', paddingTop: 14, paddingBottom: 6 },
  dayName: { fontSize: 17, fontWeight: '800', color: theme.ink },
  today: { ...text.eyebrow, color: theme.clayDeep },
  daySub: { fontSize: 13, fontWeight: '600', color: theme.muted },
  dayOk: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dayOkText: { ...text.label, color: theme.mint },
  city: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.header, borderRadius: 16, padding: 14, marginTop: 10 },
  cityName: { ...text.section, color: theme.ink },
  citySub: { ...text.detail, color: theme.muted },
  pills: { gap: 8, paddingVertical: 6, paddingHorizontal: 16 },
  pill: { width: 46, height: 56, borderRadius: 14, backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center', gap: 1 },
  pillOn: { backgroundColor: theme.mint },
  pillWeek: { fontSize: 10, fontWeight: '700', color: theme.muted },
  pillDay: { fontSize: 16, fontWeight: '800', color: theme.ink },
  pillDot: { width: 4, height: 4, borderRadius: 2, marginTop: 2 },
  strip: { gap: 8, paddingVertical: 4, paddingHorizontal: 16 },
  filter: { borderRadius: radius.pill, borderWidth: 1, borderColor: theme.line2, paddingHorizontal: 12, paddingVertical: 7 },
  filterOn: { backgroundColor: theme.mint, borderColor: theme.mint },
  filterText: { ...text.label, color: theme.ink },
  attention: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, borderRadius: radius.row, backgroundColor: theme.dangerBg, paddingHorizontal: 14 },
  attentionText: { flex: 1, ...text.row, color: theme.ink },
  attentionCount: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: theme.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  attentionCountText: { ...text.label, color: theme.card },
  ask: {
    flexDirection: 'row', alignItems: 'center', gap: 12, height: size.askBar, borderRadius: radius.pill, backgroundColor: theme.surface2,
    borderWidth: 1, borderColor: theme.line2, paddingLeft: 8, paddingRight: 18,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
  askHint: { flex: 1, ...text.body, color: theme.muted },
}));

/** Top bar shared by the trip's own pages (Itinerary, Bookings, Calendar, Places): back, title over trip · dates, one action. */
export function TripPageHeader({
  title,
  sub,
  onBack,
  action,
}: {
  title: string;
  sub?: string | null;
  onBack: () => void;
  action?: { icon: SFSymbol; label: string; onPress: () => void };
}) {
  useScheme();
  return (
    <View style={pageStyles.pageTop}>
      <PressableScale accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={pageStyles.pageBtn}>
        <Icon name="chevron.left" color={theme.ink} size={18} />
      </PressableScale>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text style={pageStyles.pageTitle}>{title}</Text>
        {sub ? <Text style={pageStyles.pageSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {action ? (
        <PressableScale accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress} style={pageStyles.pageBtn}>
          <Icon name={action.icon} color={theme.ink} size={18} />
        </PressableScale>
      ) : (
        <View style={pageStyles.pageBtn} />
      )}
    </View>
  );
}

const pageStyles = createStyles(() => ({
  pageTop: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, gap: 8 },
  pageBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pageTitle: { ...text.section, color: theme.ink },
  pageSub: { ...text.detail, color: theme.muted },
}));

/** Tab bar height above the safe area (spec: 84 tall in all, with a 60 px centre button). */
export const TRIP_TAB_BAR = 56;

type TripTab = 'home' | 'discover' | 'spaces' | 'profile';

/**
 * Spec 1.1: the trip space keeps the app's tab bar, with Spaces selected, so Home, Discover,
 * the companion and Profile stay one tap away. The trip space itself lives in the root stack,
 * so this draws the same bar and switches tabs through the router.
 */
export function TripTabBar({
  bottomInset,
  showCompanion,
  onTab,
  onCompanion,
}: {
  bottomInset: number;
  showCompanion: boolean;
  onTab: (tab: TripTab) => void;
  onCompanion: () => void;
}) {
  useScheme();
  const item = (tab: TripTab, label: string, icon: SFSymbol) => {
    const on = tab === 'spaces';
    return (
      <PressableScale
        key={tab}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={tab === 'spaces' ? 'Travel Spaces' : label}
        onPress={() => onTab(tab)}
        style={tabStyles.item}>
        <Icon name={icon} color={on ? theme.moss : theme.muted} size={22} />
        <Text style={[tabStyles.label, { color: on ? theme.moss : theme.muted }]}>{label}</Text>
      </PressableScale>
    );
  };
  return (
    <View style={[tabStyles.bar, { height: TRIP_TAB_BAR + bottomInset, paddingBottom: bottomInset }]}>
      {item('home', 'Home', 'house.fill')}
      {item('discover', 'Discover', 'magnifyingglass')}
      {showCompanion ? (
        <PressableScale accessibilityRole="button" accessibilityLabel="Ask Vyago" onPress={onCompanion} style={tabStyles.item}>
          <View style={tabStyles.centre}>
            <Icon name="sparkles" color={theme.onClay} size={24} />
          </View>
        </PressableScale>
      ) : null}
      {item('spaces', 'Spaces', 'briefcase.fill')}
      {item('profile', 'Profile', 'person.fill')}
    </View>
  );
}

const tabStyles = createStyles(() => ({
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', backgroundColor: theme.tabBar, borderTopWidth: 1, borderTopColor: theme.line },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 44 },
  label: { fontSize: 12, fontWeight: '700' },
  centre: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: theme.clay, alignItems: 'center', justifyContent: 'center',
    marginTop: -22, borderWidth: 4, borderColor: theme.paper,
  },
}));
