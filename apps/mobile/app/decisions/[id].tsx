import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { BookingPicker, type Bookable } from '@/components/BookingPicker';
import { PressableScale, TallyBar } from '@/components/motion';
import { ReturnLoop } from '@/components/ReturnLoop';
import { Button, Card, Chip, Empty, ErrorNote, Field, Muted, Screen, Title, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { tap } from '@/lib/haptics';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import type { Member, Slot } from '@/lib/types';

const KINDS = ['stay', 'transport', 'activity', 'restaurant', 'other'];

export default function DecisionsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const router = useRouter();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [role, setRole] = useState<string>('viewer');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('stay');
  const [adding, setAdding] = useState<string | null>(null); // slot id adding option
  const [optTitle, setOptTitle] = useState('');
  const [optCost, setOptCost] = useState('');
  const [optCancel, setOptCancel] = useState(false);
  const [optBreakfast, setOptBreakfast] = useState(false);
  const [optRating, setOptRating] = useState('');

  const isOwner = role === 'owner';
  const canVote = role !== 'viewer';
  const canBook = role === 'owner' || role === 'editor';

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [s, m] = await Promise.all([
        api<Slot[]>(`/travel-spaces/${id}/slots`, { token }),
        api<Member[]>(`/travel-spaces/${id}/members`, { token }),
      ]);
      setSlots(s);
      setRole(m.find((x) => x.is_you)?.role ?? 'viewer');
      setError(null);
    } catch {
      setError('Could not load decisions.');
    }
  }, [id, token]);

  useFocusEffect(useCallback(() => void load(), [load]));

  async function openProvider(slotId: string, optionId: string, url: string) {
    // Remember the click so the app can ask "Did you book?" when the traveller comes back.
    try {
      await api(`/slots/${slotId}/options/${optionId}/open`, { method: 'POST', token, body: {} });
    } catch {
      // Opening the link matters more than remembering it.
    }
    void Linking.openURL(url);
  }

  async function run(key: string, path: string, body: unknown, fail: string) {
    setBusy(key);
    setError(null);
    try {
      await api(path, { method: 'POST', token, body });
      await load();
      return true;
    } catch {
      setError(fail);
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function addSlot() {
    if (!title.trim()) return;
    if (await run('slot', `/travel-spaces/${id}/slots`, { title: title.trim(), kind }, 'Could not add that decision.')) setTitle('');
  }

  async function addOption(slot: Slot) {
    if (!optTitle.trim()) return;
    const cost = Number.parseFloat(optCost);
    const ok = await run(
      `o${slot.id}`,
      `/slots/${slot.id}/options`,
      {
        title: optTitle.trim(),
        estimated_cost: Number.isFinite(cost) ? cost : null,
        free_cancellation: optCancel || null,
        breakfast_included: optBreakfast || null,
        rating: Number.isFinite(Number.parseFloat(optRating)) ? Number.parseFloat(optRating) : null,
      },
      'Could not add that option.',
    );
    if (ok) {
      setAdding(null);
      setOptTitle('');
      setOptCost('');
      setOptCancel(false);
      setOptBreakfast(false);
      setOptRating('');
    }
  }

  async function close(slot: Slot, optionId?: string) {
    if (!(await confirmAction('Close decision', 'Everyone will be told which option was chosen.', 'Close'))) return;
    void run(`c${slot.id}`, `/slots/${slot.id}/close`, optionId ? { option_id: optionId } : {}, 'Could not close it. Pick an option to break a tie.');
  }

  async function book(slot: Slot, booking: Bookable) {
    if (!(await confirmAction('Mark as booked', `Link ${booking.provider} to "${slot.title}"?`, 'Link'))) return;
    await run(`b${slot.id}`, `/slots/${slot.id}/book`, { booking_id: booking.id }, 'Could not link that booking.');
  }

  return (
    <Screen>
      <Title>Decisions</Title>
      <Muted>Suggest options, vote, then book the winner.</Muted>
      <ErrorNote message={error} />
      <ReturnLoop token={token} travelSpaceId={id} onChanged={() => void load()} />
      {slots && slots.length === 0 ? <Empty title="No decisions yet" body="Start one, like where to stay or where to eat." /> : null}

      {(slots ?? []).map((slot) => (
        <Card key={slot.id}>
          <View style={styles.head}>
            <Text style={styles.name}>{slot.title}</Text>
            <Chip label={slot.label} />
          </View>
          <Muted>
            {[slot.kind, slot.day ? prettyDay(slot.day) : null, `${slot.voted} of ${slot.voters} voted`].filter(Boolean).join(' · ')}
          </Muted>
          {slot.tie && slot.status === 'open' ? <Text style={styles.warn}>Tied. The owner can break it.</Text> : null}

          {slot.options.map((opt) => {
            const mine = slot.my_vote === opt.id;
            return (
              <PressableScale
                key={opt.id}
                onPress={() => {
                  if (!canVote || slot.status === 'booked') return;
                  tap();
                  void run(`v${opt.id}`, `/slots/${slot.id}/vote`, { option_id: opt.id }, 'Could not record your vote.');
                }}>
                <View style={[styles.option, mine && styles.mine, opt.chosen && styles.chosen]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optName}>
                      {opt.title}
                      {opt.chosen ? ' ✓' : opt.leading ? ' · leading' : ''}
                    </Text>
                    <Muted>
                      {[
                        opt.estimated_cost != null ? `${opt.currency ?? ''} ${opt.estimated_cost}`.trim() : null,
                        opt.provider ? `via ${opt.provider}` : null,
                        opt.price_observed_at ? `price seen ${prettyDay(opt.price_observed_at.slice(0, 10))}` : null,
                        opt.suggested_by ? `by ${opt.suggested_by}` : null,
                        mine ? 'your vote' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Muted>
                    <View style={{ marginTop: 6 }}>
                      <TallyBar fraction={slot.voters ? opt.votes / slot.voters : 0} leading={!!opt.leading} />
                    </View>
                  </View>
                  {opt.url ? (
                    <Text style={styles.link} onPress={() => void openProvider(slot.id, opt.id, opt.url!)}>
                      Open
                    </Text>
                  ) : null}
                  <Text style={styles.count}>{opt.votes}</Text>
                </View>
              </PressableScale>
            );
          })}

          {slot.options.length > 1 ? (
            <Button label="Compare options" tone="quiet" onPress={() => router.push(`/compare/${slot.id}` as never)} />
          ) : null}

          {slot.status === 'open' && canVote ? (
            adding === slot.id ? (
              <View style={{ gap: 8 }}>
                <Field label="Option" value={optTitle} onChangeText={setOptTitle} placeholder="Hotel name, restaurant…" />
                <Field label="Estimated cost (optional)" value={optCost} onChangeText={setOptCost} keyboardType="decimal-pad" />
                <Field label="Rating out of 10 (optional)" value={optRating} onChangeText={setOptRating} keyboardType="decimal-pad" />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={[styles.toggle, optCancel && styles.toggleOn]} onPress={() => setOptCancel(!optCancel)}>Free cancellation</Text>
                  <Text style={[styles.toggle, optBreakfast && styles.toggleOn]} onPress={() => setOptBreakfast(!optBreakfast)}>Breakfast</Text>
                </View>
                <Button label="Add option" busy={busy === `o${slot.id}`} onPress={() => void addOption(slot)} />
              </View>
            ) : (
              <Button label="Suggest an option" tone="quiet" onPress={() => setAdding(slot.id)} />
            )
          ) : null}

          {isOwner && slot.status === 'open' && slot.options.length > 0 ? (
            slot.tie ? (
              <Muted>Tap an option below to break the tie.</Muted>
            ) : null
          ) : null}
          {isOwner && slot.status === 'open' && slot.options.length > 0 ? (
            slot.tie ? (
              slot.options
                .filter((o) => o.leading)
                .map((o) => <Button key={o.id} label={`Choose ${o.title}`} busy={busy === `c${slot.id}`} onPress={() => void close(slot, o.id)} />)
            ) : (
              <Button label="Close and decide" busy={busy === `c${slot.id}`} onPress={() => void close(slot)} />
            )
          ) : null}
          {isOwner && slot.status === 'decided' ? (
            <Button label="Reopen voting" tone="quiet" busy={busy === `r${slot.id}`} onPress={() => void run(`r${slot.id}`, `/slots/${slot.id}/reopen`, undefined, 'Could not reopen it.')} />
          ) : null}
          {canBook && slot.status === 'decided' ? (
            <BookingPicker token={token} slotId={slot.id} busy={busy === `b${slot.id}`} onPick={(b) => void book(slot, b)} />
          ) : null}
        </Card>
      ))}

      {canVote ? (
        <Card>
          <Text style={styles.name}>New decision</Text>
          <Field label="What needs deciding?" value={title} onChangeText={setTitle} placeholder="Where do we stay in Lisbon?" />
          <View style={styles.kinds}>
            {KINDS.map((k) => (
              <PressableScale key={k} onPress={() => setKind(k)}>
                <View style={[styles.pick, kind === k && styles.picked]}>
                  <Text style={[styles.pickText, kind === k && { color: '#fff' }]}>{k}</Text>
                </View>
              </PressableScale>
            ))}
          </View>
          <Button label="Add decision" busy={busy === 'slot'} onPress={() => void addSlot()} />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: { color: theme.moss, fontWeight: '700', marginRight: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { color: theme.ink, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  warn: { color: theme.danger, fontWeight: '600' },
  toggle: { borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, color: theme.ink, fontWeight: '600', overflow: 'hidden' },
  toggleOn: { backgroundColor: theme.mossSoft, borderColor: theme.moss, color: theme.mossDeep },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12 },
  mine: { borderColor: theme.moss, backgroundColor: theme.mossSoft },
  chosen: { borderColor: theme.mossDeep, borderWidth: 2 },
  optName: { color: theme.ink, fontWeight: '700' },
  count: { color: theme.ink, fontSize: 20, fontWeight: '700' },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pick: { borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  picked: { backgroundColor: theme.moss, borderColor: theme.moss },
  pickText: { color: theme.ink, fontWeight: '600', textTransform: 'capitalize' },
});
