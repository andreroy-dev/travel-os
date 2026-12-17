/** The trip space once the trip is over (12.7): cover, memories, what is still owed, and ways back in. */
import { Image, type ImageSource } from 'expo-image';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { curve, PressableScale, SkeletonBlock, useReducedMotion } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { theme } from '@/components/ui';
import { api } from '@/lib/api';
import { money } from '@/lib/discover';
import { photoSource } from '@/lib/photoShare';
import { openBalance, photosByCity } from '@/lib/tripPhase';

export type TripPhoto = { id: string; taken_on: string | null; has_file?: boolean; content_type?: string | null };
type Balances = Parameters<typeof openBalance>[0];

/** Photos and what is still owed. Both are optional extras: the page works without either. */
export function useAfter(id: string, token: string | null, enabled: boolean, isGroup: boolean, version: unknown) {
  const [photos, setPhotos] = useState<TripPhoto[] | null>(null);
  const [balances, setBalances] = useState<Balances>([]);
  useEffect(() => {
    if (!enabled || !token) return;
    let live = true;
    api<{ photos: TripPhoto[] }>(`/memories?travel_space_id=${id}`, { token })
      .then((b) => live && setPhotos(b.photos))
      .catch(() => live && setPhotos((had) => had ?? []));
    if (isGroup)
      api<{ balances: Balances }>(`/travel-spaces/${id}/ledger`, { token })
        .then((l) => live && setBalances(l.balances))
        .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [id, token, enabled, isGroup, version]);
  return { photos, owed: openBalance(balances) };
}

/** Photos that can be drawn: shared to the trip, and not a video. */
const drawable = (photos: TripPhoto[]) => photos.filter((p) => p.has_file && !p.content_type?.startsWith('video/'));

export function coverOf(photos: TripPhoto[] | null, token: string | null): ImageSource | null {
  const first = drawable(photos ?? [])[0];
  return first && token ? photoSource(token, first.id, 'original') : null;
}

export function Cover({
  source,
  topInset,
  title,
  meta,
  play,
  pill,
  onBack,
  onShare,
  onMore,
}: {
  source: ImageSource | string | null;
  topInset: number;
  title: string;
  meta: string;
  /** The one visit on which the cover settles in (12.11). */
  play: boolean;
  pill: ReactNode;
  onBack: () => void;
  onShare: () => void;
  onMore: () => void;
}) {
  useScheme();
  const reduced = useReducedMotion();
  const shown = useSharedValue(play ? 0 : 1);
  useEffect(() => {
    if (play) shown.value = withTiming(1, { duration: reduced ? 200 : 700, easing: curve.decelerate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);
  const settle = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ scale: reduced ? 1 : 1.08 - 0.08 * shown.value }] }));
  return (
    <View style={[styles.cover, { height: 290 + topInset }]}>
      <Animated.View style={[styles.fill, settle]}>{source ? <Image source={source} style={styles.fill} contentFit="cover" transition={200} /> : null}</Animated.View>
      {/* Two flat scrims stand in for a gradient, so white text holds over any photo. */}
      <View pointerEvents="none" style={[styles.shade, { height: 170 }]} />
      <View pointerEvents="none" style={[styles.shade, { height: 110 }]} />
      <View style={[styles.coverTop, { paddingTop: topInset + 6 }]}>
        <RoundButton icon="chevron.left" label="Back" onPress={onBack} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <RoundButton icon="square.and.arrow.up" label="Share this trip" onPress={onShare} />
          <RoundButton icon="ellipsis" label="More options" onPress={onMore} />
        </View>
      </View>
      <View style={styles.coverText}>
        {pill}
        <Text style={styles.coverTitle} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.coverMeta}>{meta}</Text>
      </View>
    </View>
  );
}

function RoundButton({ icon, label, onPress }: { icon: SFSymbol; label: string; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.round}>
      <SymbolView name={icon} size={18} tintColor={theme.viewerText} fallback={<Text style={{ color: theme.viewerText }}>{icon === 'chevron.left' ? '‹' : icon === 'ellipsis' ? '…' : '↑'}</Text>} />
    </PressableScale>
  );
}

export function MemoriesBlock({
  photos,
  token,
  cityOn,
  onAll,
  onCity,
}: {
  photos: TripPhoto[] | null;
  token: string | null;
  cityOn: (date: string) => string | null | undefined;
  onAll: () => void;
  onCity: (city: string) => void;
}) {
  useScheme();
  const shown = useMemo(() => drawable(photos ?? []).slice(0, 5), [photos]);
  const cities = useMemo(() => photosByCity(photos ?? [], cityOn), [photos, cityOn]);
  if (photos === null) return <SkeletonBlock height={220} />;
  const image = (photo: TripPhoto) => (token ? <Image source={photoSource(token, photo.id, 'thumb')} style={styles.fill} contentFit="cover" recyclingKey={photo.id} transition={150} /> : null);
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.head}>
        <Text style={styles.section}>Memories</Text>
        {photos.length ? (
          <PressableScale onPress={onAll} accessibilityRole="link" hitSlop={10} style={styles.linkRow}>
            <Text style={styles.link}>{photos.length === 1 ? 'See it' : `All ${photos.length}`}</Text>
            <SymbolView name="chevron.right" size={12} tintColor={theme.mint} fallback={<View />} />
          </PressableScale>
        ) : null}
      </View>
      {shown.length ? (
        <PressableScale onPress={onAll} accessibilityRole="button" accessibilityLabel="Open memories" style={styles.grid}>
          <View style={[styles.photo, { flex: 1 }]}>{image(shown[0])}</View>
          {shown.length > 1 ? (
            <View style={{ flex: 1, gap: 6 }}>
              {[shown.slice(1, 3), shown.slice(3, 5)]
                .filter((row) => row.length)
                .map((row) => (
                  <View key={row[0].id} style={{ flex: 1, flexDirection: 'row', gap: 6 }}>
                    {row.map((photo) => (
                      <View key={photo.id} style={[styles.photo, { flex: 1 }]}>
                        {image(photo)}
                      </View>
                    ))}
                  </View>
                ))}
            </View>
          ) : null}
        </PressableScale>
      ) : (
        <PressableScale onPress={onAll} accessibilityRole="button" style={styles.card}>
          <SymbolView name="camera" size={22} tintColor={theme.mint} fallback={<View />} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.cardTitle}>{photos.length ? 'Share photos to fill this page' : 'No photos yet'}</Text>
            <Text style={styles.hint}>Add the photos you took on these dates.</Text>
          </View>
        </PressableScale>
      )}
      {cities.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {cities.map(({ city, count }) => (
            <PressableScale key={city} onPress={() => onCity(city)} accessibilityRole="button" accessibilityLabel={`${city}, ${count} photos`} style={styles.chip}>
              <Text style={styles.chipText}>{city}</Text>
              <Text style={styles.hint}>{count}</Text>
            </PressableScale>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

/** Only while something is owed; it goes away once settled. */
export function SettleCard({ owed, onPress }: { owed: ReturnType<typeof openBalance>; onPress: () => void }) {
  useScheme();
  if (!owed) return null;
  const amount = money(Math.abs(owed.amount), owed.currency);
  return (
    <View style={styles.card}>
      <View style={styles.coin}>
        <SymbolView name="eurosign" size={18} tintColor={theme.clayDeep} fallback={<View />} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.cardTitle}>{owed.amount > 0 ? `${owed.name} owes you ${amount}` : `You owe ${owed.name} ${amount}`}</Text>
        <Text style={styles.hint}>{owed.others ? `And ${owed.others} more open ${owed.others === 1 ? 'balance' : 'balances'}` : 'Last open balance'} · disappears once settled</Text>
      </View>
      <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel="Settle up" style={styles.settle}>
        <Text style={styles.settleText}>Settle up</Text>
      </PressableScale>
    </View>
  );
}

export function LookBack({ onDiary, onAgain }: { onDiary: () => void; onAgain: () => void }) {
  useScheme();
  const cards: { icon: SFSymbol; title: string; detail: string; onPress: () => void }[] = [
    { icon: 'book', title: 'Day by day', detail: 'Your itinerary as a diary', onPress: onDiary },
    { icon: 'arrow.clockwise', title: 'Plan again', detail: 'Start a new trip', onPress: onAgain },
  ];
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {cards.map((card) => (
        <PressableScale key={card.title} onPress={card.onPress} accessibilityRole="button" accessibilityLabel={`${card.title}. ${card.detail}`} style={styles.look}>
          <SymbolView name={card.icon} size={22} tintColor={theme.mint} fallback={<View />} />
          <Text style={styles.cardTitle}>{card.title}</Text>
          <Text style={styles.hint}>{card.detail}</Text>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = createStyles(() => ({
  cover: { marginHorizontal: -16, overflow: 'hidden', backgroundColor: theme.heroStrong, justifyContent: 'space-between' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,18,16,0.38)' },
  coverTop: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(17,23,22,0.72)' },
  coverText: { padding: 16, gap: 8 },
  coverTitle: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.4, color: theme.viewerText },
  coverMeta: { ...text.body, color: theme.viewerText },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { ...text.section, color: theme.ink },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  link: { ...text.label, color: theme.mint },
  grid: { flexDirection: 'row', gap: 6, height: 190 },
  photo: { borderRadius: radius.row, overflow: 'hidden', backgroundColor: theme.surface2 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: radius.card, padding: 14 },
  cardTitle: { ...text.row, color: theme.ink },
  hint: { ...text.detail, color: theme.muted },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.card, borderRadius: radius.pill, paddingHorizontal: 14, minHeight: 40 },
  chipText: { ...text.label, color: theme.ink },
  coin: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.clayBg },
  settle: { minHeight: 40, justifyContent: 'center', borderRadius: radius.pill, paddingHorizontal: 14, backgroundColor: theme.mossFill },
  settleText: { ...text.label, color: theme.mint },
  look: { flex: 1, backgroundColor: theme.card, borderRadius: radius.card, padding: 16, gap: 6 },
}));
