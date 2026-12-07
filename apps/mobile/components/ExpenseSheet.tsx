import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { DateField, dateFromIso, isoDate } from '@/components/DateField';
import { PressableScale } from '@/components/motion';
import { CurrencyPicker } from '@/components/Pickers';
import { Sheet } from '@/components/Sheet';
import { Avatar, Button, Chip, ChipRow, Field, Segmented, formatMoney, radius, theme, type } from '@/components/ui';
import { tripCategories } from '@/lib/categories';
import { error as errorHaptic, select, warning } from '@/lib/haptics';
import type { LedgerExpense, LedgerMember } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares';

const MODES: { value: SplitMode; label: string }[] = [
  { value: 'equal', label: 'Equally' },
  { value: 'exact', label: 'Amounts' },
  { value: 'percent', label: '%' },
  { value: 'shares', label: 'Shares' },
];

export type ExpenseBody = {
  /** A personal expense is only yours: no payer or split. A group expense is shared. */
  kind?: 'personal' | 'group';
  name: string;
  amount: string;
  currency: string;
  spent_on: string;
  category: string;
  paid_by_user_id?: string;
  split_member_ids?: string[];
  split_mode: SplitMode;
  split_values?: Record<string, string>;
  booking_id?: string;
};

export type ExpenseDraft = { name?: string; amount?: string; currency?: string; category?: string; booking_id?: string };

function num(text: string | undefined) {
  const value = Number((text ?? '').replace(',', '.').trim());
  return (text ?? '').trim() && Number.isFinite(value) ? value : NaN;
}

function dayOffset(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

/**
 * Add or edit a trip expense (UI/UX plan 4.2). Amount first, then what for, category, date, and a
 * "Paid by · split" summary that opens the split editor. The save button stays pinned to the bottom.
 */
export function ExpenseSheet({
  visible,
  onClose,
  members,
  editing,
  draft,
  defaultCurrency,
  busy,
  error,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  members: LedgerMember[];
  editing: LedgerExpense | null;
  draft?: ExpenseDraft | null;
  defaultCurrency: string;
  busy: boolean;
  error: string | null;
  onSubmit: (body: ExpenseBody) => Promise<boolean>;
}) {
  useScheme();
  const me = members.find((m) => m.is_you);
  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [categoryId, setCategoryId] = useState('other');
  const [day, setDay] = useState(dayOffset(0));
  const [pickDay, setPickDay] = useState(false);
  const [payer, setPayer] = useState<string | null>(null);
  const [kind, setKind] = useState<'personal' | 'group'>('group');
  const [mode, setMode] = useState<SplitMode>('equal');
  const [shared, setShared] = useState<string[] | null>(null); // null = everyone
  const [values, setValues] = useState<Record<string, string>>({});
  const [splitOpen, setSplitOpen] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Fill the form each time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    setLocalError(null);
    setSplitOpen(false);
    setKind('group');
    if (editing) {
      setAmount(editing.amount);
      setName(editing.name);
      setCurrency(editing.currency);
      setCategoryId(editing.category);
      setDay(editing.spent_on);
      setPickDay(editing.spent_on !== dayOffset(0) && editing.spent_on !== dayOffset(-1));
      setPayer(editing.paid_by);
      const known = editing.splits.filter((s) => s.user_id && members.some((m) => m.user_id === s.user_id));
      const amounts = known.map((s) => Number(s.amount));
      const even = amounts.length > 0 && Math.max(...amounts) - Math.min(...amounts) <= 0.011;
      if (known.length === 0 || even) {
        setMode('equal');
        const ids = known.map((s) => s.user_id as string);
        setShared(ids.length === 0 || ids.length === members.length ? null : ids);
        setValues({});
      } else {
        setMode('exact');
        setShared(null);
        setValues(Object.fromEntries(known.map((s) => [s.user_id as string, Number(s.amount).toFixed(2)])));
      }
    } else {
      setAmount(draft?.amount ?? '');
      setName(draft?.name ?? '');
      setCurrency(draft?.currency ?? defaultCurrency);
      setCategoryId(draft?.category ?? 'eating_out');
      setDay(dayOffset(0));
      setPickDay(false);
      setPayer(null);
      setMode('equal');
      setShared(null);
      setValues({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, editing?.id]);

  const total = num(amount);
  const payerId = payer ?? me?.user_id ?? null;
  const payerName = members.find((m) => m.user_id === payerId);
  const inEqual = shared ?? members.map((m) => m.user_id);
  const symbol = '';

  const sum = Object.values(values).reduce((acc, v) => acc + (Number.isFinite(num(v)) ? num(v) : 0), 0);
  const given = members.filter((m) => Number.isFinite(num(values[m.user_id])) && num(values[m.user_id]) > 0);
  let remaining: { text: string; ok: boolean } = { text: '', ok: true };
  if (mode === 'exact') {
    const left = (Number.isFinite(total) ? total : 0) - sum;
    remaining = Math.abs(left) < 0.005
      ? { text: 'Adds up to the total', ok: true }
      : { text: left > 0 ? `${formatMoney(left, currency)} left to share` : `${formatMoney(-left, currency)} too much`, ok: false };
  } else if (mode === 'percent') {
    const left = 100 - sum;
    remaining = Math.abs(left) < 0.005
      ? { text: 'Adds up to 100%', ok: true }
      : { text: left > 0 ? `${+left.toFixed(2)}% left` : `${+(-left).toFixed(2)}% too much`, ok: false };
  } else if (mode === 'shares') {
    remaining = sum > 0 && Number.isFinite(total)
      ? { text: `${+sum.toFixed(2)} shares · ${formatMoney(total / sum, currency)} each share`, ok: true }
      : { text: 'Give each person a number of shares', ok: false };
  }

  const splitSummary =
    mode === 'equal'
      ? inEqual.length === members.length
        ? `split equally between everyone`
        : `split equally between ${inEqual.length}`
      : mode === 'exact'
        ? `split by amounts (${given.length})`
        : mode === 'percent'
          ? `split by % (${given.length})`
          : `split by shares (${given.length})`;

  function fail(message: string) {
    errorHaptic();
    setLocalError(message);
  }

  async function save() {
    setLocalError(null);
    if (!Number.isFinite(total) || total <= 0) return fail('Enter the amount.');
    if (!name.trim()) return fail('Add what it was for.');
    let split: Record<string, string> | undefined;
    if (kind === 'personal') {
      const ok = await onSubmit({ kind, name: name.trim(), amount: total.toFixed(2), currency, spent_on: day, category: categoryId, split_mode: 'equal' });
      if (ok) onClose();
      return;
    }
    if (mode === 'equal') {
      if (inEqual.length === 0) return fail('Pick at least one person to split with.');
    } else {
      if (!remaining.ok) {
        warning();
        setSplitOpen(true);
        setLocalError(`The split does not add up yet: ${remaining.text.toLowerCase()}.`);
        return;
      }
      split = {};
      for (const m of given) {
        const n = num(values[m.user_id]);
        split[m.user_id] = mode === 'exact' ? n.toFixed(2) : String(n);
      }
    }
    const ok = await onSubmit({
      kind: 'group',
      name: name.trim(),
      amount: total.toFixed(2),
      currency,
      spent_on: day,
      category: categoryId,
      paid_by_user_id: payerId ?? undefined,
      split_mode: mode,
      split_member_ids: mode === 'equal' && shared ? shared : undefined,
      split_values: split,
      booking_id: editing ? undefined : draft?.booking_id,
    });
    if (ok) onClose();
  }

  function toggleShare(userId: string) {
    select();
    const next = inEqual.includes(userId) ? inEqual.filter((u) => u !== userId) : [...inEqual, userId];
    setShared(next.length === members.length ? null : next);
  }

  const today = dayOffset(0);
  const yesterday = dayOffset(-1);

  return (
    <Sheet
      visible={visible}
      title={editing ? 'Edit expense' : kind === 'personal' ? 'New personal expense' : 'New group expense'}
      onClose={onClose}
      error={localError ?? error}
      footer={<Button label={editing ? 'Save changes' : 'Add expense'} busy={busy} busyLabel="Saving…" onPress={() => void save()} />}>
      {!editing && !draft?.booking_id ? (
        <Segmented
          options={[
            { value: 'group', label: 'Group expense' },
            { value: 'personal', label: 'Personal expense' },
          ]}
          value={kind}
          onChange={setKind}
        />
      ) : null}
      {kind === 'personal' ? <Text style={styles.note}>Only you see this. It is added to your own expenses and is not split.</Text> : null}
      <View style={styles.amountRow}>
        <PressableScale
          accessibilityLabel={`Currency, ${currency}. Change`}
          onPress={() => setCurrencyOpen(true)}
          style={styles.currency}>
          <Text style={styles.currencyText}>{currency}</Text>
          <SymbolView name="chevron.down" size={11} tintColor={theme.muted} />
        </PressableScale>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder={`${symbol}0`}
          placeholderTextColor={theme.faint}
          accessibilityLabel="Amount"
          autoFocus={!editing && !draft?.amount}
          style={styles.amountInput}
        />
      </View>
      <CurrencyPicker value={currency} onChange={setCurrency} opened={currencyOpen} onClose={() => setCurrencyOpen(false)} />

      <Field label="What for" value={name} onChangeText={setName} placeholder="Dinner at the harbour" />

      <Text style={styles.label}>Category</Text>
      <ChipRow>
        {tripCategories.map((c) => (
          <Chip key={c.id} label={c.label} icon={c.icon} selected={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
        ))}
      </ChipRow>

      <Text style={styles.label}>Date</Text>
      <ChipRow>
        <Chip label="Today" selected={!pickDay && day === today} onPress={() => { setPickDay(false); setDay(today); }} />
        <Chip label="Yesterday" selected={!pickDay && day === yesterday} onPress={() => { setPickDay(false); setDay(yesterday); }} />
        <Chip label="Other day" icon="calendar" selected={pickDay} onPress={() => setPickDay(true)} />
      </ChipRow>
      {pickDay ? (
        <DateField label="Day" value={dateFromIso(day)} onChange={(d) => d && setDay(isoDate(d))} placeholder="Pick a day" clearable={false} />
      ) : null}

      {kind === 'group' ? (
      <PressableScale
        accessibilityLabel={`Paid by ${payerName?.is_you ? 'you' : payerName?.name ?? 'you'}, ${splitSummary}. ${splitOpen ? 'Hide' : 'Change'}`}
        onPress={() => {
          select();
          setSplitOpen(!splitOpen);
        }}
        style={styles.summary}>
        {payerName ? <Avatar name={payerName.name} size={30} /> : null}
        <Text style={styles.summaryText}>
          Paid by <Text style={styles.bold}>{payerName?.is_you ? 'you' : payerName?.name ?? 'you'}</Text> · {splitSummary}
        </Text>
        <SymbolView name={splitOpen ? 'chevron.up' : 'chevron.down'} size={13} tintColor={theme.muted} />
      </PressableScale>
      ) : null}

      {kind === 'group' && splitOpen ? (
        <View style={styles.splitBox}>
          <Text style={styles.label}>Paid by</Text>
          <ChipRow>
            {members.map((m) => (
              <Chip key={m.user_id} label={m.is_you ? 'You' : m.name} selected={payerId === m.user_id} onPress={() => setPayer(m.user_id)} />
            ))}
          </ChipRow>
          <Text style={styles.label}>Split</Text>
          <Segmented options={MODES} value={mode} onChange={setMode} />
          {members.map((m) => {
            const label = m.is_you ? 'You' : m.name;
            if (mode === 'equal') {
              const on = inEqual.includes(m.user_id);
              const each = on && Number.isFinite(total) && inEqual.length ? formatMoney(total / inEqual.length, currency) : '';
              return (
                <Pressable
                  key={m.user_id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${label} is in this split`}
                  onPress={() => toggleShare(m.user_id)}
                  style={styles.person}>
                  <Avatar name={m.name} size={30} />
                  <Text style={styles.personName}>{label}</Text>
                  <Text style={styles.each}>{each}</Text>
                  <SymbolView
                    name={on ? 'checkmark.circle.fill' : 'circle'}
                    size={22}
                    tintColor={on ? theme.moss : theme.faint}
                  />
                </Pressable>
              );
            }
            return (
              <View key={m.user_id} style={styles.person}>
                <Avatar name={m.name} size={30} />
                <Text style={styles.personName}>{label}</Text>
                <TextInput
                  value={values[m.user_id] ?? ''}
                  onChangeText={(text) => setValues((v) => ({ ...v, [m.user_id]: text }))}
                  keyboardType="decimal-pad"
                  placeholder={mode === 'percent' ? '0 %' : mode === 'exact' ? `${symbol}0.00` : '0'}
                  placeholderTextColor={theme.faint}
                  accessibilityLabel={`${MODES.find((x) => x.value === mode)?.label} for ${label}`}
                  style={styles.splitInput}
                />
              </View>
            );
          })}
          {mode !== 'equal' ? (
            <View style={[styles.remaining, { backgroundColor: remaining.ok ? theme.positiveSoft : theme.warningSoft }]}>
              <SymbolView
                name={remaining.ok ? 'checkmark.circle.fill' : 'exclamationmark.circle.fill'}
                size={16}
                tintColor={remaining.ok ? theme.positive : theme.warning}
              />
              <Text style={[styles.remainingText, { color: remaining.ok ? theme.positive : theme.warning }]} accessibilityLiveRegion="polite">
                {remaining.text}
              </Text>
            </View>
          ) : null}
          <Text style={styles.note}>Blank or 0 leaves someone out. Each currency is settled on its own.</Text>
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = createStyles(() => ({
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  currency: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: theme.surfaceMuted,
  },
  currencyText: { ...type.headline, color: theme.ink },
  amountInput: { flex: 1, ...type.display, color: theme.ink, paddingVertical: 4, fontVariant: ['tabular-nums'] },
  label: { ...type.footnote, fontWeight: '600', color: theme.muted },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 12,
    borderRadius: radius.row,
    backgroundColor: theme.mossSoft,
  },
  summaryText: { ...type.subhead, color: theme.ink, flex: 1 },
  bold: { fontWeight: '700' },
  splitBox: { gap: 10 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  personName: { ...type.subhead, fontWeight: '600', color: theme.ink, flex: 1 },
  each: { ...type.subhead, color: theme.muted, fontVariant: ['tabular-nums'] },
  splitInput: {
    minWidth: 110,
    minHeight: 40,
    textAlign: 'right',
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: radius.input,
    paddingHorizontal: 10,
    color: theme.ink,
    fontSize: 16,
    backgroundColor: theme.surface,
    fontVariant: ['tabular-nums'],
  },
  remaining: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.row },
  remainingText: { ...type.subhead, fontWeight: '700' },
  note: { ...type.footnote, color: theme.muted },
}));
