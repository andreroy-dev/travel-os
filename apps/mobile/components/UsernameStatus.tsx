import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Platform, Text, View } from 'react-native';

import { createStyles, useScheme } from '@/components/theme';
import { space, theme, type } from '@/components/tokens';
import type { UsernameState } from '@/lib/useUsernameCheck';

/** The line under the username field: the rules, then a green tick or the reason it cannot be used. */
export function UsernameStatus({ check }: { check: UsernameState }) {
  useScheme();
  const { state, username, reason } = check;
  if (state === 'idle') return <Text style={styles.text}>3 to 30 letters, numbers, dots and underscores.</Text>;
  const good = state === 'available';
  const tint = good ? theme.moss : state === 'refused' ? theme.danger : theme.muted;
  const text = good
    ? `@${username} is available`
    : state === 'refused'
      ? reason || 'That username can’t be used.'
      : state === 'checking'
        ? `Checking @${username}`
        : 'Could not check this one. It will be checked when you continue.';
  return (
    <View style={styles.row} accessibilityLiveRegion="polite">
      {state === 'checking' ? (
        <ActivityIndicator size="small" color={theme.muted} style={styles.icon} />
      ) : Platform.OS === 'web' ? (
        <Text style={[styles.icon, styles.webIcon, { color: tint }]}>{good ? '✓' : '!'}</Text>
      ) : (
        <SymbolView name={good ? 'checkmark.circle.fill' : 'exclamationmark.circle.fill'} size={18} tintColor={tint} style={styles.icon} />
      )}
      <Text style={[styles.text, styles.grow, { color: tint }, state !== 'checking' && styles.strong]}>{text}</Text>
    </View>
  );
}

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 20 },
  icon: { width: 18, height: 18 },
  webIcon: { fontSize: 15, lineHeight: 18, fontWeight: '800', textAlign: 'center' },
  text: { ...type.footnote, color: theme.muted },
  strong: { fontWeight: '600' },
  grow: { flex: 1 },
}));
