/**
 * Home for the current trip (Vyago redesign v1, spec 6 and board 10.1): a hero card with a countdown and
 * a progress bar, one Needs attention row, one Vyago suggestion and four shortcuts. Everything comes from
 * the same trip data the trip space uses, so Home and the trip space always agree.
 */
import { Image } from 'expo-image';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { AttentionRow, VyagoAvatar } from '@/components/itinerary/parts';
import { photoFor } from '@/components/itinerary/open';
import { useTrip } from '@/components/itinerary/useTrip';
import { PressableScale, SkeletonList } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { theme } from '@/components/ui';
import { prettyDay, weekday } from '@/lib/dates';
import { tap } from '@/lib/haptics';
import { countByFilter, todayOf } from '@/lib/rowStatus';

const DAY = 86400000;

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

/** "Thu 31" */
function shortDay(date: string) {
  return `${weekday(date).slice(0, 3)} ${Number(date.slice(8, 10))}`;
}

export function HomeTrip({ id, token, aiOn }: { id: string; token: string | null; aiOn: boolean }) {
  useScheme();
  const router = useRouter();
  const trip = useTrip(id, token);
  const { space, items, statusOf, cityByDate, slotById } = trip;

  if (!trip.loaded || !space) return <SkeletonList count={3} />;

  const go = (path: string) => {
    tap();
    router.push(path as never);
  };

  const rows = items.filter((i) => i.kind !== 'stay' && i.starts_on);
  const counts = countByFilter(rows.map((i) => statusOf.get(i.id) ?? 'planned'));
  const toDecide = counts.toDecide + trip.openSlots.filter((s) => !rows.some((r) => r.slot_id === s.id)).length;
  const total = Math.max(1, counts.booked + toDecide + counts.open);
  const booked = trip.bookings.filter((b) => b.status !== 'cancelled').length;

  const today = todayOf(new Date());
  const ended = Boolean(space.end_date && space.end_date < today);
  const started = Boolean(space.start_date && space.start_date <= today);
  const phase = space.status === 'archived' ? 'Archived' : ended ? 'Finished' : started ? 'On the trip' : 'Planning';
  const countdown = space.start_date && !started
    ? { value: daysBetween(today, space.start_date), label: daysBetween(today, space.start_date) === 1 ? 'day to go' : 'days to go' }
    : started && !ended && space.start_date && space.end_date
      ? { value: daysBetween(space.start_date, today) + 1, label: `of ${daysBetween(space.start_date, space.end_date) + 1} days` }
      : null;

  const cities = [...new Set(trip.days.map((d) => cityByDate.get(d)?.city).filter((c): c is string => Boolean(c)))];
  const dates = space.start_date ? `${prettyDay(space.start_date)}${space.end_date ? ` → ${prettyDay(space.end_date)}` : ''}` : null;
  const sub = [dates, cities.length > 1 ? `${cities.length} cities` : cities[0] ?? space.destination_name].filter(Boolean).join(' · ');

  // The hero photo: the first stay or place on the trip that has one.
  const hero = items
    .map((item) => photoFor(item, item.slot_id ? slotById.get(item.slot_id) : undefined))
    .find((p): p is string => Boolean(p));

  const nights = trip.coverage && trip.coverage.total_nights > 0 ? `${trip.coverage.covered_nights}/${trip.coverage.total_nights} nights` : null;
  const stats = [nights, `${booked} booked`, counts.open + trip.openSlots.length > 0 ? `${counts.open + trip.openSlots.length} open slots` : null].filter(
    (s): s is string => Boolean(s),
  );

  // "Thu 31 and Fri 1 are open in Munich": the first run of days ahead with nothing planned, in one city.
  const busy = new Set(rows.map((r) => r.starts_on));
  const from = space.start_date && space.start_date > today ? space.start_date : today;
  const open: string[] = [];
  for (const day of trip.days) {
    if (day < from) continue;
    const free = !busy.has(day) && Boolean(cityByDate.get(day)?.city);
    if (free && (open.length === 0 || cityByDate.get(open[0])?.city === cityByDate.get(day)?.city)) {
      open.push(day);
      if (open.length === 2) break;
    } else if (open.length) break;
  }
  const openCity = open.length ? cityByDate.get(open[0])?.city : null;
  const openLabel = open.map(shortDay).join(' and ');

  const shortcuts: { label: string; icon: SFSymbol; path: string }[] = [
    { label: 'Map', icon: 'map', path: `/map?space=${id}` },
    { label: 'Money', icon: 'eurosign', path: space.is_group || trip.memberCount > 1 ? `/ledger/${id}` : `/expenses?space=${id}` },
    { label: 'Docs', icon: 'lock', path: '/wallet' },
    { label: 'Packing', icon: 'bag', path: `/tools?space=${id}` },
  ];

  return (
    <View style={{ gap: 14 }}>
      <PressableScale onPress={() => go(`/spaces/${id}`)} accessibilityRole="button" accessibilityLabel={`Open ${space.title}`} style={styles.hero}>
        <View style={[styles.photo, hero ? styles.photoTall : null]}>
          {hero ? <Image source={{ uri: hero }} style={styles.photoImg} contentFit="cover" transition={200} /> : null}
          <View style={styles.phase}>
            <SymbolView name="clock" size={13} tintColor={theme.mint} />
            <Text style={styles.phaseText}>{phase}</Text>
          </View>
        </View>
        <View style={styles.heroBody}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.heroTitle} numberOfLines={2}>
                {space.title}
              </Text>
              {sub ? <Text style={styles.heroSub}>{sub}</Text> : null}
            </View>
            {countdown ? (
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.count}>{countdown.value}</Text>
                <Text style={styles.heroSub}>{countdown.label}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.bar} accessibilityLabel={`${counts.booked} booked, ${toDecide} to decide, ${counts.open} open`}>
            <View style={{ flex: counts.booked / total, backgroundColor: theme.mint }} />
            <View style={{ flex: toDecide / total, backgroundColor: theme.clay }} />
            <View style={{ flex: counts.open / total }} />
          </View>
          <View style={styles.stats}>
            {stats.map((s, i) => (
              <Text key={s} style={[styles.stat, i === 0 && { color: theme.mint }]}>
                {s}
              </Text>
            ))}
          </View>
        </View>
      </PressableScale>

      <AttentionRow count={trip.alertCount} onPress={() => go(`/spaces/${id}?attention=1`)} />

      {aiOn && open.length && openCity ? (
        <>
          <Text style={styles.section}>Today on your trips</Text>
          <View style={styles.suggest}>
            <VyagoAvatar size={44} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.suggestTitle}>
                {openLabel} {open.length > 1 ? 'are' : 'is'} open in {openCity}
              </Text>
              <Text style={styles.suggestBody}>Vyago can draft {open.length > 1 ? 'them' : 'it'} for you to approve</Text>
            </View>
            <PressableScale
              onPress={() => {
                tap();
                router.push({
                  pathname: '/(tabs)/companion',
                  params: { space: id, prompt: `Draft plans for ${openLabel} in ${openCity}` },
                } as never);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Draft ${openLabel} with Vyago`}
              style={styles.draft}>
              <Text style={styles.draftText}>Draft</Text>
            </PressableScale>
          </View>
        </>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        {shortcuts.map((sc) => (
          <PressableScale key={sc.label} onPress={() => go(sc.path)} accessibilityRole="button" accessibilityLabel={sc.label} style={styles.shortcut}>
            <SymbolView name={sc.icon} size={22} tintColor={sc.label === 'Money' ? theme.mint : theme.ink} />
            <Text style={styles.shortcutText}>{sc.label}</Text>
          </PressableScale>
        ))}
      </View>
    </View>
  );
}

const styles = createStyles(() => ({
  hero: { borderRadius: radius.hero, overflow: 'hidden', backgroundColor: theme.heroStrong },
  photo: { paddingHorizontal: 14, paddingTop: 14 },
  photoTall: { height: 150, backgroundColor: theme.hero },
  photoImg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  phase: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  phaseText: { ...text.label, color: theme.mint },
  heroBody: { padding: 16, gap: 12 },
  heroTitle: { fontSize: 24, lineHeight: 29, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3 },
  heroSub: { ...text.detail, color: theme.onHeroSoft, opacity: 0.85 },
  count: { fontSize: 32, lineHeight: 36, fontWeight: '800', color: '#FFFFFF' },
  bar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.15)' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  stat: { ...text.label, fontSize: 13, color: theme.onHeroSoft },
  section: { ...text.section, color: theme.ink, marginTop: 4 },
  suggest: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: radius.card, padding: 14 },
  suggestTitle: { ...text.row, color: theme.ink },
  suggestBody: { ...text.detail, color: theme.muted },
  draft: { backgroundColor: theme.clay, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  draftText: { ...text.row, color: theme.onClay },
  shortcut: { flex: 1, backgroundColor: theme.card, borderRadius: radius.row, paddingVertical: 14, alignItems: 'center', gap: 8 },
  shortcutText: { ...text.label, color: theme.ink },
}));
