import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Text, View } from 'react-native';

import { BookingPicker, type Bookable } from '@/components/BookingPicker';
import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { Badge, Button, LinkButton, Muted, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import { putStash, type Listing } from '@/lib/discover';
import type { Member, Slot } from '@/lib/types';

type Router = ReturnType<typeof useRouter>;

const TAB_LABELS: Record<string, string> = {
  stay: 'Stay',
  flight: 'Flight',
  ground: 'Train or bus',
  activity: 'Thing to do',
  event: 'Event',
  place: 'Place',
  food: 'Food',
  restaurant: 'Food',
  gym: 'Gym',
  coworking: 'Coworking',
};

export function tileLabel(slot: Slot): string {
  const tab = ((slot.listing as { tab?: string } | null | undefined)?.tab) ?? (slot.listing?.kind as string | undefined) ?? slot.kind;
  return TAB_LABELS[tab] ?? 'Suggestion';
}

/** "Maya suggested we do this on Fri 12 Jun" (or "Vyago drafted this for …"). */
export function suggestedLine(slot: Slot): string {
  const who = slot.suggested_by ?? 'Someone';
  const when = slot.day ? ` on ${prettyDay(slot.day)}` : '';
  return slot.source === 'assistant' ? `Vyago drafted this${when ? ` for${when.slice(3)}` : ''}` : `${who} suggested we do this${when}`;
}

/** Booked and locked, on the plan but not booked, waiting on the group, or a no. */
export function tileState(slot: Slot): { label: string; tone: 'moss' | 'danger' | 'clay' | 'muted'; icon?: 'lock.fill' } {
  if (slot.status === 'booked') return { label: 'Booked', tone: 'moss', icon: 'lock.fill' };
  if (slot.status === 'decided') return { label: 'Not booked yet', tone: 'clay' };
  if (slot.status === 'declined') return { label: 'Not going', tone: 'muted' };
  return { label: 'Waiting on the group', tone: 'muted' };
}

/** Open the tile's full detail exactly as Discover shows it. Returns false when the tile kept no listing. */
export function openTile(router: Router, slot: Slot): boolean {
  const listing = slot.listing as Listing | null | undefined;
  if (!listing?.name) return false;
  const id = putStash({ listing, listings: [listing], query: null });
  const flight = listing.kind === 'flight' || (listing as { tab?: string }).tab === 'flight';
  router.push({ pathname: flight ? '/discover/flight' : '/discover/listing', params: { id } });
  return true;
}

export type TileActions = {
  vote: () => void;
  accept: () => void;
  decline: () => void;
  remove: () => void;
  book: (booking: Bookable) => void;
  open: () => void;
  details: () => void;
  swap?: () => void;
};

/** One Discover tile suggested for a day: what it is, who suggested it and why, and what the group can do. */
export function TileCard({
  slot,
  role,
  meId,
  busy,
  token,
  actions,
  compact,
}: {
  slot: Slot;
  role: string;
  meId: string | null;
  busy: string | null;
  token: string | null;
  actions: TileActions;
  /** On the list: tapping the card opens the decision. */
  compact?: { onPress: () => void };
}) {
  useScheme();
  const option = slot.options[0];
  const listing = (slot.listing ?? {}) as Partial<Listing>;
  const image = Array.isArray(listing.images) ? listing.images[0] : undefined;
  const state = tileState(slot);
  const canDecide = role === 'owner' || role === 'editor';
  const canVote = role !== 'viewer';
  const canRemove = slot.status !== 'booked' && (role === 'owner' || (meId != null && slot.created_by_id === meId));
  const mine = option != null && slot.my_vote === option.id;
  const price = option?.estimated_cost != null ? `${option.currency ?? ''} ${Number(option.estimated_cost).toLocaleString(undefined, { maximumFractionDigits: 0 })}`.trim() : null;
  const head = (
    <View style={styles.head}>
      {image ? (
        <Image source={{ uri: image }} style={styles.thumb} contentFit="cover" />
      ) : (
        <View style={[styles.thumb, styles.thumbEmpty]}>
          <SymbolView name="photo" size={20} tintColor={theme.moss} />
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.kicker}>{[tileLabel(slot), slot.day ? prettyDay(slot.day) : null].filter(Boolean).join(' · ')}</Text>
        <Text style={styles.name} numberOfLines={2}>
          {slot.title}
        </Text>
        <View style={styles.stateRow}>
          {state.icon ? <SymbolView name={state.icon} size={12} tintColor={theme.mossDeep} /> : null}
          <Badge label={state.label} tone={state.tone} />
          {price ? <Text style={styles.price}>{price}</Text> : null}
        </View>
      </View>
    </View>
  );
  return (
    <View style={styles.card}>
      {compact ? (
        <PressableScale onPress={compact.onPress} accessibilityLabel={`Open ${slot.title}`}>
          {head}
        </PressableScale>
      ) : (
        head
      )}
      <Text style={styles.by}>{suggestedLine(slot)}</Text>
      {slot.note ? <Text style={styles.note}>“{slot.note}”</Text> : null}
      {slot.status === 'open' && slot.voters > 1 ? (
        <Muted>{`${option?.votes ?? 0} of ${slot.voters} are in`}</Muted>
      ) : null}
      <View style={styles.actions}>
        {slot.status === 'open' && canVote && option && slot.voters > 1 ? (
          <Button label={mine ? "You're in" : "I'm in"} tone={mine ? 'primary' : 'quiet'} busy={busy === `v${slot.id}`} onPress={actions.vote} />
        ) : null}
        {canDecide && (slot.status === 'open' || slot.status === 'declined') ? (
          <Button label="Add to the plan" busy={busy === `a${slot.id}`} onPress={actions.accept} />
        ) : null}
        {canDecide && (slot.status === 'open' || slot.status === 'decided') ? (
          <Button label="Not going" tone="quiet" busy={busy === `d${slot.id}`} onPress={actions.decline} />
        ) : null}
      </View>
      <View style={styles.links}>
        {slot.listing ? <LinkButton label="Full details" onPress={actions.details} /> : null}
        {option?.url && slot.status !== 'declined' ? <LinkButton label={`Open ${option.provider ?? 'site'}`} onPress={actions.open} /> : null}
        {actions.swap && slot.status !== 'booked' ? <LinkButton label="Swap" onPress={actions.swap} /> : null}
        {canRemove ? <LinkButton label="Remove" busy={busy === `x${slot.id}`} onPress={actions.remove} /> : null}
      </View>
      {slot.status === 'booked' ? <Muted>Booked, so it's locked on the plan.</Muted> : null}
      {!compact && canDecide && slot.status === 'decided' ? (
        <BookingPicker token={token} slotId={slot.id} busy={busy === `b${slot.id}`} onPick={actions.book} />
      ) : null}
    </View>
  );
}

/** On an itinerary row: who suggested it, and "Booked" (locked) or "Not booked yet". */
export function TileState({ slot, booked }: { slot: Slot | undefined; booked: boolean }) {
  useScheme();
  const isBooked = booked || slot?.status === 'booked';
  return (
    <View style={{ gap: 4 }}>
      {slot ? <Text style={styles.rowBy}>{suggestedLine(slot)}</Text> : null}
      <View style={styles.stateRow}>
        {isBooked ? <SymbolView name="lock.fill" size={11} tintColor={theme.mossDeep} /> : null}
        <Badge label={isBooked ? 'Booked' : 'Not booked yet'} tone={isBooked ? 'moss' : 'clay'} />
        <Text style={styles.rowHint}>Details ›</Text>
      </View>
    </View>
  );
}

/** Open the provider and remember the click, so the app can ask "Did you book?" later. */
export async function openProvider(token: string | null, slot: Slot) {
  const option = slot.options[0];
  if (!option?.url) return;
  try {
    await api(`/slots/${slot.id}/options/${option.id}/open`, { method: 'POST', token, body: {} });
  } catch {
    // Opening the link matters more than remembering it.
  }
  void Linking.openURL(option.url);
}

/** Loads the caller's role and runs every tile action, for the Decisions list and one decision. */
export function useTileDecisions(spaceId: string | undefined) {
  const { token, user } = useSession();
  const router = useRouter();
  const [role, setRole] = useState<string>('viewer');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function loadRole() {
    if (!token || !spaceId) return;
    const m = await api<Member[]>(`/travel-spaces/${spaceId}/members`, { token });
    setRole(m.find((x) => x.is_you)?.role ?? 'viewer');
  }

  async function run(key: string, method: 'POST' | 'DELETE', path: string, body: unknown, fail: string, after: () => Promise<void> | void) {
    setBusy(key);
    setError(null);
    try {
      await api(path, { method, token, body });
      await after();
      return true;
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 && e.message ? e.message : fail);
      return false;
    } finally {
      setBusy(null);
    }
  }

  function actionsFor(slot: Slot, reload: () => Promise<void> | void, onRemoved?: () => void) {
    return {
      vote: () => {
        const option = slot.options[0];
        if (option) void run(`v${slot.id}`, 'POST', `/slots/${slot.id}/vote`, { option_id: option.id }, 'Could not record your vote.', reload);
      },
      accept: () => void run(`a${slot.id}`, 'POST', `/slots/${slot.id}/accept`, {}, 'Could not add it to the plan.', reload),
      decline: async () => {
        if (!(await confirmAction('Not going', `Take "${slot.title}" off the plan?`, 'Not going'))) return;
        void run(`d${slot.id}`, 'POST', `/slots/${slot.id}/decline`, {}, 'Could not change it.', reload);
      },
      remove: async () => {
        if (!(await confirmAction('Remove suggestion', `Remove "${slot.title}" for everyone?`, 'Remove'))) return;
        void run(`x${slot.id}`, 'DELETE', `/slots/${slot.id}`, undefined, 'Could not remove it.', onRemoved ?? reload);
      },
      book: async (booking: Bookable) => {
        if (!(await confirmAction('Mark as booked', `Link ${booking.provider} to "${slot.title}"? It will be locked on the plan.`, 'Link'))) return;
        void run(`b${slot.id}`, 'POST', `/slots/${slot.id}/book`, { booking_id: booking.id }, 'Could not link that booking.', reload);
      },
      open: () => void openProvider(token, slot),
      details: () => {
        if (!openTile(router, slot)) setError('This suggestion has no saved details.');
      },
      swap: () => router.push('/(tabs)/discover' as never),
    };
  }

  return { token, meId: user?.id ?? null, role, error, setError, busy, loadRole, actionsFor };
}


const styles = createStyles(() => ({
  card: { gap: 8, borderWidth: 1, borderColor: theme.line, borderRadius: 18, padding: 14, backgroundColor: theme.card },
  head: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: theme.mossSoft },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  kicker: { color: theme.muted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  name: { color: theme.ink, fontSize: 17, fontWeight: '700' },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  price: { color: theme.ink, fontWeight: '700' },
  by: { color: theme.ink, fontSize: 14, fontWeight: '600' },
  note: { color: theme.ink, fontSize: 15, fontStyle: 'italic' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowBy: { color: theme.muted, fontSize: 12 },
  rowHint: { fontSize: 12, color: theme.muted },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'center' },
}));
