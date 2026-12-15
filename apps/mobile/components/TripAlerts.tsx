import { SymbolView } from 'expo-symbols';
import { Text, View } from 'react-native';

import { BookingChecks } from '@/components/BookingChecks';
import { BookingReviews } from '@/components/BookingReviews';
import { FixDates } from '@/components/FixDates';
import { PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Muted, theme } from '@/components/ui';
import { TripConflicts } from '@/components/TripConflicts';
import { prettyDay } from '@/lib/dates';
import type { StayGap, StayMove, TripDays } from '@/lib/types';

/** How many things on this trip need an answer. Drives the badge on the alert button. */
export function tripAlertCount({
  dayPlan,
  gaps,
  moves,
  reviews,
  dateFix,
}: {
  dayPlan: TripDays | null;
  gaps: StayGap[];
  moves: StayMove[];
  reviews: number;
  dateFix: boolean;
}) {
  return (
    (dayPlan?.clashes?.length ?? 0) +
    (dayPlan?.people_gaps?.length ?? 0) +
    (dayPlan?.conflicts?.length ?? 0) +
    gaps.length +
    moves.filter((m) => !m.has_transport).length +
    reviews +
    (dateFix ? 1 : 0)
  );
}

/** Round bell for the trip header, with a count badge. Hidden when nothing needs an answer. */
export function AlertButton({ count, onPress, onHero }: { count: number; onPress: () => void; onHero?: boolean }) {
  useScheme();
  if (count <= 0) return null;
  return (
    <PressableScale
      onPress={onPress}
      style={[styles.button, onHero && styles.buttonHero]}
      accessibilityRole="button"
      accessibilityLabel={`${count} ${count === 1 ? 'thing needs' : 'things need'} your attention on this trip`}>
      <SymbolView name="bell.fill" tintColor={onHero ? theme.onHero : theme.ink} size={17} />
      <View style={styles.badge}>
        <Text style={styles.badgeText}>{count > 99 ? '99+' : count}</Text>
      </View>
    </PressableScale>
  );
}

/**
 * Everything on a trip that needs an answer, in one sheet instead of stacked above the
 * itinerary: bookings outside the dates, changes found in email, clashes, people missing
 * from a booking, plan-versus-booking city conflicts, open nights and missing travel.
 */
export function TripAlertsSheet({
  visible,
  onClose,
  token,
  spaceId,
  version,
  dayPlan,
  gaps,
  moves,
  group,
  onChanged,
  onAddStay,
  onFindStay,
  onAddTravel,
  onDismiss,
}: {
  visible: boolean;
  onClose: () => void;
  token: string | null;
  spaceId: string;
  /** Changes when dates or bookings change, so the date check runs again. */
  version: string;
  dayPlan: TripDays | null;
  gaps: StayGap[];
  moves: StayMove[];
  group: boolean;
  onChanged: () => void;
  onAddStay: (gap: StayGap) => void;
  onFindStay: (gap: StayGap) => void;
  onAddTravel: (move: StayMove) => void;
  onDismiss: (kind: 'gap' | 'move', key: string) => void;
}) {
  useScheme();
  const openMoves = moves.filter((m) => !m.has_transport);
  const hasChecks = Boolean(dayPlan?.clashes?.length || dayPlan?.people_gaps?.length);
  const hasConflicts = Boolean(dayPlan?.conflicts?.length);

  return (
    <Sheet visible={visible} title="Needs your attention" onClose={onClose}>
      <View style={{ gap: 18 }}>
        <FixDates token={token} spaceId={spaceId} version={version} onFixed={onChanged} />
        <BookingReviews token={token} travelSpaceId={spaceId} onChanged={onChanged} />

        {hasChecks && dayPlan ? (
          <View style={styles.section}>
            <Text style={styles.heading}>Bookings</Text>
            <BookingChecks
              token={token}
              spaceId={spaceId}
              clashes={dayPlan.clashes ?? []}
              gaps={dayPlan.people_gaps ?? []}
              group={group}
              myWindow={dayPlan.my_window}
              onChanged={onChanged}
            />
          </View>
        ) : null}

        {hasConflicts && dayPlan ? (
          <View style={styles.section}>
            <Text style={styles.heading}>Plan and bookings disagree</Text>
            <TripConflicts token={token} spaceId={spaceId} conflicts={dayPlan.conflicts ?? []} onResolved={onChanged} />
          </View>
        ) : null}

        {gaps.length ? (
          <View style={styles.section}>
            <Text style={styles.heading}>Nights still open</Text>
            {gaps.map((gap) => (
              <View key={gap.start} style={styles.row}>
                <Text style={styles.rowTitle}>
                  {`${gap.nights} ${gap.nights === 1 ? 'night' : 'nights'}, ${prettyDay(gap.start)} → ${prettyDay(gap.end)}`}
                </Text>
                <View style={styles.actions}>
                  <Button label="Find a place" size="sm" onPress={() => onFindStay(gap)} />
                  <Button label="I'm staying somewhere" size="sm" tone="quiet" onPress={() => onAddStay(gap)} />
                  <Button label="Sorted" size="sm" tone="quiet" onPress={() => onDismiss('gap', gap.start)} />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {openMoves.length ? (
          <View style={styles.section}>
            <Text style={styles.heading}>Travel between places</Text>
            {openMoves.map((move) => (
              <View key={move.date} style={styles.row}>
                <Text style={styles.rowTitle}>{`${move.from_city ?? move.from_title} → ${move.to_city ?? move.to_title}`}</Text>
                <Muted>{`${prettyDay(move.date)}. No flight, train or ride booked yet.`}</Muted>
                <View style={styles.actions}>
                  <Button label="Add travel" size="sm" onPress={() => onAddTravel(move)} />
                  <Button label="Sorted" size="sm" tone="quiet" onPress={() => onDismiss('move', move.date)} />
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = createStyles(() => ({
  button: { width: 38, height: 38, borderRadius: 19, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' },
  buttonHero: { backgroundColor: theme.heroGlass, borderWidth: 0 },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: theme.clay, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 11, fontWeight: '800', color: theme.onClay },
  section: { gap: 8 },
  heading: { color: theme.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  row: { backgroundColor: theme.coralSoft, borderRadius: 16, padding: 12, gap: 6 },
  rowTitle: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
}));
