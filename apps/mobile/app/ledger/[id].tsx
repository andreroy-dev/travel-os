import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { DateField, dateFromIso, isoDate } from '@/components/DateField';
import { ChoicePicker, CurrencyPicker } from '@/components/Pickers';
import { Button, Card, DangerButton, Empty, ErrorNote, Field, LinkButton, Muted, Screen, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { enqueue, newKey } from '@/lib/outbox';
import { confirmAction } from '@/lib/confirm';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import type { Ledger, LedgerBalance, LedgerPerson, Member } from '@/lib/types';

const RED = '#b3402a';

type SplitMode = 'equal' | 'percent' | 'exact' | 'shares';

const MODES: { value: SplitMode; label: string }[] = [
  { value: 'equal', label: 'Equally' },
  { value: 'percent', label: '%' },
  { value: 'exact', label: 'Amounts' },
  { value: 'shares', label: 'Shares' },
];

function num(text: string | undefined) {
  const value = Number((text ?? '').replace(',', '.'));
  return Number.isFinite(value) ? value : NaN;
}

function splitHint(mode: SplitMode, values: Record<string, string>, total: number, currency: string) {
  const sum = Object.values(values).reduce((acc, v) => acc + (Number.isFinite(num(v)) ? num(v) : 0), 0);
  if (mode === 'percent') return `${sum.toFixed(2).replace(/\.00$/, '')}% of 100% given. Leave someone blank to leave them out.`;
  if (mode === 'exact') {
    const left = (Number.isFinite(total) ? total : 0) - sum;
    return Math.abs(left) < 0.005 ? 'Adds up to the total.' : `${left.toFixed(2)} ${currency} ${left > 0 ? 'still to share out' : 'too much'}.`;
  }
  return 'A couple can take 2 shares, a child 1. Blank means not in it.';
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmt(amount: string | number, currency: string) {
  const n = Math.abs(Number(amount));
  return `${n.toLocaleString(undefined, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} ${currency}`;
}

type Tab = 'expenses' | 'activity';

/**
 * Trip expenses, Splitwise style. Everyone sees the whole trip's costs, but only their own shares and the
 * debts they are part of. Each currency is settled on its own.
 */
export default function LedgerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [tab, setTab] = useState<Tab>('expenses');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [spentOn, setSpentOn] = useState<Date | null>(null); // null = today
  const [category, setCategory] = useState('other');
  const [payer, setPayer] = useState<string | null>(null);
  const [shared, setShared] = useState<string[] | null>(null); // null = everyone
  const [mode, setMode] = useState<SplitMode>('equal');
  const [values, setValues] = useState<Record<string, string>>({});
  const [settling, setSettling] = useState<string | null>(null); // "currency:userId"
  const [settleAmount, setSettleAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const base = `/travel-spaces/${id}`;
  const me = ledger?.members.find((m) => m.is_you);
  const myRole = members.find((m) => m.is_you)?.role;
  const canAdd = myRole === 'owner' || myRole === 'editor';
  const everyone = ledger?.members ?? [];

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      Promise.all([api<Ledger>(`${base}/ledger`, { token }), api<Member[]>(`${base}/members`, { token })])
        .then(([l, m]) => {
          setLedger(l);
          setMembers(m);
        })
        .catch(() => setError('Could not load the trip expenses.'));
    }, [base, token]),
  );

  async function call(method: string, path: string, body?: unknown, queue?: string) {
    if (!token) return false;
    setBusy(true);
    setError(null);
    const key = newKey();
    try {
      setLedger(await api<Ledger>(`${base}${path}`, { method, token, body, headers: { 'Idempotency-Key': key } }));
      return true;
    } catch (e) {
      if (queue && e instanceof ApiError && e.status === 0) {
        // Offline: keep it on the phone and send it when the connection returns.
        await enqueue({ key, method, path: `${base}${path}`, body, label: queue });
        setError('You are offline. Saved on this phone, it will sync when you are back online.');
        return true;
      }
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addExpense() {
    const value = Number(amount.replace(',', '.'));
    if (!name.trim() || !Number.isFinite(value) || value <= 0) {
      setError('Add what it was for and an amount.');
      return;
    }
    let split: Record<string, string> | undefined;
    if (mode !== 'equal') {
      split = {};
      for (const m of everyone) {
        const raw = (values[m.user_id] ?? '').trim();
        if (!raw) continue;
        const n = num(raw);
        if (!Number.isFinite(n) || n < 0) {
          setError(`Check the value for ${m.is_you ? 'you' : m.name}.`);
          return;
        }
        if (n > 0) split[m.user_id] = mode === 'exact' ? n.toFixed(2) : String(n);
      }
      if (Object.keys(split).length === 0) {
        setError('Fill in how much each person takes on.');
        return;
      }
    }
    const ok = await call('POST', '/ledger/expenses', {
      name: name.trim(),
      amount: value.toFixed(2),
      currency,
      spent_on: spentOn ? isoDate(spentOn) : today(),
      category,
      paid_by_user_id: payer ?? undefined,
      split_member_ids: mode === 'equal' ? (shared ?? undefined) : undefined,
      split_mode: mode,
      split_values: split,
    }, `${name.trim()} · ${value.toFixed(2)} ${currency}`);
    if (ok) {
      setName('');
      setAmount('');
      setShared(null);
      setMode('equal');
      setValues({});
      setPayer(null);
      setSpentOn(null);
      setCategory('other');
      setAdding(false);
    }
  }

  function toggleShare(userId: string) {
    const current = shared ?? everyone.map((m) => m.user_id);
    const next = current.includes(userId) ? current.filter((u) => u !== userId) : [...current, userId];
    setShared(next.length === everyone.length ? null : next);
  }

  function openSettle(b: LedgerBalance, p: LedgerPerson) {
    const key = `${b.currency}:${p.user_id}`;
    setSettling(settling === key ? null : key);
    setSettleAmount(Math.abs(Number(p.amount)).toFixed(2));
  }

  async function settle(b: LedgerBalance, p: LedgerPerson) {
    if (!me) return;
    const value = Number(settleAmount.replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter how much was paid.');
      return;
    }
    const iOwe = Number(p.amount) < 0;
    const text = iOwe ? `You paid ${p.name} ${fmt(value, b.currency)}?` : `${p.name} paid you ${fmt(value, b.currency)}?`;
    if (!(await confirmAction('Record payment', text, 'Paid'))) return;
    const ok = await call('POST', '/ledger/payments', {
      from_user_id: iOwe ? me.user_id : p.user_id,
      to_user_id: iOwe ? p.user_id : me.user_id,
      amount: value.toFixed(2),
      currency: b.currency,
      paid_on: today(),
    });
    if (ok) setSettling(null);
  }

  const settled = ledger && ledger.balances.length === 0;
  const hasAnything = ledger && (ledger.expenses.length > 0 || ledger.payments.length > 0);

  return (
    <Screen>
      <ErrorNote message={error} />

      {ledger ? (
        <Card>
          <Text style={styles.kicker}>Your balance</Text>
          {settled ? (
            <Text style={styles.big}>{hasAnything ? 'You are all settled up' : 'Nothing to settle yet'}</Text>
          ) : (
            ledger.balances.map((b) => {
              const net = Number(b.net);
              return (
                <Text key={b.currency} style={[styles.big, net > 0 ? styles.pos : net < 0 ? styles.neg : null]}>
                  {net > 0 ? `You are owed ${fmt(net, b.currency)}` : net < 0 ? `You owe ${fmt(net, b.currency)}` : `Even in ${b.currency}`}
                </Text>
              );
            })
          )}
          <Muted>Only the costs you are part of count towards this.</Muted>
        </Card>
      ) : null}

      {ledger?.balances.map((b) => (
        <Card key={b.currency}>
          <View style={styles.line}>
            <Text style={styles.heading}>{b.currency}</Text>
            <Muted>
              {Number(b.you_owe) > 0 ? `you owe ${fmt(b.you_owe, b.currency)}` : ''}
              {Number(b.you_owe) > 0 && Number(b.owed_to_you) > 0 ? ' · ' : ''}
              {Number(b.owed_to_you) > 0 ? `owed ${fmt(b.owed_to_you, b.currency)}` : ''}
            </Muted>
          </View>
          {b.people.map((p) => {
            const owe = Number(p.amount) < 0;
            const key = `${b.currency}:${p.user_id}`;
            const open = settling === key;
            return (
              <View key={p.user_id} style={styles.person}>
                <View style={styles.line}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{p.name.slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{p.name}</Text>
                    <Text style={[styles.sub, { color: owe ? RED : theme.moss }]}>
                      {owe ? `you owe ${fmt(p.amount, b.currency)}` : `owes you ${fmt(p.amount, b.currency)}`}
                    </Text>
                  </View>
                  <Pressable onPress={() => openSettle(b, p)} style={styles.settleBtn}>
                    <Text style={styles.settleText}>{open ? 'Close' : 'Settle up'}</Text>
                  </Pressable>
                </View>
                {open ? (
                  <View style={styles.settleBox}>
                    <Field
                      label={`Amount in ${b.currency} (pay all or part)`}
                      value={settleAmount}
                      onChangeText={setSettleAmount}
                      keyboardType="decimal-pad"
                    />
                    <Button label={owe ? 'Record: I paid' : 'Record: they paid me'} busy={busy} onPress={() => void settle(b, p)} />
                  </View>
                ) : null}
              </View>
            );
          })}
        </Card>
      ))}

      {canAdd ? (
        adding ? (
          <Card>
            <Text style={styles.heading}>New trip expense</Text>
            <Field label="What for" value={name} onChangeText={setName} placeholder="Dinner" />
            <Field label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
            <CurrencyPicker value={currency} onChange={setCurrency} />
            <ChoicePicker
              label="Category"
              value={category}
              options={[
                { value: 'groceries', label: 'Food' },
                { value: 'transport', label: 'Transport' },
                { value: 'rent', label: 'Stay' },
                { value: 'entertainment', label: 'Activities' },
                { value: 'utilities', label: 'Bills' },
                { value: 'fitness', label: 'Fitness' },
                { value: 'other', label: 'Other' },
              ]}
              onChange={setCategory}
            />
            <DateField
              label="Date"
              value={spentOn ?? dateFromIso(today())}
              onChange={(d) => setSpentOn(d)}
              placeholder="Today"
              clearable={false}
            />
            <Text style={styles.label}>Paid by</Text>
            <View style={styles.chips}>
              {everyone.map((m) => {
                const on = (payer ?? me?.user_id) === m.user_id;
                return (
                  <Pressable key={m.user_id} onPress={() => setPayer(m.user_id)} style={[styles.chip, on && styles.chipOn]}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{m.is_you ? 'You' : m.name}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.label}>Split</Text>
            <View style={styles.tabs}>
              {MODES.map((m) => (
                <Pressable
                  key={m.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: mode === m.value }}
                  onPress={() => setMode(m.value)}
                  style={[styles.tab, mode === m.value && styles.tabOn]}>
                  <Text style={[styles.tabText, mode === m.value && styles.tabTextOn]}>{m.label}</Text>
                </Pressable>
              ))}
            </View>
            {mode === 'equal' ? (
              <>
                <View style={styles.chips}>
                  {everyone.map((m) => {
                    const on = (shared ?? everyone.map((x) => x.user_id)).includes(m.user_id);
                    return (
                      <Pressable key={m.user_id} onPress={() => toggleShare(m.user_id)} style={[styles.chip, on && styles.chipOn]}>
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{m.is_you ? 'You' : m.name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Muted>Split evenly. {currency} stays {currency}; each currency is settled on its own.</Muted>
              </>
            ) : (
              <>
                {everyone.map((m) => (
                  <View key={m.user_id} style={styles.line}>
                    <Text style={styles.name}>{m.is_you ? 'You' : m.name}</Text>
                    <TextInput
                      value={values[m.user_id] ?? ''}
                      onChangeText={(text) => setValues((v) => ({ ...v, [m.user_id]: text }))}
                      keyboardType="decimal-pad"
                      placeholder={mode === 'percent' ? '0 %' : mode === 'exact' ? `0.00 ${currency}` : '0'}
                      placeholderTextColor={theme.muted}
                      accessibilityLabel={`${MODES.find((x) => x.value === mode)?.label} for ${m.is_you ? 'you' : m.name}`}
                      style={styles.splitInput}
                    />
                  </View>
                ))}
                <Muted>{splitHint(mode, values, num(amount), currency)}</Muted>
              </>
            )}
            <Button label="Add expense" busy={busy} onPress={() => void addExpense()} />
            <Button label="Cancel" tone="quiet" onPress={() => setAdding(false)} />
          </Card>
        ) : (
          <Button label="Add a trip expense" onPress={() => setAdding(true)} />
        )
      ) : null}

      {ledger && !hasAnything ? (
        <Empty title="No trip expenses yet" body="Add one and pick who it is split between. Your own private spending stays in Expenses." />
      ) : null}

      {hasAnything ? (
        <View style={styles.tabs}>
          {(['expenses', 'activity'] as Tab[]).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabOn]}>
              <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>{t === 'expenses' ? 'Trip expenses' : 'Activity'}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {ledger && tab === 'expenses' && ledger.expenses.length > 0 ? (
        <Card>
          {ledger.expenses.map((e) => (
            <View key={e.id} style={[styles.expense, !e.involved && styles.dim]}>
              <View style={styles.line}>
                <Text style={styles.name}>{e.name}</Text>
                <Text style={styles.amount}>{fmt(e.amount, e.currency)}</Text>
              </View>
              <Muted>
                {e.you_paid ? 'You' : e.paid_by_name} paid · {prettyDay(e.spent_on)} · split {e.split_count} way{e.split_count === 1 ? '' : 's'}
              </Muted>
              {e.involved ? (
                <Text style={[styles.sub, { color: e.you_paid ? theme.moss : RED }]}>
                  {e.you_paid
                    ? `you lent ${fmt(e.your_effect ?? 0, e.currency)}`
                    : `you borrowed ${fmt(e.your_share ?? 0, e.currency)}`}
                </Text>
              ) : (
                <Text style={styles.notIn}>You have not been added to this expense. You don&apos;t need to split it, but it still shows for you.</Text>
              )}
              {e.can_delete ? (
                <DangerButton
                  compact
                  label="Delete expense"
                  accessibilityLabel={`Delete expense ${e.name}`}
                  onPress={async () => {
                    if (await confirmAction('Delete expense', `Remove ${e.name}?`, 'Delete')) await call('DELETE', `/ledger/expenses/${e.id}`);
                  }}
                />
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}

      {ledger && tab === 'activity' && hasAnything ? (
        <>
          {ledger.payments.length > 0 ? (
            <Card>
              <Text style={styles.heading}>Your payments</Text>
              {ledger.payments.map((p) => (
                <View key={p.id} style={styles.expense}>
                  <View style={styles.line}>
                    <Text style={styles.name}>
                      {p.you_paid ? `You paid ${p.to_name}` : `${p.from_name} paid you`}
                    </Text>
                    <Text style={[styles.amount, { color: theme.moss }]}>{fmt(p.amount, p.currency)}</Text>
                  </View>
                  <Muted>{prettyDay(p.paid_on)}</Muted>
                  {p.can_delete ? (
                    <LinkButton
                      label="Undo payment"
                      tone="danger"
                      onPress={async () => {
                        if (await confirmAction('Undo payment', 'Remove this payment? The balance comes back.', 'Remove'))
                          await call('DELETE', `/ledger/payments/${p.id}`);
                      }}
                    />
                  ) : null}
                </View>
              ))}
            </Card>
          ) : null}
          <Card>
            <Text style={styles.heading}>Everything that happened</Text>
            {ledger.timeline.map((t) => (
              <View key={t.id} style={[styles.expense, !t.involved && t.kind === 'expense' && styles.dim]}>
                <View style={styles.line}>
                  <Text style={[styles.name, { fontWeight: '500' }]}>{t.text}</Text>
                  <Text style={styles.amount}>{fmt(t.amount, t.currency)}</Text>
                </View>
                <Muted>{prettyDay(t.at.slice(0, 10))}</Muted>
              </View>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  kicker: { color: theme.muted, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  big: { color: theme.ink, fontSize: 22, fontWeight: '700' },
  pos: { color: theme.moss },
  neg: { color: RED },
  heading: { color: theme.ink, fontSize: 17, fontWeight: '700' },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  person: { gap: 8, paddingVertical: 4 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#e8e1d4', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: theme.ink, fontWeight: '700' },
  name: { color: theme.ink, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  sub: { fontSize: 13, fontWeight: '600' },
  amount: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  settleBtn: { backgroundColor: theme.moss, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  settleText: { color: '#fffdf8', fontWeight: '700', fontSize: 13 },
  settleBox: { gap: 8, paddingLeft: 46 },
  expense: { gap: 4, paddingVertical: 8 },
  dim: { opacity: 0.6 },
  splitInput: {
    minWidth: 110,
    textAlign: 'right',
    borderWidth: 1,
    borderColor: '#d8cfc2',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: theme.ink,
    fontSize: 15,
    backgroundColor: '#fff',
  },
  notIn: { color: theme.muted, fontSize: 13, fontStyle: 'italic' },
  label: { color: theme.muted, fontSize: 13, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: '#d8cfc2', paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  chipText: { color: theme.ink, fontWeight: '600' },
  chipTextOn: { color: '#fffdf8' },
  tabs: { flexDirection: 'row', backgroundColor: '#ece6da', borderRadius: 12, padding: 3 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  tabOn: { backgroundColor: '#fff' },
  tabText: { color: theme.muted, fontWeight: '600' },
  tabTextOn: { color: theme.ink },
  link: { color: RED, fontWeight: '700' },
});
