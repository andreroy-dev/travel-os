import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { DateRangeField } from '@/components/DateRangeField';
import { PressableScale } from '@/components/motion';
import { Sheet } from '@/components/Sheet';
import { createStyles, useScheme } from '@/components/theme';
import { Button, Chip, Muted, Segmented, SwitchRow, theme } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { prettyDay } from '@/lib/dates';
import {
  MUST_HAVES,
  NO_FILTERS,
  STAY_TYPES,
  applyFilters,
  filterCount,
  type Filters,
  type Listing,
  type SortKey,
  type TabKey,
  sortsFor,
} from '@/lib/discover';
import { select } from '@/lib/haptics';
import type { Slot, TravelSpace, TripCity } from '@/lib/types';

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

/** What a decision is for, by Discover tab: its kind, and the plural the decision names use. */
export const DECISION_KINDS = [
  { kind: 'stay', label: 'Stays', ask: 'Where to stay?' },
  { kind: 'transport', label: 'Flights', ask: 'How do we get there?' },
  { kind: 'activity', label: 'Activities', ask: 'What do we do?' },
  { kind: 'restaurant', label: 'Restaurants', ask: 'Where do we eat?' },
] as const;

/** The kind of decision a Discover tile belongs in (matches the server's mapping). */
export function decisionKindFor(tab: string): 'stay' | 'transport' | 'activity' | 'restaurant' {
  if (tab === 'stay') return 'stay';
  if (tab === 'flight' || tab === 'ground') return 'transport';
  if (tab === 'food' || tab === 'restaurant') return 'restaurant';
  return 'activity';
}

/**
 * "Suggest to a trip": pick the trip, then add this to a decision the group already has or start a new one.
 * Nothing is booked. The group votes on the decision; the owner confirms.
 */
export function SuggestSheet({
  visible,
  listing,
  line,
  kind,
  spaces,
  defaultSpaceId,
  locked = false,
  mode = 'decide',
  loadDecisions,
  loadCities,
  onClose,
  onSend,
}: {
  visible: boolean;
  listing: Listing | null;
  line: string;
  kind: 'stay' | 'transport' | 'activity' | 'restaurant';
  spaces: TravelSpace[];
  defaultSpaceId: string | null;
  /** True when Discover is searching one trip: no trip picker, the sheet just names it. */
  locked?: boolean;
  /** 'itinerary' puts the pick straight on the plan (no vote); 'decide' sends it to the group to decide. */
  mode?: 'decide' | 'itinerary';
  loadDecisions: (spaceId: string) => Promise<Slot[]>;
  loadCities: (spaceId: string) => Promise<TripCity[]>;
  onClose: () => void;
  onSend: (choice: { space: TravelSpace; slotId: string | null; newTitle: string | null; city: string | null; note: string; day: string | null }) => Promise<void>;
}) {
  useScheme();
  const [chosen, setChosen] = useState<string | null>(null);
  const spaceId = chosen ?? defaultSpaceId ?? spaces[0]?.id ?? null;
  const [decisions, setDecisions] = useState<Slot[] | null>(null);
  // 'new' for a new decision, else a slot id; null until the sheet picks the first open one.
  const [pick, setPick] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [cityNames, setCityNames] = useState<string[]>([]);
  const [city, setCity] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setChosen(null);
      setPick(null);
      setTitle('');
      setCity(null);
      setNote('');
      setDay(null);
      setError(null);
      setDecisions(null);
    }
  }
  const space = spaces.find((s) => s.id === spaceId) ?? null;
  const kindInfo = DECISION_KINDS.find((k) => k.kind === kind) ?? DECISION_KINDS[0];
  useEffect(() => {
    if (!visible || !spaceId) return;
    let live = true;
    setDecisions(null);
    setPick(null);
    loadDecisions(spaceId)
      .then((all) => live && setDecisions(all.filter((d) => d.kind === kind && d.status !== 'booked' && d.status !== 'declined')))
      .catch(() => live && setDecisions([]));
    return () => {
      live = false;
    };
  }, [visible, spaceId, kind, loadDecisions]);
  useEffect(() => {
    if (!visible || !spaceId) return;
    let live = true;
    loadCities(spaceId)
      .then((all) => live && setCityNames(Array.from(new Set(all.map((c) => c.name)))))
      .catch(() => live && setCityNames([]));
    return () => {
      live = false;
    };
  }, [visible, spaceId, loadCities]);
  const existing = decisions ?? [];
  const selected = pick ?? (existing[0]?.id ?? 'new');
  const itinerary = mode === 'itinerary';
  // One place (or none) needs no city; with two or more, a new decision says which one it is for.
  const cityNeeded = cityNames.length >= 2;
  const tripDays: string[] = [];
  if (space?.start_date) {
    const end = space.end_date ?? space.start_date;
    for (let d = new Date(`${space.start_date}T00:00:00Z`), i = 0; d.toISOString().slice(0, 10) <= end && i < 30; d.setUTCDate(d.getUTCDate() + 1), i++) tripDays.push(d.toISOString().slice(0, 10));
  }
  async function send() {
    if (!space) return;
    if (itinerary) {
      setBusy(true);
      setError(null);
      try {
        await onSend({ space, slotId: null, newTitle: null, city: null, note: '', day: day ?? tripDays[0] ?? null });
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not add that to the itinerary.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (selected === 'new' && !title.trim()) {
      setError('Give the new decision a title, like "Where to stay in Ubud?"');
      return;
    }
    const needsCity = selected === 'new' && kind !== 'transport' && cityNeeded;
    if (needsCity && !city) {
      setError(`Pick the city this ${kindInfo.label.toLowerCase().replace(/s$/, '')} is in.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSend({ space, slotId: selected === 'new' ? null : selected, newTitle: selected === 'new' ? title.trim() : null, city: needsCity ? city : null, note: note.trim(), day: null });
    } catch (err) {
      setError(err instanceof ApiError ? (err.status === 403 ? 'You are a viewer on this trip, so you cannot suggest. Ask an organiser for contributor access.' : err.message) : 'Could not send that to the trip.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      visible={visible}
      title={itinerary ? 'Add to the itinerary' : 'Make a decision'}
      onClose={onClose}
      error={error}
      footer={<Button label={itinerary ? 'Add to the itinerary' : 'Send to the group to decide'} onPress={send} busy={busy} disabled={!space} />}>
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
      {locked && space ? (
        <Text style={styles.radioTitle}>Trip: {space.title}</Text>
      ) : (
        <>
          <Text style={styles.group}>Travel Space</Text>
          {spaces.length === 0 ? <Muted>Create a trip first.</Muted> : null}
          <View style={styles.wrap}>
            {spaces.map((s) => (
              <Chip key={s.id} label={s.title} selected={s.id === spaceId} onPress={() => setChosen(s.id)} />
            ))}
          </View>
        </>
      )}
      {space && itinerary ? (
        <>
          <Text style={styles.group}>Which day</Text>
          <View style={styles.wrap}>
            {tripDays.map((d) => (
              <Chip key={d} label={prettyDay(d)} selected={(day ?? tripDays[0]) === d} onPress={() => setDay(d)} />
            ))}
          </View>
          <Muted>It goes on the plan as it is. Nobody has to vote; anyone can send it to a decision later.</Muted>
        </>
      ) : null}
      {space && !itinerary ? (
        <>
          <Text style={styles.group}>Add to a decision</Text>
          {decisions === null ? <Muted>Loading decisions…</Muted> : null}
          {existing.map((d) => (
            <RadioCard
              key={d.id}
              on={selected === d.id}
              title={d.title}
              body={[kindInfo.label, d.day ? prettyDay(d.day) : null, `${d.options.length} ${d.options.length === 1 ? 'option' : 'options'}`].filter(Boolean).join(' · ')}
              onPress={() => setPick(d.id)}
            />
          ))}
          <RadioCard on={selected === 'new'} title="Make a new decision" body={`A new ${kindInfo.label.toLowerCase()} decision for the group`} onPress={() => setPick('new')} />
          {selected === 'new' ? (
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={kindInfo.ask}
              placeholderTextColor={theme.placeholder}
              maxLength={160}
              style={styles.titleInput}
            />
          ) : null}
          {selected === 'new' && kind !== 'transport' && cityNeeded ? (
            <>
              <Text style={styles.group}>City</Text>
              <View style={styles.wrap}>
                {cityNames.map((n) => (
                  <Chip key={n} label={n} selected={city === n} onPress={() => setCity(n)} />
                ))}
              </View>
            </>
          ) : null}
        </>
      ) : null}
      {itinerary ? null : <Text style={styles.group}>Message to the group</Text>}
      {itinerary ? null : <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Why this one? e.g. “Sunset from here is the best”"
        placeholderTextColor={theme.placeholder}
        maxLength={500}
        multiline
        style={styles.note}
      />}
      {itinerary ? null : <Muted>Everyone on the trip is notified. The group votes and the owner confirms; nothing is booked.</Muted>}
    </Sheet>
  );
}

function RadioCard({ on, title, body, onPress }: { on: boolean; title: string; body: string; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} style={[styles.radioCard, on && styles.radioCardOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
      <View style={styles.decisionIcon}>
        <SymbolView name="checkmark.seal.fill" size={18} tintColor={theme.moss} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.radioTitle}>{title}</Text>
        <Text style={styles.stepBody}>{body}</Text>
      </View>
      <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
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
  titleInput: { borderRadius: 14, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card, padding: 12, color: theme.ink, fontSize: 15 },
  note: { minHeight: 72, borderRadius: 14, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.card, padding: 12, color: theme.ink, fontSize: 15, textAlignVertical: 'top' },
}));
