import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { FIXTURES } from '@/features/shareCards/fixtures';
import { DEFAULT_TOGGLES } from '@/features/shareCards/logic';
import { Scaled } from '@/features/shareCards/parts';
import { TRIP_TEMPLATES } from '@/features/shareCards/templates/registry';
import { themeFor, useCardFonts } from '@/features/shareCards/theme';
import type { Background, Format } from '@/features/shareCards/types';

const FORMATS: Format[] = ['9x16', '4x5', '1x1'];
const BGS: Background[] = [{ kind: 'solid', color: 'teal' }, { kind: 'solid', color: 'night' }, { kind: 'solid', color: 'paper' }, { kind: 'clear' }];

/** Dev only: every Trip template in every format, from sample trips. No sign-in needed. */
export default function ShareCardLab() {
  if (!__DEV__) return <Redirect href="/(tabs)" />;
  return <Lab />;
}

function Lab() {
  const ready = useCardFonts();
  const [fixture, setFixture] = useState(0);
  const [bg, setBg] = useState(0);
  const [slots, setSlots] = useState(false);
  if (!ready) return <Text>Loading fonts…</Text>;
  const data = FIXTURES[fixture];
  const background = BGS[bg];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#111716' }} contentContainerStyle={{ padding: 16, gap: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {FIXTURES.map((f, i) => (
          <Pressable key={f.tripId} onPress={() => setFixture(i)} style={{ padding: 8, borderRadius: 8, backgroundColor: i === fixture ? '#8FD0C0' : '#1A2120' }}>
            <Text style={{ color: i === fixture ? '#0E2B25' : '#E8EEEC' }}>{f.title}</Text>
          </Pressable>
        ))}
        {BGS.map((b, i) => (
          <Pressable key={i} onPress={() => setBg(i)} style={{ padding: 8, borderRadius: 8, backgroundColor: i === bg ? '#8FD0C0' : '#1A2120' }}>
            <Text style={{ color: i === bg ? '#0E2B25' : '#E8EEEC' }}>{b.kind === 'solid' ? b.color : b.kind}</Text>
          </Pressable>
        ))}
        <Text style={{ color: '#E8EEEC' }}>Slots</Text>
        <Switch value={slots} onValueChange={setSlots} />
      </View>
      {TRIP_TEMPLATES.map((t) => (
        <View key={t.id} style={{ gap: 8 }}>
          <Text style={{ color: '#E8EEEC', fontSize: 16, fontWeight: '700' }}>{`${t.name}${t.supports(data) ? '' : ` — ${t.unsupportedNote}`}`}</Text>
          <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start', backgroundColor: background.kind === 'clear' ? '#7a8a86' : 'transparent' }}>
            {FORMATS.map((f) => (
              <View key={f} testID={`card-${t.id}-${f}`}>
                <Scaled format={f} scale={0.2}>
                  {t.render({ data, format: f, background, theme: themeFor(background, false), toggles: DEFAULT_TOGGLES, showSlots: slots, zone: t.zone[f] })}
                </Scaled>
              </View>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
