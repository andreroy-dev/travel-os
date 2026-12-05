import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ChoicePicker, CurrencyPicker } from '@/components/Pickers';
import { MoneyRow } from '@/components/MoneyRow';
import { DateField } from '@/components/DateField';
import { Sheet } from '@/components/Sheet';
import { Button, Chip, ChipRow, ErrorNote, Field, Muted, Screen, theme } from '@/components/ui';
import { livingCategories } from '@/lib/categories';
import { localDay } from '@/lib/dates';
import { ApiError, api } from '@/lib/api';
import { monthName, ratio } from '@/lib/display';
import { currentBooking } from '@/lib/currentBooking';
import { useSession } from '@/lib/session';
import type { Booking, TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

type MoneyData = {
  currency: string;
  expenses: string;
  recurring: string;
  combined: string;
  budget: string | null;
  remaining: string | null;
};

type Summary = { currencies: MoneyData[]; note: string };

type Named = { id: string; name?: string | null; title?: string | null; category?: string | null; amount?: string | null; currency?: string | null };

type VisaLog = {
  id: string;
  label: string;
  rule: string;
  count: { used_days: number; remaining_days: number; disclaimer: string };
};

type Permit = {
  label: string;
  valid_until: string;
  renewal_opens_on: string;
  issued_on: string | null;
  state: 'valid' | 'renewal_open' | 'expiring' | 'expired';
  days_left: number;
  progress: number | null;
};
type PermitResponse = { permit: Permit | null; schengen_applies: boolean; note: string };

function isoDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function fromIso(value: string | null) {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function longDate(value: string) {
  return fromIso(value)?.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) ?? value;
}
const PERMIT_BADGE: Record<Permit['state'], string> = {
  valid: 'Resident',
  renewal_open: 'Renewal open',
  expiring: 'Expiring soon',
  expired: 'Expired',
};

const sections = ['Money', 'Services', 'Area', 'Visa'] as const;

function today() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export default function LivingScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const router = useRouter();
  const [section, setSection] = useState<(typeof sections)[number]>('Money');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [expenses, setExpenses] = useState<Named[]>([]);
  const [services, setServices] = useState<Named[]>([]);
  const [areas, setAreas] = useState<Named[]>([]);
  const [events, setEvents] = useState<Named[]>([]);
  const [visas, setVisas] = useState<VisaLog[]>([]);
  const [space, setSpace] = useState<TravelSpace | null>(null);
  const [stay, setStay] = useState<Booking | null>(null);
  const [stayCount, setStayCount] = useState(0);
  const [recurring, setRecurring] = useState<Named[]>([]);
  const [permitInfo, setPermitInfo] = useState<PermitResponse | null>(null);
  const [validUntil, setValidUntil] = useState<Date | null>(null);
  const [renewalOpens, setRenewalOpens] = useState<Date | null>(null);
  const [issuedOn, setIssuedOn] = useState<Date | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [source, setSource] = useState('');
  const [allowed, setAllowed] = useState('90');
  const [category, setCategory] = useState('gym');
  const [costCategory, setCostCategory] = useState('groceries');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<'expense' | 'recurring' | 'budget' | 'service' | 'area' | 'event' | 'visa' | 'permit' | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    const now = new Date();
    const [nextSpace, nextSummary, nextExpenses, nextServices, nextAreas, nextEvents, nextVisas, nextBookings, nextRecurring, nextPermit] =
      await Promise.all([
        api<TravelSpace>(`/travel-spaces/${id}`, { token }),
        api<Summary>(`/living/summary?travel_space_id=${id}&year=${now.getFullYear()}&month=${now.getMonth() + 1}`, { token }),
        api<Named[]>(`/living/expenses?travel_space_id=${id}`, { token }),
        api<Named[]>(`/living/services?travel_space_id=${id}`, { token }),
        api<Named[]>(`/living/neighbourhoods?travel_space_id=${id}`, { token }),
        api<Named[]>(`/living/events?travel_space_id=${id}`, { token }),
        api<VisaLog[]>('/living/visa-logs', { token }),
        api<Booking[]>(`/bookings?travel_space_id=${id}`, { token }),
        api<Named[]>(`/living/recurring?travel_space_id=${id}`, { token }),
        api<PermitResponse>(`/living/permit?travel_space_id=${id}`, { token }),
      ]);
    setSpace(nextSpace);
    setSummary(nextSummary);
    setExpenses(nextExpenses);
    setServices(nextServices);
    setAreas(nextAreas);
    setEvents(nextEvents);
    setVisas(nextVisas);
    // The stay in progress today, else the next one: never just the first hotel booked.
    setStay(currentBooking(nextBookings, 'accommodation'));
    setStayCount(nextBookings.filter((b) => b.category === 'accommodation' && b.status !== 'cancelled').length);
    setRecurring(nextRecurring);
    setPermitInfo(nextPermit);
  }, [id, token]);

  useFocusEffect(
    useCallback(() => {
      load().catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load living costs.'));
    }, [load]),
  );

  async function remove(path: string) {
    if (!token) return;
    try {
      await api(path, { method: 'DELETE', token });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete that.');
    }
  }

  async function run(task: () => Promise<void>) {
    if (!token || !id) return;
    setBusy(true);
    setError(null);
    try {
      await task();
      setName('');
      setAmount('');
      setSource('');
      setSheet(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save that.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen onRefresh={load} refreshing={busy}>
      <Text style={styles.kicker}>{space?.kind === 'long_stay' ? 'Long stay' : 'This trip'}</Text>
      <Text style={styles.heading}>Living in {space?.destination_name || space?.title || 'this place'}</Text>
      {stay ? (
        <Pressable onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: stay.id } })} style={styles.card}>
          <Text style={styles.stayKicker}>
            {stayLabel(stay)}
            {stayCount > 1 ? ` · 1 of ${stayCount} stays` : ''}
          </Text>
          <Text style={styles.cardTitle}>{String(stay.details?.property_name || stay.location_label || stay.provider)}</Text>
          <Muted>
            {[stay.provider, stay.starts_at ? localDay(stay.starts_at, stay.timezone) : null, stay.ends_at ? `until ${localDay(stay.ends_at, stay.end_timezone ?? stay.timezone)}` : null, stay.price_amount ? `${stay.price_currency ?? ''} ${stay.price_amount}` : null]
              .filter(Boolean)
              .join(' · ')}
          </Muted>
          {stayCount > 1 ? (
            <Pressable onPress={() => router.push({ pathname: '/trip-bookings', params: { space: id, category: 'accommodation' } })}>
              <Text style={styles.stayLink}>See all {stayCount} stays ›</Text>
            </Pressable>
          ) : null}
        </Pressable>
      ) : null}
      {summary?.currencies.map((row) => (
        <View key={row.currency} style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.cardTitle}>{monthName()} · {row.currency}</Text>
            <Pressable onPress={() => router.push(`/expenses?space=${id}`)}>
              <Text style={styles.link}>Expenses</Text>
            </Pressable>
          </View>
          <Text style={styles.amount}>{row.currency} {row.combined}{row.budget ? ` of ${row.budget}` : ''}</Text>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${ratio(row.combined, row.budget) * 100}%` }]} />
          </View>
          <Muted>
            Expenses {row.expenses} · monthly costs {row.recurring}
            {row.remaining ? ` · ${row.remaining} left of the budget you set` : ''}
          </Muted>
        </View>
      ))}
      {services.length ? (
        <View style={styles.block}>
          <Text style={styles.cardTitle}>Your places</Text>
          <View style={styles.tabs}>
            {services.map((service) => (
              <Pressable key={service.id} onPress={() => setSection('Services')} style={styles.place}>
                <Text style={styles.tabText}>{service.category}</Text>
                <Text style={styles.cardTitle}>{service.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {recurring.length ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Recurring</Text>
          {recurring.map((row) => (
            <MoneyRow
              key={row.id}
              kind="monthly cost"
              title={row.name ?? 'Monthly cost'}
              amount={`${row.currency} ${row.amount}`}
              onDelete={() => remove(`/living/recurring/${row.id}`)}
            />
          ))}
        </View>
      ) : null}
      {permitInfo?.permit ? (
        <Pressable onPress={() => {
          setValidUntil(fromIso(permitInfo.permit!.valid_until));
          setRenewalOpens(fromIso(permitInfo.permit!.renewal_opens_on));
          setIssuedOn(fromIso(permitInfo.permit!.issued_on));
          setSheet('permit');
        }} style={styles.permit}>
          <View style={styles.permitHead}>
            <Text style={styles.cardTitle}>{permitInfo.permit.label}</Text>
            <Text style={[styles.badge, permitInfo.permit.state === 'expired' || permitInfo.permit.state === 'expiring' ? styles.badgeWarn : null]}>
              {PERMIT_BADGE[permitInfo.permit.state]}
            </Text>
          </View>
          <View style={styles.permitDates}>
            <View>
              <Muted>Valid until</Muted>
              <Text style={styles.permitDate}>{longDate(permitInfo.permit.valid_until)}</Text>
            </View>
            <View>
              <Muted>Renewal window opens</Muted>
              <Text style={styles.permitDate}>{longDate(permitInfo.permit.renewal_opens_on)}</Text>
            </View>
          </View>
          {permitInfo.permit.progress !== null ? (
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(permitInfo.permit.progress * 100)}%` }]} />
            </View>
          ) : null}
          <Muted>{permitInfo.note}</Muted>
        </Pressable>
      ) : (
        <Button
          label="Add your residence permit"
          tone="quiet"
          onPress={() => {
            setValidUntil(null);
            setRenewalOpens(null);
            setIssuedOn(null);
            setSheet('permit');
          }}
        />
      )}
      {permitInfo && !permitInfo.schengen_applies ? (
        <View style={styles.hidden}>
          <Text style={styles.cardTitle}>Schengen 90/180 tracker</Text>
          <Muted>Shown only for short, visa-free stays. Hidden while you live here.</Muted>
        </View>
      ) : null}
      {visas[0] && (permitInfo?.schengen_applies ?? true) ? (
        <View style={styles.visa}>
          <Text style={styles.cardTitle}>{visas[0].label}: {visas[0].count.remaining_days} days left in the log</Text>
          <Muted>{visas[0].count.disclaimer}</Muted>
        </View>
      ) : null}
      <View style={styles.tabs}>
        {sections.map((item) => (
          <Pressable key={item} onPress={() => setSection(item)} style={[styles.tab, section === item && styles.tabOn]}>
            <Text style={section === item ? styles.tabOnText : styles.tabText}>{item}</Text>
          </Pressable>
        ))}
      </View>
      <ErrorNote message={error} />
      {section === 'Money' ? (
        <View style={styles.block}>
          {expenses.length ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Expenses</Text>
              {expenses.map((row) => (
                <MoneyRow
                  key={row.id}
                  title={row.name ?? 'Expense'}
                  amount={`${row.currency} ${row.amount}`}
                  onDelete={() => remove(`/living/expenses/${row.id}`)}
                />
              ))}
            </View>
          ) : (
            <Muted>{summary?.note ?? 'No expenses logged for this trip yet.'}</Muted>
          )}
          <Button label="Add an expense" onPress={() => { setCostCategory('groceries'); setSheet('expense'); }} />
          <Button label="Add a monthly cost" tone="quiet" onPress={() => { setCostCategory('rent'); setSheet('recurring'); }} />
          <Button label="Set this month's budget" tone="quiet" onPress={() => setSheet('budget')} />
        </View>
      ) : null}
      {section === 'Services' ? (
        <View style={styles.block}>
          <Muted>A service is a place you already use. Travel OS does not look any up.</Muted>
          {services.map((row) => (
            <Text key={row.id} style={styles.cardTitle}>{row.name}</Text>
          ))}
          <Button label="Add a place" onPress={() => setSheet('service')} />
        </View>
      ) : null}
      {section === 'Area' ? (
        <View style={styles.block}>
          <Muted>Notes you write. A safety note is kept only with the source you name.</Muted>
          {areas.map((row) => (
            <Text key={row.id} style={styles.cardTitle}>{row.name}</Text>
          ))}
          {events.map((row) => (
            <Muted key={row.id}>{row.title}</Muted>
          ))}
          <Button label="Add a neighbourhood note" onPress={() => setSheet('area')} />
          <Button label="Add an event" tone="quiet" onPress={() => setSheet('event')} />
        </View>
      ) : null}
      {section === 'Visa' ? (
        <View style={styles.block}>
          {visas.map((log) => (
            <View key={log.id} style={styles.card}>
              <Text style={styles.cardTitle}>{log.label}</Text>
              <Muted>
                {log.count.used_days} days counted · {log.count.remaining_days} left in the rule you chose
              </Muted>
              <Muted>{log.count.disclaimer}</Muted>
            </View>
          ))}
          <Button label="Log stay days" onPress={() => setSheet('visa')} />
        </View>
      ) : null}
      <Sheet
        visible={sheet !== null}
        title={
          sheet === 'expense'
            ? 'Add an expense'
            : sheet === 'recurring'
              ? 'Monthly cost'
              : sheet === 'budget'
                ? "This month's budget"
                : sheet === 'service'
                  ? 'A place you use'
                  : sheet === 'area'
                    ? 'Neighbourhood note'
                    : sheet === 'event'
                      ? 'An event you found'
                      : sheet === 'permit'
                        ? 'Residence permit'
                        : 'Stay days'
        }
        onClose={() => setSheet(null)}>
        {sheet === 'expense' || sheet === 'recurring' || sheet === 'budget' ? (
          <>
            {sheet !== 'budget' ? <Field label="Name" value={name} onChangeText={setName} placeholder="Rent, groceries, a deposit" /> : null}
            {sheet !== 'budget' ? (
              <ChipRow>
                {livingCategories.map((c) => (
                  <Chip key={c.id} label={c.label} icon={c.icon} selected={costCategory === c.id} onPress={() => setCostCategory(c.id)} />
                ))}
              </ChipRow>
            ) : null}
            <Field label="Amount" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" />
            <CurrencyPicker value={currency} onChange={setCurrency} />
            <Button
              label="Save"
              busy={busy}
              onPress={() => {
                const now = new Date();
                if (sheet === 'expense') {
                  void run(() =>
                    api('/living/expenses', {
                      token,
                      body: { travel_space_id: id, name, amount, currency, category: costCategory, spent_on: today() },
                    }),
                  );
                } else if (sheet === 'recurring') {
                  void run(() =>
                    api('/living/recurring', {
                      token,
                      body: { travel_space_id: id, name, amount, currency, category: costCategory, starts_on: today() },
                    }),
                  );
                } else {
                  void run(() =>
                    api('/living/budget', {
                      method: 'PUT',
                      token,
                      body: { travel_space_id: id, year: now.getFullYear(), month: now.getMonth() + 1, amount, currency },
                    }),
                  );
                }
              }}
            />
          </>
        ) : null}
        {sheet === 'service' ? (
          <>
            <Field label="Name" value={name} onChangeText={setName} placeholder="The gym, a coworking desk" />
            <ChoicePicker
              label="Kind"
              value={category}
              options={['gym', 'coworking', 'grocery', 'cafe', 'other'].map((item) => ({ value: item, label: item }))}
              onChange={setCategory}
            />
            <Button
              label="Save place"
              busy={busy}
              onPress={() => void run(() => api('/living/services', { token, body: { travel_space_id: id, name, category } }))}
            />
          </>
        ) : null}
        {sheet === 'area' ? (
          <>
            <Field label="Neighbourhood" value={name} onChangeText={setName} />
            <Field label="Safety source" value={source} onChangeText={setSource} placeholder="Only if you add a safety note" />
            <Button
              label="Save note"
              busy={busy}
              onPress={() =>
                void run(() =>
                  api('/living/neighbourhoods', {
                    token,
                    body: { travel_space_id: id, name, safety_note: source || null, safety_source: source || null },
                  }),
                )
              }
            />
          </>
        ) : null}
        {sheet === 'event' ? (
          <>
            <Field label="Event" value={name} onChangeText={setName} />
            <Button
              label="Save event"
              busy={busy}
              onPress={() =>
                void run(() => api('/living/events', { token, body: { travel_space_id: id, title: name, starts_on: today() } }))
              }
            />
          </>
        ) : null}
        {sheet === 'permit' ? (
          <>
            <DateField label="Valid until" value={validUntil} onChange={setValidUntil} placeholder="Pick the expiry date" clearable={false} />
            <DateField label="Renewal window opens" value={renewalOpens} onChange={setRenewalOpens} placeholder="Defaults to 90 days before" />
            <DateField label="Issued on" value={issuedOn} onChange={setIssuedOn} placeholder="Optional" />
            <Button
              label="Save permit"
              busy={busy}
              onPress={() =>
                void run(async () => {
                  if (!validUntil) throw new ApiError(422, 'Pick the date the permit ends.');
                  await api('/living/permit', {
                    method: 'PUT',
                    token,
                    body: {
                      travel_space_id: id,
                      valid_until: isoDay(validUntil),
                      renewal_opens_on: renewalOpens ? isoDay(renewalOpens) : null,
                      issued_on: issuedOn ? isoDay(issuedOn) : null,
                    },
                  });
                })
              }
            />
            {permitInfo?.permit ? (
              <Button label="Remove permit" tone="quiet" onPress={() => void run(() => api(`/living/permit?travel_space_id=${id}`, { method: 'DELETE', token }))} />
            ) : null}
          </>
        ) : null}
        {sheet === 'visa' ? (
          <>
            <Field label="Log name" value={name} onChangeText={setName} placeholder="Schengen, or a visa you hold" />
            <Field label="Allowed days" value={allowed} onChangeText={setAllowed} placeholder="Only for a countdown" keyboardType="number-pad" />
            <Button
              label="Start a 90/180 log"
              busy={busy}
              onPress={() =>
                void run(async () => {
                  const log = await api<VisaLog>('/living/visa-logs', {
                    token,
                    body: { label: name || 'Schengen log', rule: 'schengen_90_180' },
                  });
                  await api(`/living/visa-logs/${log.id}/spans`, { token, body: { entered_on: today() } });
                })
              }
            />
            <Button
              label="Start a countdown"
              tone="quiet"
              onPress={() =>
                void run(async () => {
                  const log = await api<VisaLog>('/living/visa-logs', {
                    token,
                    body: { label: name || 'Stay countdown', rule: 'countdown', allowed_days: Number(allowed) },
                  });
                  await api(`/living/visa-logs/${log.id}/spans`, { token, body: { entered_on: today() } });
                })
              }
            />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

function stayLabel(stay: Booking) {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const start = stay.starts_at ? localDay(stay.starts_at, stay.timezone) : '';
  const end = stay.ends_at ? localDay(stay.ends_at, stay.end_timezone ?? stay.timezone) : start;
  if (start <= today && end > today) return 'Staying now';
  if (start > today) return 'Next stay';
  return 'Last stay';
}

const styles = createStyles(() => ({
  stayKicker: { color: theme.moss, fontWeight: '700', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  stayLink: { color: theme.moss, fontWeight: '700', marginTop: 4 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tab: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line },
  tabOn: { backgroundColor: theme.ink, borderColor: theme.ink },
  tabText: { color: theme.ink, fontWeight: '600' },
  tabOnText: { color: theme.onAccent, fontWeight: '600' },
  block: { gap: 10 },
  card: { backgroundColor: theme.card, borderRadius: 16, padding: 14, gap: 4, borderWidth: 1, borderColor: theme.line },
  cardTitle: { fontSize: 17, fontWeight: '700', color: theme.ink },
  kicker: { color: theme.muted, fontWeight: '600' },
  heading: { fontSize: 32, fontWeight: '700', color: theme.ink },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'center' },
  amount: { fontSize: 22, fontWeight: '700', color: theme.ink },
  link: { color: theme.moss, fontWeight: '700' },
  track: { height: 8, borderRadius: 99, backgroundColor: theme.line, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: theme.moss },
  place: { backgroundColor: theme.card, borderRadius: 16, padding: 12, gap: 4, borderWidth: 1, borderColor: theme.line, minWidth: 120 },
  visa: { backgroundColor: theme.mossSoft, borderRadius: 16, padding: 14, gap: 4 },
  permit: { backgroundColor: theme.mossSoft, borderColor: theme.mossDeep, borderWidth: 1.5, borderRadius: 20, padding: 16, gap: 10 },
  permitHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  permitDates: { flexDirection: 'row', justifyContent: 'space-between' },
  permitDate: { color: theme.ink, fontWeight: '800', fontSize: 17 },
  badge: { backgroundColor: theme.mossDeep, color: theme.onAccent, fontWeight: '700', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, overflow: 'hidden' },
  badgeWarn: { backgroundColor: theme.danger },
  hidden: { borderWidth: 1, borderStyle: 'dashed', borderColor: theme.line, borderRadius: 16, padding: 14, gap: 4 },
}));
