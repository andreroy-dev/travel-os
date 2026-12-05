import { useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/components/motion';
import { createStyles, useScheme } from '@/components/theme';
import { palettes } from '@/components/tokens';
import { ErrorNote, ListRow, RowGroup, Screen, radius, theme } from '@/components/ui';
import { api } from '@/lib/api';
import { applyAppearance, type AppearanceChoice } from '@/lib/appearance';
import { select } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import type { Preferences } from '@/lib/types';

const CHOICES: { value: AppearanceChoice; title: string; subtitle: string }[] = [
  { value: 'auto', title: 'System default', subtitle: 'Matches your phone. Changes at sunset if your phone does.' },
  { value: 'light', title: 'Light', subtitle: 'Always light' },
  { value: 'dark', title: 'Dark', subtitle: 'Always dark' },
];

/**
 * Appearance (dark mode wireframe L3). Android only: on iPhone the app follows the system setting and
 * this screen is not linked. The choice is saved with the account and applied at once.
 */
export default function AppearanceScreen() {
  useScheme();
  const { token } = useSession();
  const [choice, setChoice] = useState<AppearanceChoice>('auto');
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api<Preferences>('/preferences', { token })
        .then((prefs) => setChoice(prefs.appearance ?? 'auto'))
        .catch(() => undefined);
    }, [token]),
  );

  async function choose(next: AppearanceChoice) {
    if (next === choice) return;
    select();
    const previous = choice;
    setChoice(next);
    applyAppearance(next);
    setError(null);
    try {
      if (token) await api('/preferences', { method: 'PUT', token, body: { appearance: next } });
    } catch {
      setChoice(previous);
      applyAppearance(previous);
      setError('Could not save that.');
    }
  }

  return (
    <Screen>
      <Text style={styles.intro}>Choose how Travel OS looks on this phone.</Text>
      <ErrorNote message={error} />
      <View style={styles.previews}>
        {CHOICES.map((c) => (
          <Preview key={c.value} choice={c.value} selected={choice === c.value} onPress={() => void choose(c.value)} />
        ))}
      </View>
      <RowGroup>
        {CHOICES.map((c) => (
          <ListRow
            key={c.value}
            title={c.title}
            subtitle={c.subtitle}
            onPress={() => void choose(c.value)}
            chevron={false}
            accessibilityLabel={`${c.title}${choice === c.value ? ', selected' : ''}`}
            leading={<Radio on={choice === c.value} />}
          />
        ))}
      </RowGroup>
      <View style={styles.info}>
        <SymbolView name="info.circle.fill" size={18} tintColor={theme.moss} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.infoTitle}>Android only</Text>
          <Text style={styles.infoBody}>
            On iPhone this screen is not shown. The app follows Settings › Display and Brightness, as Apple recommends.
          </Text>
        </View>
      </View>
      <RowGroup title="Accessibility">
        <ListRow title="Increase contrast" subtitle="Follows your phone setting" trailing={<Pill />} chevron={false} />
        <ListRow title="Reduce motion" subtitle="Follows your phone setting" trailing={<Pill />} chevron={false} />
      </RowGroup>
    </Screen>
  );
}

function Radio({ on }: { on: boolean }) {
  useScheme();
  return <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>;
}

function Pill() {
  useScheme();
  return (
    <View style={styles.pill}>
      <Text style={styles.pillText}>System</Text>
    </View>
  );
}

/** A small drawing of the app in each scheme; System is split light and dark. */
function Preview({ choice, selected, onPress }: { choice: AppearanceChoice; selected: boolean; onPress: () => void }) {
  useScheme();
  const label = choice === 'auto' ? 'System' : choice === 'light' ? 'Light' : 'Dark';
  const halves = choice === 'auto' ? [palettes.light, palettes.dark] : [palettes[choice]];
  return (
    <PressableScale onPress={onPress} accessibilityLabel={`${label} preview${selected ? ', selected' : ''}`} style={{ flex: 1 }}>
      <View style={[styles.preview, selected && styles.previewOn]}>
        <View style={styles.previewArt}>
          {halves.map((p, i) => (
            <View key={i} style={{ flex: 1, backgroundColor: p.paper, padding: 6, gap: 4 }}>
              <View style={{ height: 6, width: '70%', borderRadius: 3, backgroundColor: p.ink, opacity: 0.8 }} />
              <View style={{ height: 22, borderRadius: 6, backgroundColor: p.card }} />
              <View style={{ height: 8, width: '50%', borderRadius: 4, backgroundColor: p.moss }} />
            </View>
          ))}
        </View>
        <Text style={[styles.previewLabel, selected && { color: theme.moss }]}>{label}</Text>
      </View>
    </PressableScale>
  );
}

const styles = createStyles(() => ({
  intro: { color: theme.muted, fontSize: 15 },
  previews: { flexDirection: 'row', gap: 10 },
  preview: { borderRadius: radius.row, borderWidth: 2, borderColor: theme.line, padding: 6, gap: 6, backgroundColor: theme.card },
  previewOn: { borderColor: theme.moss },
  previewArt: { height: 74, borderRadius: 8, overflow: 'hidden', flexDirection: 'row' },
  previewLabel: { textAlign: 'center', fontWeight: '700', color: theme.ink, fontSize: 13 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: theme.outline, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: theme.moss },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.moss },
  info: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: radius.row, backgroundColor: theme.mossSoft },
  infoTitle: { color: theme.moss, fontWeight: '700', fontSize: 15 },
  infoBody: { color: theme.ink, fontSize: 14, lineHeight: 19 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: theme.surfaceMuted },
  pillText: { color: theme.muted, fontSize: 12, fontWeight: '700' },
}));
