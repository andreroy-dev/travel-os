import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { FIXTURES } from '@/features/shareCards/fixtures';
import { DEFAULT_TOGGLES } from '@/features/shareCards/logic';
import { NEW_COUNTRY_FIXTURES } from '@/features/shareCards/countryFixtures';
import { MILESTONE_FIXTURES } from '@/features/shareCards/milestoneFixtures';
import { MAP_FIXTURES } from '@/features/shareCards/mapFixtures';
import { Scaled } from '@/features/shareCards/parts';
import { MAP_TEMPLATES, MILESTONE_TEMPLATES, NEW_COUNTRY_TEMPLATES, TRIP_TEMPLATES, WRAPPED_TEMPLATES } from '@/features/shareCards/templates/registry';
import type { WrappedCard } from '@/features/shareCards/templates/types';
import { WRAPPED_CARDS } from '@/features/shareCards/wrapped';
import { WRAPPED_FIXTURES } from '@/features/shareCards/wrappedFixtures';
import { themeFor, useCardFonts } from '@/features/shareCards/theme';
import type { Background, Format } from '@/features/shareCards/types';

const FORMATS: Format[] = ['9x16', '4x5', '1x1'];
const BGS: Background[] = [{ kind: 'solid', color: 'teal' }, { kind: 'solid', color: 'night' }, { kind: 'solid', color: 'paper' }, { kind: 'clear' }];

/** Dev only: every share-card template (trip, map, new country, milestone, Travel Wrapped) in every format, from samples. No sign-in needed. */
export default function ShareCardLab() {
  if (!__DEV__) return <Redirect href="/(tabs)" />;
  return <Lab />;
}

function Lab() {
  const ready = useCardFonts();
  const [fixture, setFixture] = useState(0);
  const [bg, setBg] = useState(0);
  const [slots, setSlots] = useState(false);
  const [object, setObject] = useState<'trip' | 'map' | 'newCountry' | 'milestone' | 'wrapped'>('trip');
  const [card, setCard] = useState<WrappedCard>(0);
  if (!ready) return <Text>Loading fonts…</Text>;
  const background = BGS[bg];
  const theme = themeFor(background, false);
  const names = object === 'trip' ? FIXTURES.map((f) => f.title) : object === 'map' ? MAP_FIXTURES.map((f) => f.title) : object === 'newCountry' ? NEW_COUNTRY_FIXTURES.map((f) => f.title) : object === 'wrapped' ? WRAPPED_FIXTURES.map((f) => f.title) : MILESTONE_FIXTURES.map((f) => f.title);
  const pick = Math.min(fixture, names.length - 1);
  // One row per template: name, whether it supports this sample, and a renderer per format.
  const rows =
    object === 'trip'
      ? TRIP_TEMPLATES.map((t) => {
          const data = FIXTURES[pick];
          return { id: t.id, name: t.name, note: t.supports(data) ? '' : ` — ${t.unsupportedNote}`, draw: (f: Format) => t.render({ data, format: f, background, theme, toggles: DEFAULT_TOGGLES, showSlots: slots, zone: t.zone[f] }) };
        })
      : object === 'map'
        ? MAP_TEMPLATES.map((t) => {
            const data = MAP_FIXTURES[pick];
            return { id: t.id, name: t.name, note: t.supports(data) ? '' : ` — ${t.unsupportedNote}`, draw: (f: Format) => t.render({ data, format: f, background, theme, toggles: DEFAULT_TOGGLES, showSlots: slots, zone: t.zone[f] }) };
          })
        : object === 'newCountry'
          ? NEW_COUNTRY_TEMPLATES.map((t) => {
              const data = NEW_COUNTRY_FIXTURES[pick].data;
              return { id: t.id, name: t.name, note: t.supports(data) ? '' : ` — ${t.unsupportedNote}`, draw: (f: Format) => t.render({ data, format: f, background, theme, toggles: DEFAULT_TOGGLES, showSlots: slots, zone: t.zone[f] }) };
            })
          : object === 'wrapped'
            ? WRAPPED_TEMPLATES.map((t) => {
                const data = WRAPPED_FIXTURES[pick].data;
                return { id: t.id, name: `${t.name} · card ${card + 1}`, note: t.supports(data) ? '' : ` — ${t.unsupportedNote}`, draw: (f: Format) => t.render({ data, card, format: f, background, theme, toggles: DEFAULT_TOGGLES, showSlots: slots, zone: t.zone[f] }) };
              })
            : MILESTONE_TEMPLATES.map((t) => {
                const data = MILESTONE_FIXTURES[pick].data;
                return { id: t.id, name: t.name, note: t.supports(data) ? '' : ` — ${t.unsupportedNote}`, draw: (f: Format) => t.render({ data, format: f, background, theme, toggles: DEFAULT_TOGGLES, showSlots: slots, zone: t.zone[f] }) };
              });
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#111716' }} contentContainerStyle={{ padding: 16, gap: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {(['trip', 'map', 'newCountry', 'milestone', 'wrapped'] as const).map((o) => (
          <Pressable key={o} testID={`lab-object-${o}`} onPress={() => setObject(o)} style={{ padding: 8, borderRadius: 8, backgroundColor: o === object ? '#F2C14E' : '#1A2120' }}>
            <Text style={{ color: o === object ? '#0E2B25' : '#E8EEEC' }}>{o}</Text>
          </Pressable>
        ))}
        {names.map((name, i) => (
          <Pressable key={name} onPress={() => setFixture(i)} style={{ padding: 8, borderRadius: 8, backgroundColor: i === pick ? '#8FD0C0' : '#1A2120' }}>
            <Text style={{ color: i === pick ? '#0E2B25' : '#E8EEEC' }}>{name}</Text>
          </Pressable>
        ))}
        {BGS.map((b, i) => (
          <Pressable key={i} onPress={() => setBg(i)} style={{ padding: 8, borderRadius: 8, backgroundColor: i === bg ? '#8FD0C0' : '#1A2120' }}>
            <Text style={{ color: i === bg ? '#0E2B25' : '#E8EEEC' }}>{b.kind === 'solid' ? b.color : b.kind}</Text>
          </Pressable>
        ))}
        {object === 'wrapped'
          ? WRAPPED_CARDS.map((c) => (
              <Pressable key={`card${c}`} testID={`lab-card-${c + 1}`} onPress={() => setCard(c)} style={{ padding: 8, borderRadius: 8, backgroundColor: c === card ? '#F2C14E' : '#1A2120' }}>
                <Text style={{ color: c === card ? '#0E2B25' : '#E8EEEC' }}>{`Card ${c + 1}`}</Text>
              </Pressable>
            ))
          : null}
        <Text style={{ color: '#E8EEEC' }}>Slots</Text>
        <Switch value={slots} onValueChange={setSlots} />
      </View>
      {rows.map((t) => (
        <View key={t.id} style={{ gap: 8 }}>
          <Text style={{ color: '#E8EEEC', fontSize: 16, fontWeight: '700' }}>{`${t.name}${t.note}`}</Text>
          <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start', backgroundColor: background.kind === 'clear' ? '#7a8a86' : 'transparent' }}>
            {FORMATS.map((f) => (
              <View key={f} testID={`card-${t.id}-${f}`}>
                <Scaled format={f} scale={0.2}>
                  {t.draw(f)}
                </Scaled>
              </View>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
