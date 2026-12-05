import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Text, View } from 'react-native';

import { BookingPicker, type Bookable } from '@/components/BookingPicker';
import { PressableScale, TallyBar } from '@/components/motion';
import { ReturnLoop } from '@/components/ReturnLoop';
import { Badge, Button, Card, Chip, Empty, ErrorNote, Field, LinkButton, Muted, Screen, Title, theme, timeAgo } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import type { Member, Slot, SlotOption } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const KINDS = ['stay', 'transport', 'activity', 'restaurant', 'other'];

function money(amount: number | string | null | undefined, currency: string | null | undefined): string | null {
  if (amount == null || amount === '') return null;
  const n = Number(amount);
  if (!Number.isFinite(n)) return null;
  const text = n.toLocaleString(undefined, { maximumFractionDigits: n % 1 === 0 ? 0 : 2 });
  return currency ? `${currency} ${text}` : text;
}

/** "was EUR 120 · checked 5 min ago" when the price moved; "checked 5 min ago" otherwise. */
function priceHistory(opt: SlotOption): string | null {
  const checked = timeAgo(opt.price_checked_at);
  const was = money(opt.price_previous, opt.currency);
  const moved = was != null && Number(opt.price_previous) !== Number(opt.estimated_cost);
  const parts = [moved ? `was ${was}` : null, checked ? `checked ${checked}` : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

const REFRESH_ERRORS: Record<number, string> = {
  409: "This price can't be checked automatically.",
  502: "Couldn't reach the provider. Try again in a moment.",
  503: "The provider isn't available right now. Try again later.",
};

export default function DecisionsScreen() {
  useScheme();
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

  async function refreshPrice(opt: SlotOption) {
    setBusy(`p${opt.id}`);
    setError(null);
    try {
      await api(`/slot-options/${opt.id}/refresh-price`, { method: 'POST', token, body: {} });
      await load();
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setError(status === 409 && e instanceof ApiError && e.message ? e.message : (REFRESH_ERRORS[status] ?? 'Could not refresh the price.'));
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
            const price = money(opt.estimated_cost, opt.currency);
            const history = priceHistory(opt);
            const unavailable = opt.availability === 'unavailable';
            const voteOpen = canVote && slot.status === 'open';
            return (
              <View key={opt.id} style={[styles.option, mine && styles.mine, opt.chosen && styles.chosen, unavailable && styles.unavailable]}>
                <View style={styles.optHead}>
                  <Text style={[styles.optName, { flex: 1 }]}>
                    {opt.title}
                    {opt.chosen ? ' ✓' : opt.leading ? ' · leading' : ''}
                  </Text>
                  {unavailable ? <Badge label="Unavailable" tone="danger" /> : null}
                  <Text style={styles.count} accessibilityLabel={`${opt.votes} vote${opt.votes === 1 ? '' : 's'}`}>{opt.votes}</Text>
                </View>
                {price ? (
                  <Text style={styles.price}>
                    {price}
                    {opt.price_label ? <Text style={styles.priceLabel}>{`  ${opt.price_label}`}</Text> : null}
                  </Text>
                ) : null}
                {history ? <Text style={styles.history}>{history}</Text> : null}
                <Muted>
                  {[
                    opt.provider ? `via ${opt.provider}` : null,
                    !opt.price_checked_at && opt.price_observed_at ? `price seen ${prettyDay(opt.price_observed_at.slice(0, 10))}` : null,
                    opt.suggested_by ? `by ${opt.suggested_by}` : null,
                    mine ? 'your vote' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Muted>
                <TallyBar fraction={slot.voters ? opt.votes / slot.voters : 0} leading={!!opt.leading} />
                <View style={styles.optActions}>
                  {voteOpen ? (
                    <Button
                      label={mine ? 'Your vote' : 'Vote'}
                      tone={mine ? 'primary' : 'quiet'}
                      busy={busy === `v${opt.id}`}
                      onPress={() => void run(`v${opt.id}`, `/slots/${slot.id}/vote`, { option_id: opt.id }, 'Could not record your vote.')}
                    />
                  ) : null}
                  {opt.url ? (
                    <LinkButton label={`Open ${opt.provider ?? 'link'}`} onPress={() => void openProvider(slot.id, opt.id, opt.url!)} />
                  ) : null}
                  {opt.live_price && slot.status !== 'booked' ? (
                    <LinkButton label="Refresh price" busy={busy === `p${opt.id}`} onPress={() => void refreshPrice(opt)} />
                  ) : null}
                </View>
              </View>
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
                  <PressableScale onPress={() => setOptCancel(!optCancel)} accessibilityLabel="Free cancellation" style={[styles.toggle, optCancel && styles.toggleOn]}>
                    <Text style={[styles.toggleText, optCancel && styles.toggleTextOn]}>Free cancellation</Text>
                  </PressableScale>
                  <PressableScale onPress={() => setOptBreakfast(!optBreakfast)} accessibilityLabel="Breakfast included" style={[styles.toggle, optBreakfast && styles.toggleOn]}>
                    <Text style={[styles.toggleText, optBreakfast && styles.toggleTextOn]}>Breakfast</Text>
                  </PressableScale>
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
              <PressableScale key={k} onPress={() => setKind(k)} accessibilityLabel={`Kind: ${k}`}>
                <View style={[styles.pick, kind === k && styles.picked]}>
                  <Text style={[styles.pickText, kind === k && { color: theme.onAccent }]}>{k}</Text>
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

const styles = createStyles(() => ({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { color: theme.ink, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  warn: { color: theme.danger, fontWeight: '600' },
  toggle: { borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  toggleOn: { backgroundColor: theme.mossSoft, borderColor: theme.moss },
  toggleText: { color: theme.ink, fontWeight: '600' },
  toggleTextOn: { color: theme.mossDeep },
  option: { gap: 6, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12 },
  optHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 4 },
  unavailable: { opacity: 0.7 },
  price: { color: theme.ink, fontSize: 17, fontWeight: '700' },
  priceLabel: { color: theme.muted, fontSize: 13, fontWeight: '600' },
  history: { color: theme.muted, fontSize: 13 },
  mine: { borderColor: theme.moss, backgroundColor: theme.mossSoft },
  chosen: { borderColor: theme.mossDeep, borderWidth: 2 },
  optName: { color: theme.ink, fontWeight: '700' },
  count: { color: theme.ink, fontSize: 20, fontWeight: '700' },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pick: { borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  picked: { backgroundColor: theme.moss, borderColor: theme.moss },
  pickText: { color: theme.ink, fontWeight: '600', textTransform: 'capitalize' },
}));
