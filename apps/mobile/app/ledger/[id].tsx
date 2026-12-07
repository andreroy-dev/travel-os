import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { ExpenseSheet, type ExpenseBody, type ExpenseDraft } from '@/components/ExpenseSheet';
import { FloatingToast } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { SwipeRow } from '@/components/SwipeRow';
import {
  ActionPills,
  Avatar,
  AvatarStack,
  Button,
  Card,
  Chip,
  ChipRow,
  ErrorNote,
  Fab,
  Field,
  IconButton,
  IconTile,
  ListRow,
  Money,
  Muted,
  RowGroup,
  Screen,
  ScreenState,
  Segmented,
  formatMoney,
  radius,
  theme,
  type,
} from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { category, tripCategories } from '@/lib/categories';
import { confirmAction } from '@/lib/confirm';
import { prettyDay } from '@/lib/dates';
import { error as errorHaptic, success, warning } from '@/lib/haptics';
import { enqueue, newKey } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import type { Ledger, LedgerExpense, LedgerPerson, Member } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type Tab = 'expenses' | 'activity';
type Filter = 'all' | 'mine' | 'in' | string; // or a category id

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function num(text: string) {
  const value = Number(text.replace(',', '.').trim());
  return text.trim() && Number.isFinite(value) ? value : NaN;
}

type Settle = { currency: string; person: LedgerPerson };

/**
 * Money for a group trip (UI/UX plan 4.1): your balance, who to settle with, then every shared expense.
 * Each person sees only their own balances and the shares they are part of. Each currency settles on its own.
 */
export default function MoneyScreen() {
  useScheme();
  const params = useLocalSearchParams<{
    id: string;
    add?: string;
    name?: string;
    amount?: string;
    currency?: string;
    category?: string;
    booking?: string;
  }>();
  const id = params.id;
  const { token } = useSession();
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('expenses');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [sheetOpen, setSheetOpen] = useState(params.add === '1');
  const [editing, setEditing] = useState<LedgerExpense | null>(null);
  const [draft, setDraft] = useState<ExpenseDraft | null>(
    params.add === '1'
      ? {
          name: params.name,
          amount: params.amount,
          currency: params.currency,
          category: params.category,
          booking_id: params.booking,
        }
      : null,
  );
  const [detail, setDetail] = useState<LedgerExpense | null>(null);
  const [totalOpen, setTotalOpen] = useState(false);
  const [settle, setSettle] = useState<Settle | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string; undo?: () => void; tone?: 'positive' | 'negative' } | null>(
    null,
  );

  // A split tied to a booking is only between the people that booking is for.
  const [bookingPeople, setBookingPeople] = useState<{ booking: string; ids: string[] | null } | null>(null);
  const linkedBooking = editing?.booking_id ?? draft?.booking_id ?? null;
  useEffect(() => {
    if (!token || !linkedBooking) return;
    let live = true;
    api<{ traveller_ids?: string[] | null }>(`/bookings/${linkedBooking}`, { token })
      .then((b) => live && setBookingPeople({ booking: linkedBooking, ids: b.traveller_ids?.length ? b.traveller_ids : null }))
      .catch(() => live && setBookingPeople({ booking: linkedBooking, ids: null }));
    return () => {
      live = false;
    };
  }, [token, linkedBooking]);

  const base = `/travel-spaces/${id}`;
  const me = ledger?.members.find((m) => m.is_you);
  const myRole = members.find((m) => m.is_you)?.role;
  const canAdd = myRole === 'owner' || myRole === 'editor';
  const defaultCurrency = ledger?.balances[0]?.currency ?? ledger?.expenses[0]?.currency ?? 'EUR';

  const load = useCallback(() => {
    if (!token) return;
    setLoadError(null);
    Promise.all([api<Ledger>(`${base}/ledger`, { token }), api<Member[]>(`${base}/members`, { token })])
      .then(([l, m]) => {
        setLedger(l);
        setMembers(m);
      })
      .catch(() => setLoadError('Could not load the money for this trip.'))
      .finally(() => setLoading(false));
  }, [base, token]);

  useFocusEffect(load);
  const toastSeq = useRef(0);

  function showToast(message: string, undo?: () => void, tone?: 'positive' | 'negative') {
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, message, undo, tone });
  }

  /** Sends one change. Returns the new ledger, or null when it failed (or was queued offline). */
  async function call(method: string, path: string, body?: unknown, queue?: string): Promise<Ledger | null | 'queued'> {
    if (!token) return null;
    setBusy(true);
    setError(null);
    const key = newKey();
    try {
      const next = await api<Ledger>(`${base}${path}`, { method, token, body, headers: { 'Idempotency-Key': key } });
      setLedger(next);
      return next;
    } catch (e) {
      if (queue && e instanceof ApiError && e.status === 0) {
        // Offline: keep it on the phone and send it when the connection returns.
        await enqueue({ key, method, path: `${base}${path}`, body, label: queue });
        warning();
        showToast('Offline. Saved on this phone and will sync later.');
        return 'queued';
      }
      errorHaptic();
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function submitExpense(body: ExpenseBody) {
    if (body.kind === 'personal' && !editing) {
      if (!token) return false;
      setBusy(true);
      setError(null);
      try {
        await api('/living/expenses', {
          method: 'POST',
          token,
          body: {
            travel_space_id: id,
            name: body.name,
            amount: body.amount,
            currency: body.currency,
            category: body.category,
            spent_on: body.spent_on,
            split_with: [],
          },
        });
        success();
        showToast(`Added ${body.name} to your expenses`);
        return true;
      } catch (e) {
        errorHaptic();
        setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
        return false;
      } finally {
        setBusy(false);
      }
    }
    if (editing) {
      const res = await call('PATCH', `/ledger/expenses/${editing.id}`, body);
      if (res && res !== 'queued') {
        success();
        showToast('Expense updated');
        setDetail(null);
      }
      return !!res;
    }
    const res = await call('POST', '/ledger/expenses', body, `${body.name} · ${body.amount} ${body.currency}`);
    if (res && res !== 'queued') {
      success();
      showToast(`Added ${body.name}`);
    }
    return !!res;
  }

  async function deleteExpense(e: LedgerExpense) {
    if (!(await confirmAction('Delete expense', `Remove ${e.name}? Everyone's balances change with it.`, 'Delete'))) return;
    const res = await call('DELETE', `/ledger/expenses/${e.id}`);
    if (res) {
      setDetail(null);
      showToast(`Deleted ${e.name}`, undefined, 'negative');
    }
  }

  async function recordPayment(currency: string, person: LedgerPerson, value: number) {
    if (!me) return false;
    const iOwe = Number(person.amount) < 0;
    const before = new Set(ledger?.payments.map((p) => p.id));
    const res = await call('POST', '/ledger/payments', {
      from_user_id: iOwe ? me.user_id : person.user_id,
      to_user_id: iOwe ? person.user_id : me.user_id,
      amount: value.toFixed(2),
      currency,
      paid_on: today(),
    });
    if (!res || res === 'queued') return false;
    success();
    const added = res.payments.find((p) => !before.has(p.id));
    const text = iOwe
      ? `Recorded: you paid ${person.name} ${formatMoney(value, currency)}`
      : `Recorded: ${person.name} paid you ${formatMoney(value, currency)}`;
    showToast(text, added ? () => void call('DELETE', `/ledger/payments/${added.id}`) : undefined);
    return true;
  }

  async function saveSettlement() {
    if (!settle) return;
    const value = num(settleAmount);
    if (!Number.isFinite(value) || value <= 0) {
      errorHaptic();
      setError('Enter how much was paid.');
      return;
    }
    if (await recordPayment(settle.currency, settle.person, value)) setSettle(null);
  }

  function openAdd() {
    setEditing(null);
    setDraft(null);
    setSheetOpen(true);
  }

  function openEdit(e: LedgerExpense) {
    setDetail(null);
    setDraft(null);
    setEditing(e);
    setSheetOpen(true);
  }

  // One tile per person, however many currencies they owe you (or you owe them) in.
  const debts = useMemo(() => {
    const byPerson = new Map<string, { user_id: string; name: string; lines: { currency: string; person: LedgerPerson }[] }>();
    for (const b of ledger?.balances ?? []) {
      for (const person of b.people) {
        const entry = byPerson.get(person.user_id) ?? { user_id: person.user_id, name: person.name, lines: [] };
        entry.lines.push({ currency: b.currency, person });
        byPerson.set(person.user_id, entry);
      }
    }
    return [...byPerson.values()];
  }, [ledger]);
  const [payee, setPayee] = useState<string | null>(null);
  const payeeDebt = debts.find((d) => d.user_id === payee) ?? null;

  const shown = useMemo(() => {
    if (!ledger) return [];
    const q = query.trim().toLowerCase();
    return ledger.expenses.filter((e) => {
      if (filter === 'mine' && !e.you_paid) return false;
      if (filter === 'in' && !e.involved) return false;
      if (filter !== 'all' && filter !== 'mine' && filter !== 'in' && e.category !== filter) return false;
      if (q && !e.name.toLowerCase().includes(q) && !e.paid_by_name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [ledger, filter, query]);

  const byDay = useMemo(() => {
    const groups: { day: string; items: LedgerExpense[] }[] = [];
    for (const e of shown) {
      const last = groups[groups.length - 1];
      if (last && last.day === e.spent_on) last.items.push(e);
      else groups.push({ day: e.spent_on, items: [e] });
    }
    return groups;
  }, [shown]);

  const usedCategories = useMemo(
    () => tripCategories.filter((c) => ledger?.expenses.some((e) => e.category === c.id)),
    [ledger],
  );

  const hasAnything = !!ledger && (ledger.expenses.length > 0 || ledger.payments.length > 0);
  const others = (ledger?.members ?? []).filter((m) => !m.is_you).map((m) => m.name);

  function effectLine(e: LedgerExpense) {
    if (!e.involved) return e.you_paid ? 'You paid, not in the split' : 'Not involved';
    const effect = Number(e.your_effect ?? 0);
    if (e.you_paid) return effect > 0 ? `You lent ${formatMoney(effect, e.currency)}` : 'You paid your own share';
    return `You borrowed ${formatMoney(Number(e.your_share ?? 0), e.currency)}`;
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.paper }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <IconButton icon="sum" accessibilityLabel="Group total" onPress={() => setTotalOpen(true)} />
          ),
        }}
      />
      <Screen onRefresh={load} refreshing={false}>
        <ScreenState loading={loading && !ledger} error={!ledger ? loadError : null} onRetry={load} rows={4}>
          {ledger ? (
            <>
              <Card>
                <View style={styles.headerRow}>
                  <Text style={styles.kicker}>Your balance</Text>
                  {others.length ? <AvatarStack names={others} size={26} /> : null}
                </View>
                {ledger.balances.length === 0 ? (
                  <Text style={styles.allSquare}>{hasAnything ? 'All square' : 'Nothing shared yet'}</Text>
                ) : (
                  ledger.balances.map((b) => {
                    const net = Number(b.net);
                    return (
                      <View key={b.currency} style={styles.balanceLine}>
                        <Text style={styles.balanceLabel}>{net > 0 ? 'You are owed' : net < 0 ? 'You owe' : `Even in ${b.currency}`}</Text>
                        {net !== 0 ? <Money amount={net} currency={b.currency} size="title2" tone="auto" /> : null}
                      </View>
                    );
                  })
                )}
                <Muted>Only the costs you are part of count. Each currency is settled on its own.</Muted>
                <ActionPills
                  actions={[
                    ...(canAdd ? [{ label: 'Add expense', icon: 'plus' as const, primary: true, onPress: openAdd }] : []),
                    {
                      label: 'Spending overview',
                      icon: 'chart.pie.fill' as const,
                      onPress: () => router.push(`/expenses?space=${id}` as never),
                    },
                  ]}
                />
              </Card>

              <ErrorNote message={error} />

              {debts.length > 0 ? (
                <RowGroup title="Settle up">
                  {debts.map((debt) => {
                    const owes = debt.lines.every((l) => Number(l.person.amount) > 0);
                    const iOwe = debt.lines.every((l) => Number(l.person.amount) < 0);
                    return (
                      <ListRow
                        key={debt.user_id}
                        leading={<Avatar name={debt.name} size={36} />}
                        title={debt.name}
                        subtitle={owes ? 'Owes you' : iOwe ? 'You owe them' : 'Owes you and you owe them'}
                        accessibilityLabel={`${debt.name}: ${debt.lines.map((l) => formatMoney(Number(l.person.amount), l.currency)).join(', ')}. Open`}
                        onPress={() => {
                          setError(null);
                          setPayee(debt.user_id);
                        }}
                        chevron
                        trailing={
                          <View style={styles.debtRight}>
                            {debt.lines.map((l) => (
                              <Money key={l.currency} amount={Number(l.person.amount)} currency={l.currency} size="subhead" tone="auto" />
                            ))}
                          </View>
                        }
                      />
                    );
                  })}
                </RowGroup>
              ) : null}

              {hasAnything ? (
                <Segmented
                  options={[
                    { value: 'expenses', label: `Expenses (${ledger.expenses.length})` },
                    { value: 'activity', label: 'Activity' },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
              ) : (
                <ScreenState
                  loading={false}
                  empty={{
                    title: 'No shared expenses yet',
                    body: 'Add what you paid and pick who it is split between. Your private spending stays in Expenses.',
                    icon: 'person.2.fill',
                    action: canAdd ? 'Add expense' : undefined,
                    onAction: canAdd ? openAdd : undefined,
                  }}
                />
              )}

              {hasAnything && tab === 'expenses' ? (
                <>
                  {ledger.expenses.length > 10 ? (
                    <Field label="Search" value={query} onChangeText={setQuery} placeholder="Dinner, Maya…" />
                  ) : null}
                  <ChipRow>
                    <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
                    <Chip label="Paid by you" selected={filter === 'mine'} onPress={() => setFilter('mine')} />
                    <Chip label="You're in" selected={filter === 'in'} onPress={() => setFilter('in')} />
                    {usedCategories.map((c) => (
                      <Chip key={c.id} label={c.label} icon={c.icon} selected={filter === c.id} onPress={() => setFilter(c.id)} />
                    ))}
                  </ChipRow>
                  {byDay.length === 0 ? <Muted>No expenses match.</Muted> : null}
                  {byDay.map((g) => (
                    <RowGroup key={g.day} title={prettyDay(g.day)}>
                      {g.items.map((e) => {
                        const c = category(e.category);
                        const effect = Number(e.your_effect ?? 0);
                        return (
                          <SwipeRow
                            key={e.id}
                            onEdit={e.can_edit ? () => openEdit(e) : undefined}
                            onDelete={e.can_delete ? () => void deleteExpense(e) : undefined}>
                            <View style={!e.involved ? styles.dim : null}>
                              <ListRow
                                leading={<IconTile icon={c.icon} tint={c.tint} size={36} />}
                                title={e.name}
                                subtitle={`${e.you_paid ? 'You' : e.paid_by_name} paid ${formatMoney(Number(e.amount), e.currency)} · ${effectLine(e)}`}
                                onPress={() => setDetail(e)}
                                chevron={false}
                                trailing={
                                  e.involved && effect !== 0 ? (
                                    <Money amount={effect} currency={e.currency} size="subhead" tone="auto" signed />
                                  ) : undefined
                                }
                              />
                            </View>
                          </SwipeRow>
                        );
                      })}
                    </RowGroup>
                  ))}
                </>
              ) : null}

              {hasAnything && tab === 'activity' ? (
                <>
                  {ledger.payments.length > 0 ? (
                    <RowGroup title="Settlements">
                      {ledger.payments.map((p) => (
                        <SwipeRow
                          key={p.id}
                          deleteLabel="Undo"
                          onDelete={
                            p.can_delete
                              ? async () => {
                                  if (await confirmAction('Undo settlement', 'Remove this settlement? The balance comes back.', 'Remove'))
                                    await call('DELETE', `/ledger/payments/${p.id}`);
                                }
                              : undefined
                          }>
                          <ListRow
                            icon="checkmark.circle.fill"
                            tint="sage"
                            title={p.you_paid ? `You paid ${p.to_name}` : `${p.from_name} paid you`}
                            subtitle={prettyDay(p.paid_on)}
                            trailing={<Money amount={Number(p.amount)} currency={p.currency} size="subhead" />}
                          />
                        </SwipeRow>
                      ))}
                    </RowGroup>
                  ) : null}
                  <RowGroup title="Everything that happened">
                    {ledger.timeline.map((t) => (
                      <View key={t.id} style={!t.involved && t.kind === 'expense' ? styles.dim : null}>
                        <ListRow
                          icon={t.kind === 'payment' ? 'arrow.left.arrow.right' : 'receipt'}
                          tint={t.kind === 'payment' ? 'sage' : 'stone'}
                          title={t.text}
                          subtitle={prettyDay(t.at.slice(0, 10))}
                          trailing={<Money amount={Number(t.amount)} currency={t.currency} size="subhead" tone="muted" />}
                        />
                      </View>
                    ))}
                  </RowGroup>
                </>
              ) : null}

              {/* Room so the add button never covers the last row. */}
              <View style={{ height: 88 }} />
            </>
          ) : null}
        </ScreenState>
      </Screen>

      {canAdd && ledger ? <Fab label="Add expense" onPress={openAdd} /> : null}

      <FloatingToast
        id={toast?.id}
        message={toast?.message ?? null}
        tone={toast?.tone}
        action={toast?.undo ? 'Undo' : undefined}
        onAction={() => {
          toast?.undo?.();
          setToast(null);
        }}
        onHide={() => setToast(null)}
      />

      {ledger ? (
        <ExpenseSheet
          visible={sheetOpen}
          onClose={() => {
            setSheetOpen(false);
            setEditing(null);
          }}
          members={
            linkedBooking && bookingPeople?.booking === linkedBooking && bookingPeople.ids
              ? ledger.members.filter((m) => bookingPeople.ids!.includes(m.user_id))
              : ledger.members
          }
          editing={editing}
          draft={draft}
          defaultCurrency={defaultCurrency}
          busy={busy}
          error={error}
          onSubmit={submitExpense}
        />
      ) : null}

      <Sheet visible={totalOpen} title="Group total" size="medium" onClose={() => setTotalOpen(false)}>
        {ledger?.group_total?.length ? (
          ledger.group_total.map((row) => (
            <View key={row.currency} style={styles.balanceLine}>
              <Text style={styles.balanceLabel}>{row.currency}</Text>
              <Money amount={Number(row.amount)} currency={row.currency} size="title2" />
            </View>
          ))
        ) : (
          <Muted>Nothing has been split on this trip yet.</Muted>
        )}
        <Muted>Everything split between people on this trip, whoever paid. Personal expenses are not included. Each currency is kept on its own.</Muted>
      </Sheet>

      <Sheet visible={!!detail} title={detail?.name ?? 'Expense'} size="medium" onClose={() => setDetail(null)}>
        {detail ? (
          <>
            <View style={styles.detailHead}>
              <IconTile icon={category(detail.category).icon} tint={category(detail.category).tint} size={44} />
              <View style={{ flex: 1 }}>
                <Money amount={Number(detail.amount)} currency={detail.currency} size="title2" />
                <Muted>
                  {detail.you_paid ? 'You' : detail.paid_by_name} paid · {prettyDay(detail.spent_on)} · {category(detail.category).label}
                </Muted>
              </View>
            </View>
            {detail.refund_pending ? <Muted>A refund for this booking is pending.</Muted> : null}
            {detail.splits.length > 0 ? (
              <RowGroup title={`Split ${detail.split_count} way${detail.split_count === 1 ? '' : 's'}`}>
                {detail.splits.map((s, i) => (
                  <ListRow
                    key={s.user_id ?? i}
                    leading={<Avatar name={s.name} size={30} />}
                    title={s.user_id === me?.user_id ? 'You' : s.name}
                    trailing={<Money amount={Number(s.amount)} currency={detail.currency} size="subhead" />}
                  />
                ))}
              </RowGroup>
            ) : (
              <Muted>
                Split {detail.split_count} way{detail.split_count === 1 ? '' : 's'}. You are not part of it, so the shares stay
                private to the people in it.
              </Muted>
            )}
            {detail.can_edit ? <Button label="Edit" icon="pencil" variant="secondary" onPress={() => openEdit(detail)} /> : null}
            {detail.can_delete ? (
              <Button label="Delete expense" icon="trash" variant="danger" onPress={() => void deleteExpense(detail)} />
            ) : null}
          </>
        ) : null}
      </Sheet>

      <Sheet visible={!!payeeDebt} title={payeeDebt?.name ?? 'Settle up'} size="medium" error={error} onClose={() => setPayee(null)}>
        {payeeDebt ? (
          <RowGroup>
            {payeeDebt.lines.map(({ currency, person }) => {
              const amount = Number(person.amount);
              return (
                <ListRow
                  key={currency}
                  title={formatMoney(Math.abs(amount), currency)}
                  subtitle={amount < 0 ? `You owe ${person.name}` : `${person.name} owes you`}
                  chevron={false}
                  trailing={
                    <View style={styles.debtRight}>
                      <Button
                        label="Mark paid"
                        size="sm"
                        variant="secondary"
                        busy={busy}
                        accessibilityLabel={`Mark ${formatMoney(amount, currency)} with ${person.name} as paid`}
                        onPress={() => void recordPayment(currency, person, Math.abs(amount))}
                      />
                      <Button
                        label="Part payment"
                        size="sm"
                        variant="quiet"
                        onPress={() => {
                          setSettleAmount(Math.abs(amount).toFixed(2));
                          setPayee(null);
                          setSettle({ currency, person });
                        }}
                      />
                    </View>
                  }
                />
              );
            })}
          </RowGroup>
        ) : null}
      </Sheet>

      <Sheet
        visible={!!settle}
        title="Record settlement"
        size="medium"
        error={error}
        onClose={() => setSettle(null)}
        footer={<Button label="Record settlement" busy={busy} busyLabel="Saving…" onPress={() => void saveSettlement()} />}>
        {settle ? (
          <>
            <View style={styles.detailHead}>
              <Avatar name={settle.person.name} size={44} />
              <Text style={styles.settleText}>
                {Number(settle.person.amount) < 0
                  ? `You paid ${settle.person.name}`
                  : `${settle.person.name} paid you`}
              </Text>
            </View>
            <View style={styles.amountBox}>
              <Text style={styles.currency}>{settle.currency}</Text>
              <TextInput
                value={settleAmount}
                onChangeText={setSettleAmount}
                keyboardType="decimal-pad"
                accessibilityLabel={`Amount in ${settle.currency}`}
                style={styles.amountInput}
              />
            </View>
            <Muted>
              The full balance is {formatMoney(Math.abs(Number(settle.person.amount)), settle.currency)}. Change it to record part of
              it.
            </Muted>
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = createStyles(() => ({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kicker: { ...type.footnote, fontWeight: '600', color: theme.muted, letterSpacing: 0.6, textTransform: 'uppercase' },
  allSquare: { ...type.title2, color: theme.ink },
  balanceLine: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  balanceLabel: { ...type.headline, color: theme.ink },
  debtRight: { alignItems: 'flex-end', gap: 6 },
  dim: { opacity: 0.6 },
  detailHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  settleText: { ...type.headline, color: theme.ink, flex: 1 },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: radius.row,
    backgroundColor: theme.surfaceMuted,
  },
  currency: { ...type.headline, color: theme.muted },
  amountInput: { flex: 1, ...type.display, color: theme.ink, paddingVertical: 8, fontVariant: ['tabular-nums'] },
}));
