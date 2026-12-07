import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Card, ErrorNote, Muted, Screen, Title, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { select } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import type { Preferences } from '@/lib/types';
import { createStyles, useScheme } from '@/components/theme';

const OPTIONS = [
  { value: 'km', label: 'Kilometres' },
  { value: 'mi', label: 'Miles' },
] as const;

export default function UnitsScreen() {
  useScheme();
  const { token } = useSession();
  const [unit, setUnit] = useState<string>('km');
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<Preferences>('/preferences', { token }).then((p) => setUnit(p.distance_unit ?? 'km')).catch(() => setError('Could not load your units.'));
    }, [token]),
  );

  async function choose(next: string) {
    if (!token || next === unit) return;
    select();
    const before = unit;
    setUnit(next);
    try {
      await api('/preferences', { method: 'PUT', token, body: { distance_unit: next } });
      setError(null);
    } catch {
      setUnit(before);
      setError('Could not save that.');
    }
  }

  return (
    <Screen>
      <Title>Units</Title>
      <ErrorNote message={error} />
      <Card>
        <Text style={styles.label}>Distance</Text>
        {OPTIONS.map((o) => (
          <Pressable key={o.value} onPress={() => void choose(o.value)} style={styles.option} accessibilityRole="radio" accessibilityState={{ selected: unit === o.value }}>
            <View style={[styles.radio, unit === o.value && styles.radioOn]} />
            <Text style={styles.optionLabel}>{o.label}</Text>
          </Pressable>
        ))}
        <Muted>Used for distances between places and on the map.</Muted>
      </Card>
    </Screen>
  );
}

const styles = createStyles(() => ({
  label: { color: theme.ink, fontWeight: '800', fontSize: 17 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  optionLabel: { color: theme.ink, fontWeight: '700' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: theme.line },
  radioOn: { borderColor: theme.mossDeep, backgroundColor: theme.moss },
}));
