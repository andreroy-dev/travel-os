import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CurrencyPicker } from '@/components/Pickers';
import { Button, Card, Empty, ErrorNote, Field, Muted, Screen, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { prettyDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import type { Ledger, LedgerTransfer, Member } from '@/lib/types';


function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Shared trip ledger: one trip currency, rate fixed when each cost is entered, balances by person. */
export default function LedgerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [rate, setRate] = useState('');
  const [needRate, setNeedRate] = useState(false);
  const [payer, setPayer] = useState<string | null>(null);
  const [shared, setShared] = useState<string[] | null>(null); // null = everyone
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const base = `/travel-spaces/${id}`;
  const me = members.find((m) => m.is_you);
  const canWrite = me ? me.role === 'owner' || me.role === 'editor' : false;
  const isOwner = me?.role === 'owner';

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      Promise.all([api<Ledger>(`${base}/ledger`, { token }), api<Member[]>(`${base}/members`, { token })])
        .then(([l, m]) => {
          setLedger(l);
          setMembers(m);
          if (l.currency) setCurrency(l.currency);
        })
        .catch(() => setError('Could not load the ledger.'));
    }, [base, token]),
  );

  async function call(method: string, path: string, body?: unknown) {
    if (!token) return false;
    setBusy(true);
    setError(null);
    try {
      setLedger(await api<Ledger>(`${base}${path}`, { method, token, body }));
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 422 && /rate/i.test(e.message)) setNeedRate(true);
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addExpense() {
    const value = Number(amount);
    if (!name.trim() || !Number.isFinite(value) || value <= 0) {
      setError('Add what it was for and an amount.');
      return;
    }
    const ok = await call('POST', '/ledger/expenses', {
      name: name.trim(),
      amount: value.toFixed(2),
      currency,
      spent_on: today(),
      paid_by_user_id: payer ?? undefined,
      split_member_ids: shared ?? undefined,
      rate: rate ? rate : undefined,
    });
    if (ok) {
      setName('');
      setAmount('');
      setRate('');
      setNeedRate(false);
      setShared(null);
      setAdding(false);
    }
  }

  function toggleShare(userId: string) {
    const current = shared ?? members.map((m) => m.user_id);
    const next = current.includes(userId) ? current.filter((u) => u !== userId) : [...current, userId];
    setShared(next.length === members.length ? null : next);
  }

  async function settle(t: LedgerTransfer) {
    const ok = await confirmAction('Record payment', `${t.from_name} paid ${t.to_name} ${t.amount} ${ledger?.currency}?`, 'Record');
    if (ok) await call('POST', '/ledger/payments', { from_user_id: t.from_user_id, to_user_id: t.to_user_id, amount: t.amount });
  }

  const code = ledger?.currency;
  const sharedIds = shared ?? members.map((m) => m.user_id);

  return (
    <Screen>
      <ErrorNote message={error} />
      {ledger && !code ? (
        <Empty title="No shared costs yet" body="The first cost you add sets the trip currency. Everyone settles up in it." />
      ) : null}

      {ledger && ledger.balances.length > 0 && code ? (
        <Card>
          <Text style={styles.heading}>Balances in {code}</Text>
          {ledger.balances.map((b) => {
            const net = Number(b.net);
            return (
              <View key={b.user_id} style={styles.line}>
                <Text style={styles.name}>{b.is_you ? 'You' : b.display_name}</Text>
                <Text style={[styles.amount, net > 0 && styles.owedTo, net < 0 && styles.owes]}>
                  {net > 0 ? `is owed ${b.net}` : net < 0 ? `owes ${(-net).toFixed(2)}` : 'settled'}
                </Text>
              </View>
            );
          })}
        </Card>
      ) : null}

      {ledger && ledger.transfers.length > 0 ? (
        <Card>
          <Text style={styles.heading}>To settle up</Text>
          {ledger.transfers.map((t) => (
            <View key={`${t.from_user_id}${t.to_user_id}`} style={styles.transfer}>
              <Text style={styles.name}>
                {t.from_name} pays {t.to_name} {t.amount} {code}
              </Text>
              {canWrite ? <Button label="Mark as paid" tone="quiet" busy={busy} onPress={() => void settle(t)} /> : null}
            </View>
          ))}
        </Card>
      ) : null}

      {canWrite ? (
        adding ? (
          <Card>
            <Text style={styles.heading}>New shared cost</Text>
            <Field label="What for" value={name} onChangeText={setName} placeholder="Dinner" />
            <Field label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
            <CurrencyPicker value={currency} onChange={setCurrency} />
            {code && currency !== code ? (
              <Field
                label={`Rate to ${code} (optional)`}
                value={rate}
                onChangeText={setRate}
                keyboardType="decimal-pad"
                placeholder={needRate ? `Required: 1 ${currency} = ? ${code}` : 'Use today’s rate'}
              />
            ) : null}
            <Text style={styles.label}>Paid by</Text>
            <View style={styles.chips}>
              {members.map((m) => {
                const on = (payer ?? me?.user_id) === m.user_id;
                return (
                  <Pressable key={m.user_id} onPress={() => setPayer(m.user_id)} style={[styles.chip, on && styles.chipOn]}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{m.is_you ? 'You' : (m.display_name ?? m.email ?? 'Member')}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.label}>Split between</Text>
            <View style={styles.chips}>
              {members.map((m) => {
                const on = sharedIds.includes(m.user_id);
                return (
                  <Pressable key={m.user_id} onPress={() => toggleShare(m.user_id)} style={[styles.chip, on && styles.chipOn]}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{m.is_you ? 'You' : (m.display_name ?? m.email ?? 'Member')}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Button label="Add cost" busy={busy} onPress={() => void addExpense()} />
            <Button label="Cancel" tone="quiet" onPress={() => setAdding(false)} />
          </Card>
        ) : (
          <Button label="Add a shared cost" onPress={() => setAdding(true)} />
        )
      ) : null}

      {ledger && ledger.expenses.length > 0 ? (
        <Card>
          <Text style={styles.heading}>Costs</Text>
          {ledger.expenses.map((e) => (
            <View key={e.id} style={styles.expense}>
              <View style={styles.line}>
                <Text style={styles.name}>{e.name}</Text>
                <Text style={styles.amount}>
                  {e.amount} {e.currency}
                </Text>
              </View>
              <Muted>
                {e.paid_by_name} paid · {prettyDay(e.spent_on)} · split {e.splits.length} way{e.splits.length === 1 ? '' : 's'}
                {e.currency !== code ? ` · ${e.ledger_amount} ${code} at ${e.fx_rate}` : ''}
              </Muted>
              {canWrite ? (
                <Pressable
                  onPress={async () => {
                    if (await confirmAction('Delete cost', `Remove ${e.name}?`, 'Delete')) await call('DELETE', `/ledger/expenses/${e.id}`);
                  }}>
                  <Text style={styles.link}>Delete</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}

      {ledger && ledger.payments.length > 0 ? (
        <Card>
          <Text style={styles.heading}>Payments</Text>
          {ledger.payments.map((p) => (
            <View key={p.id} style={styles.line}>
              <Muted>
                {p.from_name} → {p.to_name} · {prettyDay(p.paid_on)}
              </Muted>
              <Text style={styles.amount}>
                {p.amount} {code}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      {ledger?.can_change_currency && isOwner ? (
        <Muted>Trip currency can still be changed until the first cost is added.</Muted>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { color: theme.ink, fontSize: 17, fontWeight: '700' },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { color: theme.ink, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  amount: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  owedTo: { color: theme.moss },
  owes: { color: '#b3402a' },
  transfer: { gap: 6 },
  expense: { gap: 4, paddingVertical: 4 },
  label: { color: theme.muted, fontSize: 13, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: '#d8cfc2', paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  chipText: { color: theme.ink, fontWeight: '600' },
  chipTextOn: { color: '#fffdf8' },
  link: { color: '#b3402a', fontWeight: '700' },
});
