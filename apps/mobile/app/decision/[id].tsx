import { goBack } from '@/lib/nav';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { Text, View } from 'react-native';

import { BookingPicker, type Bookable } from '@/components/BookingPicker';
import { SkeletonList, PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { decisionState, openProvider, openTile, suggestedLine } from '@/components/TileDecision';
import { Badge, Button, Empty, ErrorNote, LinkButton, Muted, Screen, SwitchRow, Title, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay } from '@/lib/dates';
import { useDecisionRole } from '@/lib/useDecisionRole';
import type { Slot, SlotOption } from '@/lib/types';

const money = (amount: number | string | null | undefined, currency?: string | null) =>
  amount == null || amount === '' ? null : `${currency ?? ''} ${Number(amount).toLocaleString(undefined, { maximumFractionDigits: 2 })}`.trim();

function thumb(option: SlotOption): string | null {
  const images = (option.details as { images?: unknown } | null | undefined)?.images;
  return Array.isArray(images) && typeof images[0] === 'string' ? images[0] : null;
}

/** One decision: its options and votes, the owner's confirm, then the booking and the shared expense. */
export default function DecisionScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [slot, setSlot] = useState<Slot | null>(null);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [split, setSplit] = useState(true);
  const { token, meId, role, loadRole } = useDecisionRole(slot?.travel_space_id);

  const load = useCallback(async () => {
    if (!token || !id) return;
    try {
      setSlot(await api<Slot>(`/slots/${id}`, { token }));
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setGone(true);
      else setError('Could not load this decision.');
    }
  }, [id, token]);

  useFocusEffect(useCallback(() => void load(), [load]));
  useFocusEffect(
    useCallback(() => {
      if (slot?.travel_space_id) void loadRole().catch(() => undefined);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [slot?.travel_space_id]),
  );

  async function run(key: string, path: string, body: object, fail: string, method: 'POST' | 'DELETE' = 'POST') {
    setBusy(key);
    setError(null);
    try {
      await api(path, { method, token, body: method === 'POST' ? body : undefined });
      return true;
    } catch (e) {
      setError(e instanceof ApiError && e.message ? e.message : fail);
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (gone) return <Screen><Title>Decision</Title><Empty title="This decision was removed" body="It's no longer on the trip." /></Screen>;
  if (!slot) return <Screen><Title>Decision</Title><ErrorNote message={error} /><SkeletonList /></Screen>;

  const isOwner = role === 'owner';
  const canVote = role !== 'viewer' && slot.status === 'open';
  const state = decisionState(slot);
  const chosen = slot.options.find((o) => o.id === slot.decided_option_id) ?? null;
  const total = Math.max(slot.voted, 1);
  const wherever = [slot.day ? prettyDay(slot.day) : null, slot.time].filter(Boolean).join(' at ');

  async function vote(option: SlotOption) {
    if (await run(`v${option.id}`, `/slots/${slot!.id}/vote`, { option_id: option.id }, 'Could not record your vote.')) await load();
  }
  async function confirm() {
    const option = slot!.options.find((o) => o.id === (pick ?? slot!.options.find((x) => x.leading)?.id));
    if (!option) return setError('Pick an option to confirm.');
    if (!(await confirmAction('Confirm', `Confirm "${option.title}"? It goes on the itinerary.`, 'Confirm'))) return;
    if (await run('close', `/slots/${slot!.id}/close`, { option_id: option.id }, 'Could not confirm it.')) await load();
  }
  async function reopen() {
    if (await run('reopen', `/slots/${slot!.id}/reopen`, {}, 'Could not reopen voting.')) await load();
  }
  async function attach(b: Bookable) {
    if (!(await confirmAction('Mark as booked', `Link ${b.provider} to "${slot!.title}"?${split ? ' The cost is split with the group.' : ''}`, 'Link'))) return;
    const ok = await run('book', `/slots/${slot!.id}/confirm-booking`, { booking_id: b.id, option_id: slot!.decided_option_id, split }, 'Could not link that booking.');
    if (ok) await load();
  }
  async function remove() {
    if (!(await confirmAction('Remove decision', `Remove "${slot!.title}" for everyone?`, 'Remove'))) return;
    if (await run('rm', `/slots/${slot!.id}`, {}, 'Could not remove it.', 'DELETE')) goBack();
  }

  const tied = slot.status === 'open' && slot.tie;
  const allVoted = slot.status === 'open' && slot.voters > 0 && slot.voted >= slot.voters;
  const canEdit = role !== 'viewer' && (isOwner || role === 'editor' || (meId != null && slot.created_by_id === meId));
  const canRemove = slot.status !== 'booked' && (isOwner || (meId != null && slot.created_by_id === meId));

  return (
    <Screen>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Title>{slot.title}</Title>
        </View>
        {canEdit ? (
          <PressableScale onPress={() => router.push({ pathname: '/decision/new', params: { edit: slot.id } } as never)} style={styles.iconBtn} accessibilityLabel="Edit decision">
            <SymbolView name="pencil" tintColor={theme.ink} size={18} />
          </PressableScale>
        ) : null}
        {canRemove ? (
          <PressableScale onPress={() => void remove()} style={styles.iconBtn} accessibilityLabel="Remove decision">
            <SymbolView name="trash" tintColor={theme.danger} size={18} />
          </PressableScale>
        ) : null}
      </View>
      <View style={styles.row}>
        <Badge label={state.label} tone={state.tone} />
        {slot.status === 'decided' ? <Badge label="Not booked" tone="danger" /> : null}
        {isOwner ? <Badge label="Owner" tone="muted" /> : null}
        <Muted>{[slot.label, wherever].filter(Boolean).join(' · ')}</Muted>
      </View>
      <ErrorNote message={error} />
      {slot.note ? <Muted>{slot.note}</Muted> : null}
      {role === 'viewer' ? <Muted>You can look but not vote on this trip.</Muted> : null}
      {tied ? <View style={styles.banner}><Text style={styles.bannerText}>{`Tied. ${isOwner ? 'Pick one to confirm.' : 'Waiting for the owner to pick.'}`}</Text></View> : null}
      {allVoted && !tied && !isOwner ? <View style={styles.banner}><Text style={styles.bannerText}>Everyone has voted. Waiting for the owner to confirm.</Text></View> : null}

      {slot.options.length === 0 ? <Empty title="No options yet" body="Add stays, flights, activities or restaurants from Discover." action="Add options" onAction={() => router.push('/(tabs)/discover' as never)} /> : null}
      {slot.options.map((option) => {
        const mine = slot.my_vote === option.id;
        const image = thumb(option);
        const picked = slot.status === 'open' && isOwner && (pick ?? slot.options.find((o) => o.leading)?.id) === option.id;
        return (
          <PressableScale
            key={option.id}
            onPress={() => (slot.status === 'open' && isOwner ? setPick(option.id) : undefined)}
            style={[styles.option, (option.id === slot.decided_option_id || picked) && styles.optionOn]}
            accessibilityLabel={option.title}>
            <View style={styles.optionHead}>
              {image ? <Image source={{ uri: image }} style={styles.thumb} contentFit="cover" /> : null}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.optionTitle}>{option.title}</Text>
                <Muted>{[money(option.estimated_cost, option.currency), option.rating ? `★ ${option.rating}` : null].filter(Boolean).join(' · ')}</Muted>
                <Text style={styles.by}>{option.suggested_by ? `Suggested by ${option.suggested_by}` : suggestedLine(slot)}</Text>
              </View>
              {option.id === slot.decided_option_id ? <Badge label="Confirmed" tone="moss" /> : null}
            </View>
            <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.min(100, (option.votes / total) * 100)}%` }]} /></View>
            <View style={styles.row}>
              <Muted>{`${option.votes} ${option.votes === 1 ? 'vote' : 'votes'}`}</Muted>
              <View style={{ flex: 1 }} />
              {canVote ? (
                <Button label={mine ? 'Your vote' : 'Vote'} size="sm" tone={mine ? 'quiet' : 'primary'} busy={busy === `v${option.id}`} onPress={() => void vote(option)} />
              ) : slot.status !== 'open' ? (
                <Muted>Voting locked</Muted>
              ) : null}
            </View>
            <View style={styles.row}>
              <LinkButton label="Details" onPress={() => { if (!openTile(router, { ...slot, listing: slot.listing })) setError('No saved details for this option.'); }} />
              {option.url ? <LinkButton label="View on provider" onPress={() => void openProvider(token, { ...slot, options: [option] })} /> : null}
            </View>
          </PressableScale>
        );
      })}

      {slot.status === 'open' && role !== 'viewer' ? <LinkButton label="Suggest another option" onPress={() => router.push('/(tabs)/discover' as never)} /> : null}
      {slot.status === 'open' && isOwner && slot.options.length > 0 ? <Button label="Confirm choice" busy={busy === 'close'} onPress={() => void confirm()} /> : null}
      {slot.status === 'open' && !isOwner && role !== 'viewer' && allVoted ? <Muted>Only the owner can confirm.</Muted> : null}
      {slot.status === 'decided' && isOwner ? <LinkButton label="Reopen voting" onPress={() => void reopen()} /> : null}

      {slot.status === 'decided' && role !== 'viewer' ? (
        <View style={styles.card}>
          <Text style={styles.optionTitle}>{chosen ? `${chosen.title} is confirmed` : 'Confirmed'}</Text>
          <Muted>The booking is not recorded yet. Whoever books it can attach it here.</Muted>
          <SwitchRow title="Split the expense with the group" subtitle="Anyone in the group can do this, not only the owner." value={split} onChange={setSplit} />
          <BookingPicker token={token} slotId={slot.id} busy={busy === 'book'} onPick={(b) => void attach(b)} />
        </View>
      ) : null}

      {slot.status === 'booked' ? (
        <View style={styles.card}>
          <View style={styles.row}><Badge label="Booked" tone="moss" />{slot.booking?.confirmation_reference ? <Badge label={`Ref ${slot.booking.confirmation_reference}`} tone="muted" /> : null}</View>
          <Muted>{[slot.booking?.provider, slot.booking?.booked_by ? `Booked by ${slot.booking.booked_by}` : null].filter(Boolean).join(' · ')}</Muted>
          {slot.expense ? (
            <>
              <Text style={styles.optionTitle}>Expense added</Text>
              <Muted>{[money(slot.expense.amount, slot.expense.currency), slot.expense.paid_by ? `paid by ${slot.expense.paid_by}` : null].filter(Boolean).join(' · ')}</Muted>
              {slot.expense.splits.map((s, i) => (
                <Muted key={`${s.user_id ?? i}`}>{`${s.name ?? 'Member'}: ${money(s.amount, slot.expense!.currency)}`}</Muted>
              ))}
            </>
          ) : (
            <Muted>Not split with the group.</Muted>
          )}
        </View>
      ) : null}

    </Screen>
  );
}

const styles = createStyles(() => ({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  row: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' },
  banner: { backgroundColor: theme.coralSoft, borderRadius: 14, padding: 12 },
  bannerText: { color: theme.ink, fontWeight: '700' },
  option: { backgroundColor: theme.card, borderRadius: 18, padding: 14, gap: 8, borderWidth: 1, borderColor: theme.line },
  optionOn: { borderColor: theme.teal },
  optionHead: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  optionTitle: { fontSize: 16, fontWeight: '800', color: theme.ink },
  thumb: { width: 56, height: 56, borderRadius: 12 },
  by: { fontSize: 12, color: theme.muted },
  bar: { height: 6, borderRadius: 3, backgroundColor: theme.surfaceMuted, overflow: 'hidden' },
  barFill: { height: 6, backgroundColor: theme.teal },
  card: { backgroundColor: theme.card, borderRadius: 18, padding: 14, gap: 8, borderWidth: 1, borderColor: theme.line },
}));
