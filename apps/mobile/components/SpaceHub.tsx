import { goBack } from '@/lib/nav';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { Appear, PressableScale, SharedTitle } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { AlertButton } from '@/components/TripAlerts';
import { Button, IconTile, ListRow, Muted, RowGroup, theme } from '@/components/ui';
import type { Tint } from '@/components/tokens';
import { useAiEnabled } from '@/lib/aiEnabled';
import { prettyDay } from '@/lib/dates';
import { tap } from '@/lib/haptics';
import type { Situation, TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

export type SpaceSummary = Situation & {
  documents?: number;
  booked_costs?: { currency: string; amount: string; count: number }[];
};

function Icon({ name, color, size = 20 }: { name: SFSymbol; color: string; size?: number }) {
  useScheme();
  return (
    <SymbolView name={name} tintColor={color} size={size} fallback={<View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: 0.25 }} />} />
  );
}

function Progress({ value }: { value: number }) {
  useScheme();
  const width = useAnimatedStyle(() => ({ width: withTiming(`${Math.max(0, Math.min(1, value)) * 100}%`, { duration: 600 }) }));
  return (
    <View style={styles.track}>
      <Animated.View style={[styles.fill, width]} />
    </View>
  );
}

/**
 * Top of a Travel Space: who/where/when, live progress, two primary actions (add a booking,
 * import one), the core modules as tiles and the rest behind "More tools".
 * Less frequent actions (add travel, Gmail sync, edit, invite, merge, archive) live behind •••.
 */
type MenuRow = readonly [string, string, () => void];

const isDanger = (label: string) => label.startsWith('Archive') || label.startsWith('Leave');

export function SpaceHub({
  space,
  summary,
  gmail,
  syncing,
  onSync,
  onArchive,
  onRestore,
  canLeave = false,
  onLeave,
  alerts = 0,
  onAlerts,
}: {
  space: TravelSpace;
  summary: SpaceSummary | null;
  gmail: string;
  syncing: boolean;
  onSync: () => void;
  onArchive: () => void;
  onRestore: () => void;
  /** True for a member who is not the owner: they get "Leave trip" instead of owner-only actions. */
  canLeave?: boolean;
  onLeave?: () => void;
  /** Things on the trip that need an answer; shows a bell with this count beside •••. */
  alerts?: number;
  onAlerts?: () => void;
}) {
  useScheme();
  const router = useRouter();
  const [more, setMore] = useState(false);
  const [allTools, setAllTools] = useState(false);
  const aiOn = useAiEnabled();
  const id = space.id;
  const s = summary ?? {};
  const nights = s.nights;
  const archived = space.status === 'archived';
  const longStay = ['long_stay', 'relocation', 'open_ended'].includes(space.kind) || (s.total_days ?? 0) > 21;
  const go = (path: string) => {
    tap();
    router.push(path as '/wallet');
  };

  const approx = space.approx_month
    ? new Date(Number(space.approx_month.slice(0, 4)), Number(space.approx_month.slice(5)) - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    : null;
  const when =
    s.days_until != null
      ? `In ${s.days_until} ${s.days_until === 1 ? 'day' : 'days'}`
      : s.day_number != null && s.total_days
        ? s.day_number > s.total_days
          ? 'Finished'
          : `Day ${s.day_number} of ${s.total_days}`
        : s.day_number != null
          ? `Day ${s.day_number}`
          : approx ? `Around ${approx}` : 'No dates yet';
  const spentRow = s.money?.[0];
  const booked = s.booked_costs?.[0];
  const openNights = (nights?.gaps ?? []).reduce((sum, gap) => sum + gap.nights, 0);

  const isGroup = Boolean(space.is_group);
  const groupOnly = ['people', 'decisions', 'activity'];
  const kindName: Record<string, string> = { long_stay: 'Long stay', relocation: 'Move', open_ended: 'Open-ended', business: 'Work' };
  const tripType = [isGroup ? 'Group trip' : 'Solo trip', kindName[space.kind]].filter(Boolean).join(' · ');
  const allTiles: { key: string; label: string; value: string; icon: SFSymbol; tint: Tint; onPress: () => void }[] = [
    {
      // One Money place (UI/UX plan 4): a group trip opens the shared ledger, a solo trip the spending overview.
      key: 'money',
      label: 'Money',
      value: isGroup
        ? 'Shared costs and who owes whom'
        : booked
          ? `${booked.currency} ${booked.amount} booked`
          : spentRow
            ? `${spentRow.currency} ${spentRow.combined} this month`
            : 'Track spending',
      icon: 'creditcard.fill',
      tint: 'teal',
      onPress: () => go(isGroup ? `/ledger/${id}` : `/expenses?space=${id}`),
    },
    { key: 'people', label: 'People', value: 'Members and invite links', icon: 'person.2.fill', tint: 'rose', onPress: () => go(`/people/${id}`) },
    {
      key: 'docs',
      label: 'Documents',
      value: s.documents ? `${s.documents} saved` : 'Passport, visas, tickets',
      icon: 'doc.text.fill',
      tint: 'plum',
      onPress: () => go(`/wallet?space=${id}`),
    },
    { key: 'map', label: 'Map', value: 'Your itinerary', icon: 'map.fill', tint: 'sky', onPress: () => go(`/map?space=${id}&mode=itinerary`) },
    {
      key: 'packing',
      label: 'Packing',
      value: s.packing?.total ? `${s.packing.packed} of ${s.packing.total} packed` : 'Start a list',
      icon: 'suitcase.fill',
      tint: 'coral',
      onPress: () => go(`/tools?space=${id}`),
    },
    { key: 'decisions', label: 'Decisions', value: 'Suggest, vote, book', icon: 'checkmark.seal.fill', tint: 'sun', onPress: () => go(`/decisions/${id}`) },
    { key: 'planner', label: 'Plan with AI', value: 'Draft stays and days to vote on', icon: 'sparkles', tint: 'coral', onPress: () => go(`/planner/${id}`) },
    {
      key: 'photos',
      label: 'Memories',
      value: s.photos ? `${s.photos} ${s.photos === 1 ? 'photo' : 'photos'}` : 'Photos and journal',
      icon: 'photo.fill.on.rectangle.fill',
      tint: 'rose',
      onPress: () => go(`/memories/${id}`),
    },
    {
      key: 'living',
      label: longStay ? 'Local life' : 'Visa and costs',
      value: longStay ? 'Rent, gyms, coworking, visa days' : 'Stay days and monthly costs',
      icon: 'house.fill',
      tint: 'sage',
      onPress: () => go(`/living/${id}`),
    },
    { key: 'activity', label: 'Activity', value: 'Who changed what', icon: 'clock.arrow.circlepath', tint: 'stone', onPress: () => go(`/activity/${id}`) },
  ];
  // Six tiles at most on the trip screen (UI/UX plan 5); the rest sit in the More sheet.
  const available = allTiles.filter((t) => (isGroup || !groupOnly.includes(t.key)) && (aiOn || t.key !== 'planner'));
  const tiles = available.slice(0, 6);
  const extraTiles = available.slice(6);
  const gmailLabel = syncing ? 'Syncing Gmail…' : gmail === 'connected' ? 'Sync Gmail now' : 'Connect Gmail';

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <PressableScale onPress={() => goBack()} style={styles.glass}>
            <Text style={styles.glassLabel}>‹</Text>
          </PressableScale>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {onAlerts ? <AlertButton count={alerts} onPress={onAlerts} onHero /> : null}
            <PressableScale
              onPress={() => {
                tap();
                setMore(true);
              }}
              style={styles.glass}
              accessibilityLabel="More options">
              <Text style={styles.glassLabel}>•••</Text>
            </PressableScale>
          </View>
        </View>
        <View style={styles.pills}>
          <View style={styles.statusPill}>
            <Text style={styles.statusText}>{space.status}</Text>
          </View>
          <View style={styles.typePill} accessibilityLabel={`Trip type: ${tripType}`}>
            <Text style={styles.typeText}>{tripType}</Text>
          </View>
        </View>
        <SharedTitle tag={`space-${id}`} style={styles.title}>
          {space.title}
        </SharedTitle>
        <Text style={styles.meta}>
          {[
            space.destination_name,
            space.start_date ? `${prettyDay(space.start_date)}${space.end_date ? ` → ${prettyDay(space.end_date)}` : ' · open-ended'}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{when}</Text>
            <Text style={styles.statLabel}>Timeline</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{nights ? `${nights.covered}/${nights.total}` : '-'}</Text>
            <Text style={styles.statLabel}>Nights sorted</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{s.bookings ? s.bookings.confirmed : '-'}</Text>
            <Text style={styles.statLabel}>Bookings</Text>
          </View>
        </View>
        {nights && nights.total > 0 ? (
          <View style={{ gap: 6 }}>
            <Progress value={nights.covered / nights.total} />
            <Text style={styles.progressText}>
              {openNights === 0 ? 'Somewhere to stay every night' : `${openNights} ${openNights === 1 ? 'night' : 'nights'} still open`}
            </Text>
          </View>
        ) : null}
      </View>

      {archived ? (
        <View style={styles.archived}>
          <Text style={styles.tileLabel}>This space is archived</Text>
          <Muted>Hidden from your trips. Everything inside it is kept.</Muted>
          {canLeave ? (
            <Muted>Only the trip owner can restore it.</Muted>
          ) : (
            <PressableScale onPress={onRestore} style={styles.restore}>
              <Text style={styles.restoreText}>Restore to active</Text>
            </PressableScale>
          )}
        </View>
      ) : null}

      {!archived ? (
        <View style={styles.actions}>
          <View style={{ flex: 1 }}>
            <Button label="Add booking" onPress={() => go(`/new-booking?space=${id}`)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Import" tone="quiet" onPress={() => go(`/import-confirmation?space=${id}`)} />
          </View>
        </View>
      ) : null}

      <View style={styles.grid}>
        {tiles.map((tile, index) => (
          <View key={tile.key} style={styles.cell}>
            <Appear index={index}>
              <PressableScale onPress={tile.onPress} style={styles.tile}>
                <IconTile icon={tile.icon} tint={tile.tint} size={34} />
                <Text style={styles.tileLabel}>{tile.label}</Text>
                <Text style={styles.tileValue} numberOfLines={2}>
                  {tile.value}
                </Text>
              </PressableScale>
            </Appear>
          </View>
        ))}
      </View>
      {extraTiles.length ? (
        <PressableScale
          onPress={() => {
            tap();
            setAllTools(true);
          }}
          style={styles.moreTools}
          accessibilityLabel="More for this trip">
          <Text style={styles.moreToolsText}>More · {extraTiles.map((t) => t.label).join(', ')}</Text>
        </PressableScale>
      ) : null}

      <Sheet visible={allTools} title="More for this trip" onClose={() => setAllTools(false)}>
        <RowGroup>
          {extraTiles.map((tile) => (
            <ListRow
              key={tile.key}
              title={tile.label}
              subtitle={tile.value}
              leading={<IconTile icon={tile.icon} tint={tile.tint} size={32} />}
              chevron
              onPress={() => {
                setAllTools(false);
                tile.onPress();
              }}
            />
          ))}
        </RowGroup>
      </Sheet>

      <Sheet visible={more} title={space.title} onClose={() => setMore(false)}>
        {(
          [
            ['Add travel between places', 'tram.fill', () => go(`/add-journey?spaceId=${id}`)],
            [gmailLabel, 'envelope.fill', () => (gmail === 'connected' ? (syncing ? undefined : onSync()) : go('/gmail'))],
            ['Edit name, dates and destination', 'pencil', () => go(`/new-space?id=${id}`)],
            [isGroup ? 'Invite people' : 'Make it a group trip and invite people', 'person.badge.plus', () => go(`/people/${id}`)],
            // Merging, archiving and restoring are the owner's; anyone else can leave the trip.
            ...(canLeave
              ? [['Leave trip', 'rectangle.portrait.and.arrow.right', () => onLeave?.()] as MenuRow]
              : [
                  ['Merge another space into this one', 'arrow.triangle.merge', () => go(`/merge-space?id=${id}`)] as MenuRow,
                  (archived
                    ? ['Restore to active', 'arrow.uturn.backward', onRestore]
                    : ['Archive space', 'archivebox', onArchive]) as MenuRow,
                ]),
          ] as MenuRow[]
        ).map(([label, icon, action]) => (
          <PressableScale
            key={label}
            onPress={() => {
              setMore(false);
              action();
            }}
            style={styles.sheetRow}>
            <Icon name={icon as SFSymbol} color={isDanger(label) ? theme.danger : theme.ink} />
            <Text style={[styles.sheetLabel, isDanger(label) && { color: theme.danger }]}>{label}</Text>
          </PressableScale>
        ))}
      </Sheet>
    </View>
  );
}

const styles = createStyles(() => ({
  hero: {
    backgroundColor: theme.heroStrong,
    borderRadius: 28,
    padding: 18,
    gap: 8,
    marginHorizontal: -4,
    shadowColor: theme.mossDeep,
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  glass: { minWidth: 38, height: 38, borderRadius: 19, paddingHorizontal: 10, backgroundColor: theme.heroGlass, alignItems: 'center', justifyContent: 'center' },
  glassLabel: { color: theme.onHero, fontSize: 18, fontWeight: '700', lineHeight: 22 },
  pills: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  typePill: { borderRadius: 999, borderWidth: 1, borderColor: theme.heroGlass, paddingHorizontal: 8, paddingVertical: 3 },
  typeText: { color: theme.onHeroSoft, fontSize: 11, fontWeight: '600' },
  statusPill: { alignSelf: 'flex-start', backgroundColor: theme.heroGlass, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  statusText: { color: theme.onHeroSoft, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  title: { color: theme.onHero, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  meta: { color: theme.onHeroSoft, fontSize: 15 },
  stats: { flexDirection: 'row', marginTop: 8, backgroundColor: theme.heroGlassSoft, borderRadius: 18, padding: 12 },
  stat: { flex: 1, gap: 2 },
  statValue: { color: theme.onHero, fontSize: 16, fontWeight: '800' },
  statLabel: { color: theme.onHeroMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  track: { height: 6, borderRadius: 3, backgroundColor: theme.heroTrack, overflow: 'hidden', marginTop: 4 },
  fill: { height: 6, borderRadius: 3, backgroundColor: theme.clay },
  progressText: { color: theme.onHeroSoft, fontSize: 13 },
  archived: { backgroundColor: theme.coralSoft, borderRadius: 18, padding: 14, gap: 6 },
  restore: { alignSelf: 'flex-start', backgroundColor: theme.moss, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginTop: 4 },
  restoreText: { color: theme.onAccent, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 10 },
  moreTools: { minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center', backgroundColor: theme.card },
  moreToolsText: { color: theme.moss, fontSize: 14, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 },
  cell: { width: '50%', padding: 5 },
  tile: { backgroundColor: theme.card, borderRadius: 20, padding: 14, gap: 6, minHeight: 116, borderWidth: 1, borderColor: theme.line },
  tileLabel: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  tileValue: { color: theme.muted, fontSize: 13, lineHeight: 18 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: theme.line },
  sheetLabel: { color: theme.ink, fontSize: 16, fontWeight: '600' },
}));
