/**
 * The trip's wallet, today first (board 12.5): what you need to show today, then everything else.
 * Booking references are shown as on the booking page. Saved documents stay behind Face ID: while the
 * wallet is locked this shows only that they exist, never their numbers.
 */
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { useNow } from '@/components/itinerary/PhaseDuring';
import { useTrip } from '@/components/itinerary/useTrip';
import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { Muted, theme } from '@/components/ui';
import { addDays, deviceZone, prettyDay, weekday } from '@/lib/dates';
import { dateIn, instantOf, phaseAt, timeIn } from '@/lib/tripPhase';
import type { Booking } from '@/lib/types';
import type { WalletDocument } from '@/lib/walletFiles';

/** Booking category and the word for it, in the order the summary lists them. */
const KINDS: [string, string][] = [
  ['flight', 'flights'],
  ['train', 'trains'],
  ['bus', 'buses'],
  ['ferry', 'ferries'],
  ['accommodation', 'stays'],
  ['car_rental', 'cars'],
  ['activity', 'activities'],
  ['restaurant', 'restaurants'],
];
const TICKETS = new Set(['boarding_pass', 'ticket']);

/** Day and local time a booking starts, in the booking's own zone. */
function startOf(booking: Booking) {
  const at = instantOf(booking.starts_at);
  if (!at) return null;
  const zone = booking.timezone ?? deviceZone();
  return { at, date: dateIn(at, zone), time: timeIn(at, zone) };
}

function Row({ icon, title, detail, onPress, last }: { icon: SFSymbol; title: string; detail: string; onPress: () => void; last?: boolean }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}, ${detail}`} style={[styles.row, !last && styles.rule]}>
      <View style={styles.icon}>
        <SymbolView name={icon} size={18} tintColor={theme.mint} fallback={<View />} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.detail} numberOfLines={1}>
          {detail}
        </Text>
      </View>
      <SymbolView name="chevron.right" size={13} tintColor={theme.muted} fallback={<Text style={styles.detail}>›</Text>} />
    </PressableScale>
  );
}

export function WalletToday({
  spaceId,
  token,
  documents,
  unlocked,
  onUnlock,
}: {
  spaceId: string;
  token: string | null;
  documents: WalletDocument[];
  unlocked: boolean;
  onUnlock: () => void;
}) {
  useScheme();
  const router = useRouter();
  const now = useNow();
  const { space, bookings, loaded } = useTrip(spaceId, token);
  if (!space) return null;

  const today = phaseAt(space, now, deviceZone()).today;
  const active = bookings.filter((b) => b.status !== 'cancelled');
  const timed = active
    .flatMap((booking) => {
      const start = startOf(booking);
      return start ? [{ booking, ...start }] : [];
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const tickets = timed.filter((t) => t.date === today);
  const next = timed.find((t) => t.date > today);

  const mine = documents.filter((d) => !d.travel_space_id || d.travel_space_id === spaceId);
  const passport = mine.find((d) => d.kind === 'passport');
  const insurance = mine.find((d) => d.kind === 'insurance');
  const passes = mine.filter((d) => TICKETS.has(d.kind));
  // Opening a document always goes through Face ID first; a second tap then opens it.
  const show = (document: WalletDocument) => (unlocked ? router.push({ pathname: '/document/[id]', params: { id: document.id } }) : onUnlock());
  const guarded = (document: WalletDocument | undefined, missing: string) =>
    !document ? missing : unlocked ? (document.reference_masked ?? 'Tap to show') : 'Saved · Face ID to open';

  const listed = KINDS.map(([kind, word]) => ({ word, count: active.filter((b) => b.category === kind).length })).filter((k) => k.count);
  const nextDay = next ? (next.date === addDays(today, 1) ? 'tomorrow' : prettyDay(next.date)) : null;

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.banner}>
        <SymbolView name="lock.fill" size={14} tintColor={theme.mint} fallback={<View />} />
        <Text style={styles.bannerText}>Trip details are saved on this phone and open without signal</Text>
      </View>

      <Text style={styles.eyebrow}>{`TODAY · ${weekday(today).slice(0, 3).toUpperCase()} ${prettyDay(today).toUpperCase()}`}</Text>
      {tickets.map(({ booking, time }) => (
        <PressableScale
          key={booking.id}
          onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: booking.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${booking.provider}, today at ${time}. Opens the booking`}
          style={styles.ticket}>
          <View style={styles.ticketHead}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.ticketTitle}>{booking.provider}</Text>
              <Text style={styles.detail}>{[time, booking.location_label].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={styles.pill}>
              <Text style={styles.pillText}>Booked</Text>
            </View>
          </View>
          <View style={styles.tear} />
          {booking.confirmation_reference ? (
            <View style={{ gap: 2 }}>
              <Text style={styles.detail}>Show this reference</Text>
              <Text style={styles.reference} selectable>
                {booking.confirmation_reference}
              </Text>
            </View>
          ) : (
            <Text style={styles.detail}>No reference saved. Open the booking to add one.</Text>
          )}
        </PressableScale>
      ))}
      {loaded && !tickets.length ? (
        <View style={styles.quiet}>
          <Muted>{next ? `No tickets needed today. Next: ${next.booking.provider}, ${nextDay} at ${next.time}.` : 'No tickets needed today.'}</Muted>
        </View>
      ) : null}

      <Text style={styles.eyebrow}>EVERYTHING ELSE</Text>
      <View style={styles.card}>
        <Row icon="person.text.rectangle" title="Passport" detail={guarded(passport, 'Not saved yet')} onPress={() => (passport ? show(passport) : onUnlock())} />
        {passes.length ? (
          <Row icon="ticket" title="Tickets and passes" detail={unlocked ? `${passes.length} saved` : `${passes.length} saved · Face ID to open`} onPress={() => (passes.length === 1 ? show(passes[0]) : onUnlock())} />
        ) : null}
        <Row
          icon="checkmark.seal"
          title="Booking confirmations"
          detail={[String(active.length), listed.map((k) => k.word).join(', ')].filter(Boolean).join(' · ')}
          onPress={() => router.push({ pathname: '/spaces/[id]/bookings', params: { id: spaceId } })}
        />
        <Row icon="shield" title="Travel insurance" detail={guarded(insurance, 'Not saved yet')} onPress={() => (insurance ? show(insurance) : onUnlock())} last />
      </View>
      <Text style={styles.eyebrow}>YOUR DOCUMENTS</Text>
    </View>
  );
}

const styles = createStyles(() => ({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: radius.row, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: theme.mossFill },
  bannerText: { ...text.detail, flex: 1, color: theme.ink },
  eyebrow: { ...text.eyebrow, color: theme.muted, marginTop: 4 },
  ticket: { gap: 12, padding: 16, borderRadius: radius.card, borderWidth: 1, borderColor: theme.mint, backgroundColor: theme.card },
  ticketHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  ticketTitle: { ...text.section, color: theme.ink },
  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: theme.mossFill },
  pillText: { ...text.label, color: theme.mint },
  tear: { borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: theme.line2 },
  reference: { ...text.title, color: theme.ink, letterSpacing: 2 },
  quiet: { padding: 14, borderRadius: radius.card, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card },
  card: { borderRadius: radius.card, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62 },
  rule: { borderBottomWidth: 1, borderBottomColor: theme.line },
  icon: { width: 36, height: 36, borderRadius: radius.icon, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.mossFill },
  title: { ...text.row, color: theme.ink },
  detail: { ...text.detail, color: theme.muted },
}));
