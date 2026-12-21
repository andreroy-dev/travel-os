/**
 * Sheets an itinerary row opens (Vyago redesign v1, spec 3.6 and 4): the quick view, the long-press menu,
 * change time and attach booking. Every gesture on a row has a visible button here too.
 */
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';
import ReanimatedSwipeable, { SwipeDirection, type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { PhotoCarousel } from '@/components/discover/parts';
import { StatusLabel } from '@/components/itinerary/parts';
import { openPlace, photosFor } from '@/components/itinerary/open';
import { itemDetail, itemTime } from '@/components/itinerary/useTrip';
import { PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles, useScheme } from '@/components/theme';
import { radius, text } from '@/components/tokens';
import { BouncySwitch, Button, ErrorNote, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay, weekday } from '@/lib/dates';
import { medium, success } from '@/lib/haptics';
import type { RowStatus } from '@/lib/rowStatus';
import type { Booking, ItineraryItem, Slot } from '@/lib/types';

/** What a row can do. Bookings, stays and journeys are changed where they came from. */
export function rowCan(item: ItineraryItem) {
  const plan = !item.booking_id && !item.stay_id && !item.journey_id;
  return {
    confirm: !item.booking_id,
    time: !item.booking_id && !!item.starts_on,
    attach: plan,
    remove: plan || (!!item.journey_id && !item.booking_id),
  };
}

export type RowActions = ReturnType<typeof useRowActions>;

/** The actions behind every row control, shared by the quick view, the menu and the swipes. */
export function useRowActions({
  token,
  spaceId,
  onChanged,
  onError,
}: {
  token: string | null | undefined;
  spaceId: string;
  onChanged: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const router = useRouter();
  const fail = (err: unknown, fallback: string) => onError(err instanceof ApiError ? err.message : fallback);

  async function setConfirmed(item: ItineraryItem, confirmed: boolean) {
    if (!token) return;
    try {
      await api(`/itinerary/plans/${item.id}`, { method: 'PATCH', token, body: { confirmed } });
      if (confirmed) success();
      await onChanged();
    } catch (err) {
      fail(err, 'Could not change this.');
    }
  }

  async function setTime(item: ItineraryItem, time: string) {
    if (!token) return false;
    try {
      await api(`/itinerary/plans/${item.id}`, { method: 'PATCH', token, body: { time } });
      await onChanged();
      return true;
    } catch (err) {
      fail(err, 'Could not change the time.');
      return false;
    }
  }

  async function attach(item: ItineraryItem, booking: Booking) {
    if (!token) return false;
    try {
      await api(`/itinerary/plans/${item.id}/booking`, { method: 'POST', token, body: { booking_id: booking.id } });
      success();
      await onChanged();
      return true;
    } catch (err) {
      fail(err, 'Could not attach this booking.');
      return false;
    }
  }

  /** Spec 4: removing always asks first. */
  async function remove(item: ItineraryItem) {
    if (!token || !rowCan(item).remove) return;
    const ok = await confirmAction(`Remove ${item.title}?`, `"${item.title}" will be taken off the itinerary.`, 'Remove');
    if (!ok) return;
    try {
      if (item.journey_id) await api(`/journeys/${item.journey_id}`, { method: 'DELETE', token });
      else await api(`/itinerary/plans/${item.id}`, { method: 'DELETE', token });
      await onChanged();
    } catch (err) {
      fail(err, 'Could not remove this.');
    }
  }

  function ask(item?: ItineraryItem | null) {
    router.push({
      pathname: '/(tabs)/companion',
      params: item ? { space: spaceId, about: item.title, itemId: item.id } : { space: spaceId },
    } as never);
  }

  function swap(item: ItineraryItem) {
    router.push({
      pathname: '/(tabs)/companion',
      params: { space: spaceId, about: item.title, itemId: item.id, prompt: `Find something similar to ${item.title}` },
    } as never);
  }

  const map = () => router.push(`/map?space=${spaceId}&mode=itinerary` as never);

  return { setConfirmed, setTime, attach, remove, ask, swap, map, router };
}

/** Spec 3.6: a quick look at one row without leaving the itinerary. */
export function QuickViewSheet({
  item,
  slot,
  status,
  booking,
  actions,
  onClose,
  onChangeTime,
  onAttach,
}: {
  item: ItineraryItem | null;
  slot?: Slot;
  status: RowStatus;
  booking?: Booking | null;
  actions: RowActions;
  onClose: () => void;
  onChangeTime: (item: ItineraryItem) => void;
  onAttach: (item: ItineraryItem) => void;
}) {
  useScheme();
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => setConfirmed(item?.status === 'confirmed'), [item]);
  if (!item) return <Sheet visible={false} title="" onClose={onClose}>{null}</Sheet>;
  const can = rowCan(item);
  const photos = photosFor(item, slot);
  const time = itemTime(item);
  const run = (fn: () => void) => {
    onClose();
    fn();
  };
  return (
    <Sheet visible={!!item} title={item.title} onClose={onClose} size="medium">
      <View style={styles.wrap}>
        {photos.length ? (
          <PhotoCarousel images={photos} height={150} radius={radius.card} />
        ) : (
          <View style={styles.noPhoto}>
            <SymbolView name="photo" size={22} tintColor={theme.muted} />
            <Muted>No photos yet</Muted>
          </View>
        )}
        <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.detail} numberOfLines={2}>{itemDetail(item, booking)}</Text>
        <View style={styles.chips}>
          <PressableScale
            disabled={!can.time}
            onPress={() => run(() => onChangeTime(item))}
            accessibilityRole="button"
            accessibilityLabel={can.time ? `Change time, now ${time || 'any time'}` : `Time ${time || 'any time'}`}
            style={styles.chip}>
            <SymbolView name="clock" size={13} tintColor={theme.ink} />
            <Text style={styles.chipText}>{time || 'Any time'}</Text>
          </PressableScale>
          {item.starts_on ? (
            <View style={styles.chip}>
              <SymbolView name="calendar" size={13} tintColor={theme.ink} />
              <Text style={styles.chipText}>{`${weekday(item.starts_on).slice(0, 3)} ${prettyDay(item.starts_on)}`}</Text>
            </View>
          ) : null}
          <StatusLabel status={status} />
        </View>
        {can.confirm && status !== 'done' ? (
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Confirmed</Text>
              <Muted>{confirmed ? 'We are doing this. Not booked yet.' : 'Still an idea. Nothing is booked.'}</Muted>
            </View>
            <BouncySwitch
              value={confirmed}
              accessibilityLabel={`Confirmed: ${item.title}`}
              onValueChange={(next) => {
                setConfirmed(next);
                void actions.setConfirmed(item, next);
              }}
            />
          </View>
        ) : null}
        <View style={styles.buttons}>
          {can.attach ? <View style={{ flex: 1 }}><Button label="Attach booking" variant="secondary" size="md" width="full" icon="paperclip" onPress={() => run(() => onAttach(item))} /></View> : null}
          <View style={{ flex: 1 }}><Button label="Map" variant="secondary" size="md" width="full" icon="map" onPress={() => run(actions.map)} /></View>
        </View>
        <View style={styles.buttons}>
          <CoralButton label="Ask Vyago" onPress={() => run(() => actions.ask(item))} />
          <View style={{ flex: 1 }}><Button label="Open place" size="md" width="full" onPress={() => run(() => openPlace(actions.router, item, slot))} /></View>
        </View>
        {can.remove ? (
          <PressableScale onPress={() => run(() => void actions.remove(item))} accessibilityRole="button" style={styles.removeLink}>
            <Text style={styles.removeText}>Remove from itinerary</Text>
          </PressableScale>
        ) : null}
      </View>
    </Sheet>
  );
}

/** The coral Ask Vyago button (spec 3.6, 3.7). */
export function CoralButton({ label, onPress, icon = 'sparkles' }: { label: string; onPress: () => void; icon?: SFSymbol }) {
  useScheme();
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.coral}>
      <SymbolView name={icon} size={16} tintColor={theme.coralInk} />
      <Text style={styles.coralText}>{label}</Text>
    </PressableScale>
  );
}

type MenuEntry = { label: string; icon: SFSymbol; onPress: () => void; danger?: boolean };

/** Spec 4: the long-press menu, in the spec's order. */
export function RowMenuSheet({
  item,
  status,
  actions,
  onClose,
  onChangeTime,
  onAttach,
}: {
  item: ItineraryItem | null;
  status: RowStatus;
  actions: RowActions;
  onClose: () => void;
  onChangeTime: (item: ItineraryItem) => void;
  onAttach: (item: ItineraryItem) => void;
}) {
  useScheme();
  if (!item) return <Sheet visible={false} title="" onClose={onClose}>{null}</Sheet>;
  const can = rowCan(item);
  const entries: MenuEntry[] = [
    { label: 'Ask Vyago about this', icon: 'sparkles', onPress: () => actions.ask(item) },
  ];
  if (can.time) entries.push({ label: 'Change time', icon: 'clock', onPress: () => onChangeTime(item) });
  if (can.confirm && status !== 'done') {
    const on = item.status === 'confirmed';
    entries.push({ label: on ? 'Mark as planned' : 'Mark as confirmed', icon: on ? 'circle.dashed' : 'checkmark.circle', onPress: () => void actions.setConfirmed(item, !on) });
  }
  if (can.attach) entries.push({ label: 'Attach booking', icon: 'paperclip', onPress: () => onAttach(item) });
  entries.push({ label: 'Swap for something similar', icon: 'arrow.triangle.2.circlepath', onPress: () => actions.swap(item) });
  entries.push({ label: 'Show on map', icon: 'map', onPress: actions.map });
  if (can.remove) entries.push({ label: 'Remove', icon: 'trash', danger: true, onPress: () => void actions.remove(item) });
  return (
    <Sheet visible title={item.title} onClose={onClose} size="medium">
      <View style={styles.menu}>
        {entries.map((entry) => (
          <PressableScale
            key={entry.label}
            accessibilityRole="button"
            accessibilityLabel={entry.label}
            onPress={() => {
              onClose();
              entry.onPress();
            }}
            style={styles.menuRow}>
            <SymbolView name={entry.icon} size={18} tintColor={entry.danger ? theme.danger : theme.ink} />
            <Text style={[styles.menuText, entry.danger && { color: theme.danger }]}>{entry.label}</Text>
          </PressableScale>
        ))}
      </View>
    </Sheet>
  );
}

const QUICK_TIMES = ['08:00', '10:00', '12:30', '15:00', '19:00', '20:30'];

/** Change a row's time ("HH:MM"). */
export function TimeSheet({ item, actions, onClose }: { item: ItineraryItem | null; actions: RowActions; onClose: () => void }) {
  useScheme();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(item ? itemTime(item) : ''), [item]);
  const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  async function save(next: string) {
    if (!item) return;
    setBusy(true);
    const ok = await actions.setTime(item, next);
    setBusy(false);
    if (ok) onClose();
  }
  return (
    <Sheet
      visible={!!item}
      title="Change time"
      onClose={onClose}
      size="medium"
      footer={<Button label="Save time" busy={busy} disabled={!valid} disabledReason="Use 24-hour time, like 14:30." onPress={() => void save(value)} />}>
      <View style={styles.wrap}>
        <Muted>{item ? item.title : ''}</Muted>
        <TextInput
          value={value}
          onChangeText={(next) => setValue(next.replace(/[^\d:]/g, '').slice(0, 5))}
          placeholder="14:30"
          placeholderTextColor={theme.muted}
          keyboardType="numbers-and-punctuation"
          accessibilityLabel="Time, 24-hour"
          style={styles.input}
        />
        <View style={styles.chips}>
          {QUICK_TIMES.map((t) => (
            <PressableScale key={t} onPress={() => setValue(t)} accessibilityRole="button" style={[styles.chip, value === t && styles.chipOn]}>
              <Text style={[styles.chipText, value === t && { color: theme.mintInk }]}>{t}</Text>
            </PressableScale>
          ))}
        </View>
      </View>
    </Sheet>
  );
}

/** Pick one of the trip's bookings to attach to a planned row. */
export function AttachSheet({
  item,
  bookings,
  actions,
  onClose,
}: {
  item: ItineraryItem | null;
  bookings: Booking[];
  actions: RowActions;
  onClose: () => void;
}) {
  useScheme();
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet visible={!!item} title="Attach your booking" onClose={onClose} error={error}>
      <View style={styles.wrap}>
        <Muted>Pick the booking you made for this. The row turns booked.</Muted>
        {bookings.length === 0 ? <Muted>No bookings on this trip yet. Add one from Bookings, then come back.</Muted> : null}
        {bookings.map((booking) => (
          <PressableScale
            key={booking.id}
            accessibilityRole="button"
            onPress={async () => {
              if (!item) return;
              setError(null);
              if (await actions.attach(item, booking)) onClose();
              else setError('Could not attach this booking.');
            }}
            style={styles.option}>
            <Text style={styles.optionTitle}>{booking.provider}</Text>
            <Muted>{[booking.category, booking.starts_at ? prettyDay(booking.starts_at, booking.timezone) : null, booking.confirmation_reference].filter(Boolean).join(' · ')}</Muted>
          </PressableScale>
        ))}
        <ErrorNote message={null} />
      </View>
    </Sheet>
  );
}

/**
 * Spec 4 swipes: right toggles confirmed, left shows Ask Vyago and Remove (72 px each).
 * Skipped on web; the same actions sit in the quick view and the long-press menu.
 */
export function SwipeableItineraryRow({
  children,
  item,
  actions,
}: {
  children: React.ReactNode;
  item: ItineraryItem;
  actions: RowActions;
}) {
  useScheme();
  const ref = useRef<SwipeableMethods>(null);
  if (Platform.OS === 'web') return <>{children}</>;
  const can = rowCan(item);
  const close = () => ref.current?.close();
  const on = item.status === 'confirmed';
  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={1.6}
      overshootFriction={8}
      leftThreshold={80}
      rightThreshold={60}
      onSwipeableWillOpen={() => medium()}
      onSwipeableOpen={(direction) => {
        // Opening the left panel (a swipe to the right) toggles confirmed straight away.
        if (direction === SwipeDirection.RIGHT && can.confirm) {
          close();
          void actions.setConfirmed(item, !on);
        }
      }}
      renderLeftActions={
        can.confirm
          ? () => (
              <View style={[styles.panel, { backgroundColor: theme.mint, width: 96 }]}>
                <SymbolView name={on ? 'circle.dashed' : 'checkmark'} size={18} tintColor={theme.mintInk} />
                <Text style={styles.panelText}>{on ? 'Planned' : 'Confirm'}</Text>
              </View>
            )
          : undefined
      }
      renderRightActions={() => (
        <View style={{ flexDirection: 'row' }}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`Ask Vyago about ${item.title}`}
            onPress={() => {
              close();
              actions.ask(item);
            }}
            style={[styles.panel, { backgroundColor: theme.clay }]}>
            <SymbolView name="sparkles" size={18} tintColor={theme.coralInk} />
            <Text style={[styles.panelText, { color: theme.coralInk }]}>Ask</Text>
          </PressableScale>
          {can.remove ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`Remove ${item.title}`}
              onPress={() => {
                close();
                void actions.remove(item);
              }}
              style={[styles.panel, { backgroundColor: theme.danger }]}>
              <SymbolView name="trash" size={18} tintColor={theme.onAccent} />
              <Text style={styles.panelText}>Remove</Text>
            </PressableScale>
          ) : null}
        </View>
      )}>
      <View style={{ backgroundColor: theme.paper }}>{children}</View>
    </ReanimatedSwipeable>
  );
}

const styles = createStyles(() => ({
  wrap: { gap: 12 },
  noPhoto: { height: 150, borderRadius: radius.card, backgroundColor: theme.surface2, alignItems: 'center', justifyContent: 'center', gap: 6 },
  title: { ...text.title, color: theme.ink, fontSize: 20, fontWeight: '800' },
  detail: { ...text.detail, color: theme.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.chip, backgroundColor: theme.surface2, paddingHorizontal: 12, minHeight: 36 },
  chipOn: { backgroundColor: theme.mint },
  chipText: { ...text.label, color: theme.ink },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.surface2, borderRadius: radius.row, padding: 12 },
  switchTitle: { ...text.row, color: theme.ink },
  buttons: { flexDirection: 'row', gap: 8 },
  coral: { flex: 1, minHeight: 40, borderRadius: radius.pill, backgroundColor: theme.clay, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14 },
  coralText: { color: theme.coralInk, fontWeight: '700', fontSize: 15 },
  removeLink: { alignSelf: 'center', paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  removeText: { color: theme.danger, fontWeight: '600', fontSize: 15 },
  menu: { gap: 2 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: theme.line },
  menuText: { ...text.body, color: theme.ink, fontWeight: '600' },
  input: { ...text.title, color: theme.ink, borderWidth: 1, borderColor: theme.line2, borderRadius: radius.input, paddingHorizontal: 14, minHeight: 52, backgroundColor: theme.card },
  option: { backgroundColor: theme.card, borderRadius: radius.row, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 2 },
  optionTitle: { color: theme.ink, fontWeight: '700', fontSize: 15 },
  panel: { width: 72, alignItems: 'center', justifyContent: 'center', gap: 4 },
  panelText: { color: theme.onAccent, fontSize: 12, fontWeight: '700' },
}));
