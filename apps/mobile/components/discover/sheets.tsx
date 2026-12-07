import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { DateRangeField } from '@/components/DateRangeField';
import { PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Chip, Muted, Segmented, SwitchRow, theme } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import {
  MUST_HAVES,
  NO_FILTERS,
  STAY_TYPES,
  applyFilters,
  filterCount,
  kindOf,
  type Filters,
  type Listing,
  type SortKey,
  type TabKey,
  sortsFor,
} from '@/lib/discover';
import { select } from '@/lib/haptics';
import type { Slot, TravelSpace } from '@/lib/types';

/** Who is travelling and when. Dates left empty follow the trip. */
export type Party = {
  start: string | null;
  end: string | null;
  guests: number;
  rooms: number;
  tripType: 'return' | 'one_way';
  cabin: 'economy' | 'premium' | 'business' | 'first';
};

export const DEFAULT_PARTY: Party = { start: null, end: null, guests: 2, rooms: 1, tripType: 'return', cabin: 'economy' };

export const CABINS: { value: Party['cabin']; label: string }[] = [
  { value: 'economy', label: 'Economy' },
  { value: 'premium', label: 'Premium' },
  { value: 'business', label: 'Business' },
  { value: 'first', label: 'First' },
];

function toDate(value: string | null) {
  return value ? new Date(`${value}T00:00:00`) : null;
}

function toIso(date: Date | null) {
  if (!date) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function Stepper({ label, body, value, min, max, onChange }: { label: string; body?: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  useScheme();
  const step = (delta: number) => {
    const next = Math.max(min, Math.min(max, value + delta));
    if (next !== value) {
      select();
      onChange(next);
    }
  };
  return (
    <View style={styles.stepRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.stepLabel}>{label}</Text>
        {body ? <Text style={styles.stepBody}>{body}</Text> : null}
      </View>
      <PressableScale onPress={() => step(-1)} disabled={value <= min} style={[styles.stepButton, value <= min && { opacity: 0.4 }]} accessibilityLabel={`Fewer ${label.toLowerCase()}`}>
        <SymbolView name="minus" size={15} tintColor={theme.ink} />
      </PressableScale>
      <Text style={styles.stepValue} accessibilityLabel={`${value} ${label.toLowerCase()}`}>
        {value}
      </Text>
      <PressableScale onPress={() => step(1)} disabled={value >= max} style={[styles.stepButton, value >= max && { opacity: 0.4 }]} accessibilityLabel={`More ${label.toLowerCase()}`}>
        <SymbolView name="plus" size={15} tintColor={theme.ink} />
      </PressableScale>
    </View>
  );
}

/** Dates, guests and rooms (stays), or trip type, travellers and cabin (flights). */
export function PartySheet({
  visible,
  tab,
  party,
  tripDates,
  onClose,
  onApply,
}: {
  visible: boolean;
  tab: TabKey;
  party: Party;
  tripDates: { start: string | null; end: string | null } | null;
  onClose: () => void;
  onApply: (party: Party) => void;
}) {
  useScheme();
  const [draft, setDraft] = useState(party);
  // Each opening starts from what is applied (state adjusted during render, not in an effect).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setDraft(party);
  }
  const flight = tab === 'flight';
  const start = draft.start ?? tripDates?.start ?? null;
  const end = draft.end ?? tripDates?.end ?? null;
  return (
    <Sheet
      visible={visible}
      title={flight ? 'Trip and travellers' : 'Dates and guests'}
      onClose={onClose}
      footer={<Button label="Search" onPress={() => onApply(draft)} />}>
      {flight ? (
        <Segmented
          options={[
            { value: 'return', label: 'Return' },
            { value: 'one_way', label: 'One way' },
          ]}
          value={draft.tripType}
          onChange={(tripType) => setDraft({ ...draft, tripType })}
        />
      ) : null}
      <DateRangeField
        label={flight ? (draft.tripType === 'one_way' ? 'Departure' : 'Depart and return') : 'Check in and out'}
        start={toDate(start)}
        end={flight && draft.tripType === 'one_way' ? null : toDate(end)}
        minimumDate={new Date()}
        minNights={flight ? 0 : 1}
        placeholder="Pick dates"
        onChange={(s, e) => setDraft({ ...draft, start: toIso(s), end: toIso(e) })}
      />
      {tripDates?.start && (draft.start || draft.end) ? (
        <Button label="Use the trip's dates" variant="quiet" size="sm" onPress={() => setDraft({ ...draft, start: null, end: null })} />
      ) : null}
      <Stepper
        label={flight ? 'Travellers' : 'Guests'}
        body={flight ? 'Fares are shown per person' : 'Adults sharing the stay'}
        value={draft.guests}
        min={1}
        max={flight ? 9 : 20}
        onChange={(guests) => setDraft({ ...draft, guests, rooms: Math.min(draft.rooms, guests) })}
      />
      {tab === 'stay' ? (
        <Stepper label="Rooms" value={draft.rooms} min={1} max={Math.min(9, draft.guests)} onChange={(rooms) => setDraft({ ...draft, rooms })} />
      ) : null}
      {flight ? (
        <>
          <Text style={styles.group}>Cabin</Text>
          <View style={styles.wrap}>
            {CABINS.map((cabin) => (
              <Chip key={cabin.value} label={cabin.label} selected={draft.cabin === cabin.value} onPress={() => setDraft({ ...draft, cabin: cabin.value })} />
            ))}
          </View>
          {draft.cabin !== 'economy' ? (
            <Muted>Recent fares are economy only. For other cabins, Discover shows the providers to search instead.</Muted>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

/** B4: sort, as radio cards. Sorting runs on the phone and never calls a provider. */
export function SortSheet({ visible, tab, value, onClose, onPick }: { visible: boolean; tab: TabKey; value: SortKey; onClose: () => void; onPick: (key: SortKey) => void }) {
  useScheme();
  return (
    <Sheet visible={visible} title="Sort by" size="medium" onClose={onClose}>
      {sortsFor(tab).map((sort) => {
        const on = sort.key === value;
        return (
          <PressableScale
            key={sort.key}
            onPress={() => {
              select();
              onPick(sort.key);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={[styles.radioCard, on && styles.radioCardOn]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.radioTitle}>{sort.label}</Text>
              <Text style={styles.stepBody}>{sort.body}</Text>
            </View>
            <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
          </PressableScale>
        );
      })}
      <View style={styles.info}>
        <SymbolView name="info.circle" size={16} tintColor={theme.moss} />
        <Text style={styles.infoText}>Results are never ranked by commission. Providers that only link out have no price, so they sit below priced results.</Text>
      </View>
    </Sheet>
  );
}

const PRICE_STEPS: Record<string, number[]> = { stay: [50, 100, 150, 250, 400], activity: [25, 50, 100, 200], other: [20, 50, 100] };

/** B5: filters. Type and must-haves match the provider's name and description, since providers share no amenity list. */
export function FilterSheet({
  visible,
  tab,
  value,
  items,
  currency,
  onClose,
  onApply,
}: {
  visible: boolean;
  tab: TabKey;
  value: Filters;
  items: Listing[];
  currency: string;
  onClose: () => void;
  onApply: (filters: Filters) => void;
}) {
  useScheme();
  const [draft, setDraft] = useState(value);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setDraft(value);
  }
  const stay = tab === 'stay';
  const steps = PRICE_STEPS[stay ? 'stay' : tab === 'activity' ? 'activity' : 'other'];
  const count = applyFilters(items, draft).length;
  const toggle = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  const noun = stay ? 'stays' : 'results';
  return (
    <Sheet
      visible={visible}
      title="Filters"
      onClose={onClose}
      footer={
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Button label="Reset" variant="quiet" size="md" onPress={() => setDraft(NO_FILTERS)} />
          <View style={{ flex: 1 }}>
            <Button label={`Show ${count} ${noun}`} onPress={() => onApply(draft)} />
          </View>
        </View>
      }>
      {tab !== 'flight' ? (
        <>
          <Text style={styles.group}>{stay ? 'Price per night' : 'Price per person'}</Text>
          <View style={styles.wrap}>
            <Chip label="Any" selected={draft.priceMax == null} onPress={() => setDraft({ ...draft, priceMax: null })} />
            {steps.map((max) => (
              <Chip key={max} label={`Up to ${currency} ${max}`} selected={draft.priceMax === max} onPress={() => setDraft({ ...draft, priceMax: max })} />
            ))}
          </View>
        </>
      ) : null}
      <Text style={styles.group}>Guest rating</Text>
      <View style={styles.wrap}>
        <Chip label="Any" selected={draft.minRating == null} onPress={() => setDraft({ ...draft, minRating: null })} />
        {[3.5, 4, 4.5].map((min) => (
          <Chip key={min} icon="star.fill" label={`${min}+`} selected={draft.minRating === min} onPress={() => setDraft({ ...draft, minRating: min })} />
        ))}
      </View>
      {stay ? (
        <>
          <Text style={styles.group}>Type of stay</Text>
          <View style={styles.wrap}>
            {STAY_TYPES.map((type) => (
              <Chip key={type} label={type} selected={draft.types.includes(type)} onPress={() => setDraft({ ...draft, types: toggle(draft.types, type) })} />
            ))}
          </View>
          <Text style={styles.group}>Must have</Text>
          <View style={styles.wrap}>
            {MUST_HAVES.map((need) => (
              <Chip key={need} label={need} selected={draft.mustHaves.includes(need)} onPress={() => setDraft({ ...draft, mustHaves: toggle(draft.mustHaves, need) })} />
            ))}
          </View>
          <Muted>Type and must-haves are matched against each provider&apos;s name and description, so a few may be missed.</Muted>
          <SwitchRow title="Free cancellation" subtitle="Only stays the provider marks as refundable" value={draft.freeCancellation} onChange={(freeCancellation) => setDraft({ ...draft, freeCancellation })} />
        </>
      ) : null}
      {filterCount(draft) && count === 0 ? <Text style={styles.warn}>No results match all of these. Try removing one.</Text> : null}
    </Sheet>
  );
}

/** C1: suggest a result to a trip's decision so the group can vote. Nothing is booked. */
export function SuggestSheet({
  visible,
  listing,
  line,
  spaces,
  defaultSpaceId,
  token,
  onClose,
  onSend,
}: {
  visible: boolean;
  listing: Listing | null;
  line: string;
  spaces: TravelSpace[];
  defaultSpaceId: string | null;
  token: string | null;
  onClose: () => void;
  onSend: (choice: { space: TravelSpace; slotId: string | null; decisionTitle: string | null; note: string }) => Promise<void>;
}) {
  useScheme();
  // The trip picked in the sheet; until one is picked, the trip being browsed (or the next one).
  const [chosen, setChosen] = useState<string | null>(null);
  const spaceId = chosen ?? defaultSpaceId ?? spaces[0]?.id ?? null;
  const setSpaceId = setChosen;
  const [slotsFor, setSlotsFor] = useState<{ key: string; slots: Slot[] }>({ key: '', slots: [] });
  const [picked, setSlotId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kind = kindOf(listing?.kind ?? listing?.category);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setChosen(null);
      setNote('');
      setError(null);
    }
  }
  const slotsKey = `${spaceId}:${kind}`;
  const slots = slotsFor.key === slotsKey ? slotsFor.slots : [];
  // A slot from another trip never carries over; with none picked, the suggestion opens a new decision.
  const slotId = slots.some((slot) => slot.id === picked) ? picked : null;
  useEffect(() => {
    if (!visible || !spaceId || !token) return;
    let live = true;
    api<Slot[]>(`/travel-spaces/${spaceId}/slots`, { token })
      .then((all) => {
        if (!live) return;
        const open = all.filter((slot) => slot.status === 'open' && slot.kind === kind);
        setSlotsFor({ key: `${spaceId}:${kind}`, slots: open });
        setSlotId(open[0]?.id ?? null);
      })
      .catch(() => live && setSlotsFor({ key: `${spaceId}:${kind}`, slots: [] }));
    return () => {
      live = false;
    };
  }, [visible, spaceId, token, kind]);
  const space = spaces.find((s) => s.id === spaceId) ?? null;
  const newTitle = kind === 'stay' ? 'Where to stay' : kind === 'transport' ? 'How to get there' : 'What to do';
  async function send() {
    if (!space) return;
    setBusy(true);
    setError(null);
    try {
      await onSend({ space, slotId, decisionTitle: slotId ? null : newTitle, note: note.trim() });
    } catch (err) {
      setError(err instanceof ApiError ? (err.status === 403 ? 'You are a viewer on this trip, so you cannot suggest. Ask an organiser for contributor access.' : err.message) : 'Could not send that to the trip.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      visible={visible}
      title="Suggest to a trip"
      onClose={onClose}
      error={error}
      footer={<Button label="Suggest to the group" onPress={send} busy={busy} disabled={!space} />}>
      {listing ? (
        <View style={styles.summary}>
          {listing.images?.[0] ? (
            <Image source={{ uri: listing.images[0] }} style={styles.thumb} contentFit="cover" />
          ) : (
            <View style={[styles.thumb, { alignItems: 'center', justifyContent: 'center' }]}>
              <SymbolView name="photo" size={20} tintColor={theme.moss} />
            </View>
          )}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.radioTitle} numberOfLines={2}>
              {listing.name}
            </Text>
            {line ? <Text style={styles.stepBody}>{line}</Text> : null}
          </View>
        </View>
      ) : null}
      <Text style={styles.group}>Trip</Text>
      {spaces.length === 0 ? <Muted>Create a trip first.</Muted> : null}
      <View style={styles.wrap}>
        {spaces.map((s) => (
          <Chip key={s.id} label={s.title} selected={s.id === spaceId} onPress={() => setSpaceId(s.id)} />
        ))}
      </View>
      {space ? (
        <>
          <Text style={styles.group}>Decision</Text>
          {slots.map((slot) => (
            <DecisionCard
              key={slot.id}
              title={slot.title}
              body={[slot.day ? prettyDay(slot.day) : null, `${slot.options.length} option${slot.options.length === 1 ? '' : 's'} so far`].filter(Boolean).join(' · ')}
              on={slotId === slot.id}
              kind={kind}
              onPress={() => setSlotId(slot.id)}
            />
          ))}
          <DecisionCard title={slots.length ? `New decision: ${newTitle}` : newTitle} body="Starts a new decision with this as the first option" on={slotId === null} kind={kind} onPress={() => setSlotId(null)} />
        </>
      ) : null}
      <Text style={styles.group}>Add a note</Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Why this one? (optional)"
        placeholderTextColor={theme.placeholder}
        multiline
        style={styles.note}
      />
      <Muted>Contributors and above can suggest. Viewers cannot. Nothing is booked.</Muted>
    </Sheet>
  );
}

function DecisionCard({ title, body, on, kind, onPress }: { title: string; body: string; on: boolean; kind: string; onPress: () => void }) {
  useScheme();
  return (
    <PressableScale onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[styles.radioCard, on && styles.radioCardOn]}>
      <View style={styles.decisionIcon}>
        <SymbolView name={kind === 'stay' ? 'bed.double' : kind === 'transport' ? 'airplane' : 'ticket'} size={17} tintColor={theme.moss} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.radioTitle}>{title}</Text>
        <Text style={styles.stepBody}>{body}</Text>
      </View>
      {on ? <SymbolView name="checkmark.circle.fill" size={22} tintColor={theme.clayDeep} /> : <View style={styles.radio} />}
    </PressableScale>
  );
}

const styles = createStyles(() => ({
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  stepLabel: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  stepBody: { color: theme.muted, fontSize: 13 },
  stepButton: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 26, textAlign: 'center', color: theme.ink, fontSize: 18, fontWeight: '800' },
  group: { color: theme.ink, fontSize: 15, fontWeight: '800', marginTop: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  radioCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card },
  radioCardOn: { borderColor: theme.clay, borderWidth: 1.5, backgroundColor: theme.coralSoft },
  radioTitle: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: theme.outline, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: theme.clayDeep },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: theme.clayDeep },
  info: { flexDirection: 'row', gap: 8, backgroundColor: theme.mossSoft, borderRadius: 14, padding: 12 },
  infoText: { flex: 1, color: theme.ink, fontSize: 13, lineHeight: 18 },
  warn: { color: theme.danger, fontWeight: '700' },
  summary: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 10, borderRadius: 16, backgroundColor: theme.surfaceMuted },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: theme.mossSoft },
  decisionIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: theme.mossSoft, alignItems: 'center', justifyContent: 'center' },
  note: { minHeight: 72, borderRadius: 14, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card, padding: 12, color: theme.ink, fontSize: 15, textAlignVertical: 'top' },
}));
