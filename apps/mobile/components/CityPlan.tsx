import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { PickerField, SearchPicker, type PickItem } from '@/components/SearchPicker';
import { theme } from '@/components/ui';
import { createStyles, useScheme } from '@/components/theme';
import { citiesOf } from '@/lib/places';
import { countryName } from '@/lib/regions';

/** One planned city of a trip, in visiting order. `nights: null` takes an even share of the free nights. */
export type PlanStop = { name: string; country_code: string | null; nights: number | null; arrive_on?: string | null; leave_on?: string | null };

/** The nights each stop gets on screen: its own, or an even share of what the others leave. */
export function shownNights(stops: PlanStop[], total: number | null): (number | null)[] {
  if (total == null) return stops.map((s) => s.nights);
  const fixed = stops.reduce((sum, s) => sum + (s.nights ?? 0), 0);
  const open = stops.filter((s) => s.nights == null).length;
  const left = Math.max(0, total - fixed);
  let extra = open ? left % open : 0;
  return stops.map((s) => {
    if (s.nights != null) return s.nights;
    const share = Math.floor(left / open) + (extra > 0 ? 1 : 0);
    extra -= 1;
    return share;
  });
}

/** Short "Goa 3n · Mumbai 2n" line for a plan. */
export function planLine(stops: PlanStop[], total: number | null) {
  const nights = shownNights(stops, total);
  return stops.map((s, i) => (stops.length > 1 && nights[i] ? `${s.name} ${nights[i]}n` : s.name)).join(' · ');
}

/**
 * The cities of a trip, in order. `single` picks one city; otherwise each city has a nights stepper.
 * `countries` are the country codes the city list draws from (several shows "City · Country").
 */
export function CityPlan({
  stops,
  onChange,
  countries,
  totalNights,
  single = false,
  label = 'Cities',
}: {
  stops: PlanStop[];
  onChange: (stops: PlanStop[]) => void;
  countries: (string | null)[];
  totalNights: number | null;
  single?: boolean;
  label?: string;
}) {
  useScheme();
  const [picking, setPicking] = useState(false);
  const known = countries.filter((c): c is string => !!c);
  const several = known.length > 1;

  const items = useMemo((): PickItem[] => {
    const taken = new Set(stops.map((s) => `${s.country_code}|${s.name.toLowerCase()}`));
    return known.flatMap((code) =>
      citiesOf(code)
        .filter((c) => single || !taken.has(`${code}|${c.city.toLowerCase()}`))
        .map((c) => ({ key: `${code}|${c.city}`, label: several ? `${c.city} · ${countryName(code)}` : c.city })),
    );
  }, [known, several, stops, single]);

  function pick(item: PickItem) {
    setPicking(false);
    const typed = item.key.startsWith('typed:');
    const [code, city] = typed ? [known.length === 1 ? known[0] : null, item.label] : item.key.split('|');
    const stop: PlanStop = { name: city.trim(), country_code: code || null, nights: null };
    if (!stop.name) return;
    onChange(single ? [stop] : [...stops, stop]);
  }

  function set(index: number, patch: Partial<PlanStop>) {
    onChange(stops.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  function move(index: number) {
    if (index === 0) return;
    const next = [...stops];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    onChange(next);
  }

  const nights = shownNights(stops, totalNights);
  const planned = nights.reduce<number>((sum, n) => sum + (n ?? 0), 0);
  const over = totalNights != null && planned > totalNights;
  const pickerTitle = several ? 'Add a city' : known.length ? `A city in ${countryName(known[0])}` : 'Add a city';

  return (
    <View style={{ gap: 8 }}>
      {single ? (
        <PickerField label={label} value={stops[0]?.name ?? ''} placeholder="Choose a city" onPress={() => setPicking(true)} />
      ) : (
        <>
          <Text style={styles.label}>{label}</Text>
          {stops.map((s, i) => (
            <View key={`${s.country_code}|${s.name}|${i}`} style={styles.row}>
              <Pressable onPress={() => move(i)} disabled={i === 0} hitSlop={8} accessibilityLabel={`Move ${s.name} earlier`}>
                <Text style={[styles.order, i === 0 && { opacity: 0.6 }]}>{i === 0 ? '1' : `↑${i + 1}`}</Text>
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={styles.city} numberOfLines={1}>{s.name}</Text>
                {several && s.country_code ? <Text style={styles.sub}>{countryName(s.country_code)}</Text> : null}
              </View>
              <View style={styles.stepper}>
                <Pressable
                  onPress={() => set(i, { nights: Math.max(1, (nights[i] ?? 1) - 1) })}
                  hitSlop={8}
                  accessibilityLabel={`One night fewer in ${s.name}`}
                >
                  <Text style={styles.step}>−</Text>
                </Pressable>
                <Text style={[styles.nights, s.nights == null && styles.auto]}>
                  {nights[i] == null ? '? n' : `${nights[i]} n`}
                </Text>
                <Pressable
                  onPress={() => set(i, { nights: Math.min(365, (nights[i] ?? 0) + 1) })}
                  hitSlop={8}
                  accessibilityLabel={`One night more in ${s.name}`}
                >
                  <Text style={styles.step}>+</Text>
                </Pressable>
              </View>
              <Pressable onPress={() => onChange(stops.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel={`Remove ${s.name}`}>
                <Text style={styles.remove}>✕</Text>
              </Pressable>
            </View>
          ))}
          <Pressable onPress={() => setPicking(true)} style={styles.add}>
            <Text style={styles.addText}>+ Add a city</Text>
          </Pressable>
          {stops.length ? (
            <Text style={[styles.sub, over && styles.error]}>
              {totalNights != null
                ? over
                  ? `${planned} nights planned but the trip has ${totalNights}. Take some off.`
                  : `${planned} of ${totalNights} nights planned. Grey numbers are an even share; tap + or − to fix them.`
                : 'Set the nights in each city, or leave them for when the dates are known.'}
            </Text>
          ) : null}
        </>
      )}
      <SearchPicker visible={picking} title={pickerTitle} items={items} allowTyped onPick={pick} onClose={() => setPicking(false)} />
    </View>
  );
}

const styles = createStyles(() => ({
  label: { color: theme.muted, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 52,
  },
  order: { color: theme.moss, fontWeight: '700', minWidth: 24 },
  city: { color: theme.ink, fontSize: 16, fontWeight: '600' },
  sub: { color: theme.muted, fontSize: 13 },
  error: { color: theme.danger },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  step: { color: theme.moss, fontSize: 22, fontWeight: '700', paddingHorizontal: 6 },
  nights: { color: theme.ink, fontWeight: '700', minWidth: 34, textAlign: 'center' },
  auto: { color: theme.faint },
  remove: { color: theme.muted, fontSize: 15, paddingLeft: 4 },
  add: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: theme.line,
    borderRadius: 14,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: { color: theme.moss, fontWeight: '700' },
}));
