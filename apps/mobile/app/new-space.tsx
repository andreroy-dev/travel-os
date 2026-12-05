import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';

import { DateField, dateFromIso, isoDate } from '@/components/DateField';
import { TripSuggestions } from '@/components/TripSuggestions';
import { CurrencyPicker } from '@/components/Pickers';
import { Button, Card, ErrorNote, Field, Screen, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { pushNotAskedYet } from '@/lib/push';
import { inviteMessage } from '@/lib/invite';
import { useSession } from '@/lib/session';
import type { TravelSpace } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The next 12 months as "YYYY-MM" choices, for trips with no dates yet. */
function upcomingMonths() {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    return { value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}` };
  });
}

export default function NewSpaceScreen() {
  useScheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <EditSpace id={id} /> : <Wizard />;
}

function EditSpace({ id }: { id: string }) {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const editing = true;
  const [title, setTitle] = useState('');
  const [start, setStart] = useState<Date | null>(null);
  const [end, setEnd] = useState<Date | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [group, setGroup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token || !id) return;
    api<TravelSpace>(`/travel-spaces/${id}`, { token })
      .then((space) => {
        setTitle(space.title);
        setStart(dateFromIso(space.start_date));
        setEnd(dateFromIso(space.end_date));
        setMonth(space.approx_month ?? null);
        setGroup(Boolean(space.is_group));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load this space.'));
  }, [token, id]);

  async function save() {
    if (!token) return;
    if (!title.trim()) {
      setError('Give the trip a name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api(editing ? `/travel-spaces/${id}` : '/travel-spaces', {
        token,
        method: editing ? 'PATCH' : 'POST',
        body: {
          title: title.trim(),
          start_date: start ? isoDate(start) : null,
          end_date: end ? isoDate(end) : null,
          approx_month: start ? null : month,
          ...(editing ? {} : { is_group: group }),
        },
      });
      router.back();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the trip.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: editing ? 'Edit trip' : 'New trip' }} />
      {!editing ? <TripSuggestions token={token} withSync /> : null}
      <Field label="Trip name" value={title} onChangeText={setTitle} placeholder="Lisbon with Sam" />
      {!editing ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Who is coming?</Text>
          <View style={styles.pills}>
            {[
              { on: !group, label: 'Just me', set: false },
              { on: group, label: 'With others', set: true },
            ].map((o) => (
              <Pressable key={o.label} onPress={() => setGroup(o.set)} style={[styles.pill, o.on && styles.pillOn]}>
                <Text style={[styles.pillText, o.on && styles.pillTextOn]}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>
            {group ? 'Unlocks trip expenses, decisions and shared planning.' : 'You can invite people later and turn those on.'}
          </Text>
        </View>
      ) : null}
      <DateField label="Starts" value={start} onChange={setStart} placeholder="Not decided yet" />
      <DateField label="Ends" value={end} onChange={setEnd} placeholder="Not decided yet" minimumDate={start} />
      {!start ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Still planning? Pick a month</Text>
          <View style={styles.pills}>
            {upcomingMonths().map((item) => {
              const on = item.value === month;
              return (
                <Pressable key={item.value} onPress={() => setMonth(on ? null : item.value)} style={[styles.pill, on && styles.pillOn]}>
                  <Text style={[styles.pillText, on && styles.pillTextOn]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <ErrorNote message={error} />
      <Button label={editing ? 'Save changes' : 'Create trip'} onPress={save} busy={busy} />
    </Screen>
  );
}

type Preview = { status: string; nights: number | null; days: number | null; schengen: boolean; currency: string | null };
type StartMode = 'booked' | 'planning' | 'both';
type DateMode = 'fixed' | 'flexible' | 'open_ended';

const START_OPTIONS: { key: StartMode; title: string; body: string }[] = [
  { key: 'booked', title: 'I already booked things', body: 'Add confirmations by email, upload or forwarding. We show the gaps, like a flight with no stay.' },
  { key: 'planning', title: 'I am planning', body: 'Start with a destination. Compare stays, flights and activities, then decide with friends.' },
  { key: 'both', title: 'A bit of both', body: 'Add what exists, then plan the rest. Booked and planned stay separate.' },
];

const PLACES = [
  { name: 'Spain', code: 'ES' },
  { name: 'Portugal', code: 'PT' },
  { name: 'Japan', code: 'JP' },
  { name: 'Italy', code: 'IT' },
];

const STATUS_LABEL: Record<string, string> = { planning: 'Planning', upcoming: 'Upcoming', active: 'Active', completed: 'Completed' };

const shortDay = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;

function Wizard() {
  useScheme();
  const { token } = useSession();
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [mode, setMode] = useState<StartMode>('planning');
  const [place, setPlace] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [dateMode, setDateMode] = useState<DateMode>('fixed');
  const [start, setStart] = useState<Date | null>(null);
  const [end, setEnd] = useState<Date | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [picked, setCurrency] = useState('');
  const [pickCurrency, setPickCurrency] = useState(false);
  const [title, setTitle] = useState('');
  const [titleEdited, setTitleEdited] = useState(false);
  const [inviteName, setInviteName] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fixedStart = dateMode === 'fixed' ? start : null;
  const fixedEnd = dateMode === 'fixed' ? end : null;

  // The server decides what the trip would start as, whether Schengen applies and the local currency.
  useEffect(() => {
    if (!token) return;
    const query = new URLSearchParams();
    if (fixedStart) query.set('start_date', isoDate(fixedStart));
    if (fixedEnd) query.set('end_date', isoDate(fixedEnd));
    if (code) query.set('country_code', code);
    api<Preview>(`/travel-spaces/preview?${query.toString()}`, { token })
      .then((p) => {
        setPreview(p);
        setError(null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : null));
  }, [token, fixedStart, fixedEnd, code]);

  const currency = picked || preview?.currency || '';

  const suggested = useMemo(() => {
    if (!place.trim()) return '';
    if (fixedStart) return `${place.trim()} in ${MONTHS[fixedStart.getMonth()]}`;
    if (dateMode === 'flexible' && month) return `${place.trim()} in ${MONTHS[Number(month.slice(5)) - 1]}`;
    return place.trim();
  }, [place, fixedStart, dateMode, month]);
  const shownTitle = titleEdited ? title : suggested;

  function next() {
    setError(null);
    if (step === 2) {
      if (!place.trim()) return setError('Choose where you are going.');
      if (dateMode === 'fixed' && (!start || !end)) return setError('Pick both dates, or choose Flexible or Open-ended.');
      if (dateMode === 'flexible' && !month) return setError('Pick a month.');
    }
    setStep(step + 1);
  }

  async function create() {
    if (!token) return;
    if (!shownTitle.trim()) return setError('Give the trip a name.');
    setBusy(true);
    setError(null);
    try {
      const space = await api<TravelSpace>('/travel-spaces', {
        token,
        method: 'POST',
        body: {
          title: shownTitle.trim(),
          destination_name: place.trim(),
          country_code: code,
          start_date: fixedStart ? isoDate(fixedStart) : null,
          end_date: fixedEnd ? isoDate(fixedEnd) : null,
          approx_month: dateMode === 'flexible' ? month : null,
          currency: currency || null,
          start_mode: mode,
          is_group: inviteName !== null,
        },
      });
      if (inviteName !== null) {
        const invite = await api<{ token: string; invitee_name: string | null }>(`/travel-spaces/${space.id}/invites`, {
          token,
          method: 'POST',
          body: inviteName.trim() ? { invitee_name: inviteName.trim(), days: 7 } : { open: true, days: 7 },
        });
        router.back();
        await Share.share({ message: inviteMessage(invite.token, invite.invitee_name) });
        if (await pushNotAskedYet()) router.push('/notify-prime' as never);
        return;
      }
      router.back();
      if (await pushNotAskedYet()) router.push('/notify-prime' as never);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the trip.');
    } finally {
      setBusy(false);
    }
  }

  const bar = `${(step / 3) * 100}%` as `${number}%`;
  const days = preview?.days;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'New trip' }} />
      <View style={styles.progressRow}>
        {step > 1 ? (
          <Pressable onPress={() => setStep(step - 1)} accessibilityLabel="Back" style={styles.back}>
            <Text style={{ fontSize: 20, color: theme.ink }}>‹</Text>
          </Pressable>
        ) : null}
        <View style={styles.track}>
          <View style={[styles.fill, { width: bar }]} />
        </View>
        <Text style={styles.stepText}>Step {step} of 3</Text>
      </View>

      {step === 1 ? (
        <>
          <Text style={styles.h1}>Where are you starting?</Text>
          <Text style={styles.sub}>Pick the closest. You can add the rest later.</Text>
          {START_OPTIONS.map((o) => (
            <Pressable key={o.key} onPress={() => setMode(o.key)} style={[styles.option, mode === o.key && styles.optionOn]}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.optionTitle}>{o.title}</Text>
                <Text style={styles.sub}>{o.body}</Text>
              </View>
              <View style={[styles.radio, mode === o.key && styles.radioOn]}>{mode === o.key ? <Text style={styles.tick}>✓</Text> : null}</View>
            </Pressable>
          ))}
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Text style={styles.h1}>Where and when?</Text>
          <Text style={styles.sub}>Dates decide whether it starts Upcoming, Active or Completed.</Text>
          <Field label="Destination" value={place} onChangeText={(t) => { setPlace(t); setCode(PLACES.find((x) => x.name.toLowerCase() === t.trim().toLowerCase())?.code ?? null); }} placeholder="Spain" />
          <View style={styles.pills}>
            {PLACES.map((x) => (
              <Pressable key={x.code} onPress={() => { setPlace(x.name); setCode(x.code); }} style={[styles.pill, place === x.name && styles.pillOn]}>
                <Text style={[styles.pillText, place === x.name && styles.pillTextOn]}>{x.name}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.segment}>
            {([['fixed', 'Fixed dates'], ['flexible', 'Flexible'], ['open_ended', 'Open-ended']] as const).map(([k, label]) => (
              <Pressable key={k} onPress={() => setDateMode(k)} style={[styles.segItem, dateMode === k && styles.segOn]}>
                <Text style={[styles.pillText, dateMode === k && styles.pillTextOn]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {dateMode === 'fixed' ? (
            <>
              <DateField label="From" value={start} onChange={setStart} placeholder="Start date" />
              <DateField label="To" value={end} onChange={setEnd} placeholder="End date" minimumDate={start} />
            </>
          ) : null}
          {dateMode === 'flexible' ? (
            <View style={styles.pills}>
              {upcomingMonths().map((item) => {
                const on = item.value === month;
                return (
                  <Pressable key={item.value} onPress={() => setMonth(on ? null : item.value)} style={[styles.pill, on && styles.pillOn]}>
                    <Text style={[styles.pillText, on && styles.pillTextOn]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <Pressable onPress={() => setPickCurrency(true)}>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>Trip currency</Text>
                  <Text style={styles.sub}>Chosen once. Shared expenses are converted at entry.</Text>
                </View>
                <Text style={styles.optionTitle}>{currency || 'Choose'}</Text>
              </View>
            </Card>
          </Pressable>
          <CurrencyPicker value={currency} onChange={setCurrency} opened={pickCurrency} onClose={() => setPickCurrency(false)} />
          {preview ? <Text style={styles.statusPill}>Will start as {STATUS_LABEL[preview.status] ?? preview.status}</Text> : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Text style={styles.h1}>Name it and invite</Text>
          <Text style={styles.sub}>Add people now or later. They join as viewers.</Text>
          <Field label="Trip name" value={shownTitle} onChangeText={(t) => { setTitle(t); setTitleEdited(true); }} placeholder="Spain in March" />
          <Card>
            <Text style={styles.optionTitle}>{place}</Text>
            <Text style={styles.sub}>
              {preview ? `${STATUS_LABEL[preview.status] ?? preview.status}` : ''}
              {mode === 'booked' ? ' · add your bookings next' : mode === 'both' ? ' · booked and planned together' : ' · open the overview to plan'}
            </Text>
            <Text style={styles.optionTitle}>
              {fixedStart && fixedEnd ? `${shortDay(fixedStart)} to ${shortDay(fixedEnd)}` : dateMode === 'flexible' && month ? `Around ${upcomingMonths().find((m) => m.value === month)?.label ?? month}` : 'Dates open'}
            </Text>
            <Text style={styles.sub}>{days ? `${days} days · fixed` : dateMode === 'flexible' ? 'flexible' : dateMode === 'open_ended' ? 'open-ended' : ''}</Text>
            <Text style={styles.optionTitle}>Trip currency</Text>
            <Text style={styles.sub}>{currency || 'Not set'}</Text>
          </Card>
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={styles.optionTitle}>Invite travellers</Text>
              <Text style={styles.sub}>Optional</Text>
            </View>
            <Text style={styles.sub}>Each link is personal and single-use.</Text>
            {inviteName === null ? (
              <Button label="Create an invite link" tone="quiet" onPress={() => setInviteName('')} />
            ) : (
              <>
                <Field label="Who is it for?" value={inviteName} onChangeText={setInviteName} placeholder="Sam (leave empty for an open link)" />
                <Button label="No invite" tone="quiet" onPress={() => setInviteName(null)} />
              </>
            )}
          </Card>
          {preview?.schengen ? (
            <Card>
              <Text style={styles.sub}>{place} is in the Schengen area. We will show entry requirements from official sources, with a last-checked date.</Text>
            </Card>
          ) : null}
        </>
      ) : null}

      <ErrorNote message={error} />
      {step < 3 ? <Button label="Continue" onPress={next} /> : <Button label="Create Travel Space" onPress={create} busy={busy} />}
    </Screen>
  );
}

const styles = createStyles(() => ({
  label: { color: theme.muted, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  hint: { color: theme.muted, fontSize: 13 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    backgroundColor: theme.card,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pillOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  pillText: { color: theme.ink, fontWeight: '600' },
  pillTextOn: { color: theme.onAccent },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: theme.line, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: theme.coral },
  stepText: { color: theme.mossDeep, fontWeight: '700' },
  h1: { color: theme.ink, fontSize: 30, fontWeight: '800' },
  sub: { color: theme.muted, fontSize: 14 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: 20, borderWidth: 2, borderColor: 'transparent', padding: 16 },
  optionOn: { borderColor: theme.coral },
  optionTitle: { color: theme.ink, fontWeight: '800', fontSize: 16 },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: theme.coral, borderColor: theme.coral },
  tick: { color: theme.ink, fontWeight: '800' },
  segment: { flexDirection: 'row', backgroundColor: theme.line, borderRadius: 999, padding: 4 },
  segItem: { flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: 'center' },
  segOn: { backgroundColor: theme.moss },
  statusPill: { alignSelf: 'flex-start', backgroundColor: theme.mossSoft, color: theme.mossDeep, fontWeight: '700', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, overflow: 'hidden' },
}));
