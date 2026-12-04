import { SymbolView, type SFSymbol } from 'expo-symbols';
import { ReactNode, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Appear, PressableScale, ShakeNote } from '@/components/motion';
import { tap } from '@/lib/haptics';

export const theme = {
  paper: '#F5F5ED',
  card: '#ffffff',
  ink: '#1C342F',
  muted: '#566962',
  line: '#E3E3D6',
  clay: '#FF8A65',
  moss: '#176B61',
  mossDeep: '#0F5249',
  mossSoft: '#DFEAE3',
  danger: '#B8391A',
  coralSoft: '#FFF0EA',
  /** Wireframe K1 names for the same colours. */
  teal: '#176B61',
  coral: '#FF8A65',
  cream: '#F5F5ED',
  forest: '#243B36',
  sage: '#90B9A5',
};

export const serif = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'Georgia, "Iowan Old Style", Palatino, serif',
});

export function Screen({
  children,
  onRefresh,
  refreshing,
  safeTop = false,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  safeTop?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      // iOS scrolls the focused field above the keyboard; the spacer below lets Android scroll there too.
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="interactive"
      style={styles.screen}
      contentContainerStyle={[styles.content, safeTop && { paddingTop: insets.top + 16 }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={onRefresh}
            tintColor={theme.clay}
            colors={[theme.clay, theme.moss]}
            progressBackgroundColor={theme.card}
          />
        ) : undefined
      }>
      {children}
      {Platform.OS === 'android' ? <KeyboardSpacer /> : null}
    </ScrollView>
  );
}

function KeyboardSpacer() {
  const keyboard = useAnimatedKeyboard();
  const spacer = useAnimatedStyle(() => ({ height: keyboard.height.value }));
  return <Animated.View style={spacer} />;
}

export function Title({ children }: { children: string }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  secure,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secure?: boolean;
  /** 'decimal-pad' for money, 'number-pad' for counts, 'email-address' for emails. */
  keyboardType?: 'default' | 'decimal-pad' | 'number-pad' | 'email-address' | 'phone-pad' | 'url';
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#a3988b"
        autoCapitalize="none"
        multiline={multiline}
        secureTextEntry={secure}
        keyboardType={keyboardType}
        returnKeyType="done"
        autoCorrect={secure ? false : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, focused && styles.inputFocused, multiline && styles.multiline]}
      />
    </View>
  );
}

export function Button({
  label,
  onPress,
  busy,
  tone = 'primary',
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  tone?: 'primary' | 'quiet';
}) {
  return (
    <PressableScale
      onPress={() => {
        tap();
        onPress();
      }}
      disabled={busy}
      style={[styles.button, tone === 'quiet' && styles.quietButton, busy && styles.busy]}>
      <View style={styles.buttonRow}>
        {busy ? <ActivityIndicator color={tone === 'quiet' ? theme.ink : '#fffdf8'} /> : null}
        <Text style={[styles.buttonLabel, tone === 'quiet' && styles.quietLabel]}>{label}</Text>
      </View>
    </PressableScale>
  );
}

/** A destructive action (delete, remove, leave). Outlined in red so it reads as a button, not text. */
export function DangerButton({
  label,
  onPress,
  busy,
  compact,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  compact?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <PressableScale
      onPress={() => {
        tap();
        onPress();
      }}
      disabled={busy}
      accessibilityLabel={accessibilityLabel ?? label}
      style={[styles.dangerButton, compact && styles.compactButton, busy && styles.busy]}>
      <View style={styles.buttonRow}>
        {busy ? <ActivityIndicator color={theme.danger} /> : null}
        <Text style={styles.dangerLabel}>{label}</Text>
      </View>
    </PressableScale>
  );
}

/** A secondary action that sits inline (Undo, Refresh price). Text-styled, but a 44pt touch target. */
export function LinkButton({
  label,
  onPress,
  busy,
  tone = 'moss',
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  tone?: 'moss' | 'danger';
  accessibilityLabel?: string;
}) {
  return (
    <PressableScale
      onPress={() => {
        tap();
        onPress();
      }}
      disabled={busy}
      accessibilityLabel={accessibilityLabel ?? label}
      style={[styles.linkButton, busy && styles.busy]}>
      <View style={styles.buttonRow}>
        {busy ? <ActivityIndicator size="small" color={tone === 'danger' ? theme.danger : theme.moss} /> : null}
        <Text style={[styles.linkLabel, tone === 'danger' && { color: theme.danger }]}>{label}</Text>
      </View>
    </PressableScale>
  );
}

/** A small coloured label: Unavailable, Booked, a provider name. */
export function Badge({ label, tone = 'moss' }: { label: string; tone?: 'moss' | 'danger' | 'clay' | 'muted' }) {
  const palette = {
    moss: [theme.mossSoft, theme.moss],
    danger: [theme.coralSoft, theme.danger],
    clay: [theme.coralSoft, '#A5482B'],
    muted: [theme.paper, theme.muted],
  }[tone];
  return (
    <View style={[styles.chip, { backgroundColor: palette[0] }]}>
      <Text style={[styles.badgeLabel, { color: palette[1] }]}>{label}</Text>
    </View>
  );
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string | null {
  if (!iso) return null;
  const then = new Date(iso.endsWith('Z') || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`).getTime();
  if (Number.isNaN(then)) return null;
  const minutes = Math.max(0, Math.round((now - then) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return <ShakeNote message={message} />;
}

export function Chip({ label }: { label: string }) {
  return (
    <View style={styles.chip}>
      <Text style={styles.chipLabel}>{label.replaceAll('_', ' ')}</Text>
    </View>
  );
}

export function Empty({
  title,
  body,
  icon,
  action,
  onAction,
}: {
  title: string;
  body: string;
  icon?: SFSymbol;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <Appear>
      <Card>
        {icon ? (
          <View style={styles.emptyTile}>
            <SymbolView name={icon} tintColor={theme.moss} size={22} />
          </View>
        ) : null}
        <Text style={styles.cardTitle}>{title}</Text>
        <Muted>{body}</Muted>
        {action && onAction ? <Button label={action} onPress={onAction} /> : null}
      </Card>
    </Appear>
  );
}

export function labelize(value: string) {
  return value.replaceAll('_', ' ');
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: '100%',
    backgroundColor: theme.paper,
    ...(Platform.OS === 'web' ? { minHeight: '100vh' } : null),
  },
  content: { padding: 20, paddingBottom: 48, gap: 14 },
  title: { fontSize: 32, fontWeight: '800', color: theme.ink, lineHeight: 38, letterSpacing: -0.4 },
  muted: { color: theme.muted, fontSize: 15, lineHeight: 21 },
  card: {
    backgroundColor: theme.card,
    borderRadius: 22,
    padding: 16,
    gap: 6,
    borderWidth: 1,
    borderColor: theme.line,
    shadowColor: '#14211c',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  emptyTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.mossSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  cardTitle: { fontSize: 19, fontWeight: '700', color: theme.ink },
  field: { gap: 6 },
  label: {
    color: theme.muted,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  input: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: theme.ink,
    fontSize: 16,
  },
  inputFocused: { borderColor: theme.moss, borderWidth: 1.5 },
  multiline: { minHeight: 120, textAlignVertical: 'top' },
  button: {
    backgroundColor: theme.moss,
    borderRadius: 999,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    shadowColor: theme.mossDeep,
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  quietButton: { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.line, shadowOpacity: 0, elevation: 0 },
  busy: { opacity: 0.75 },
  buttonRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  buttonLabel: { color: '#fffdf8', fontSize: 16, fontWeight: '700' },
  quietLabel: { color: theme.ink },
  dangerButton: {
    backgroundColor: theme.card,
    borderWidth: 1.5,
    borderColor: theme.danger,
    borderRadius: 999,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  compactButton: { minHeight: 44, paddingHorizontal: 14, alignSelf: 'flex-start' },
  dangerLabel: { color: theme.danger, fontSize: 15, fontWeight: '700' },
  linkButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4, alignSelf: 'flex-start' },
  linkLabel: { color: theme.moss, fontSize: 15, fontWeight: '700' },
  badgeLabel: { fontSize: 12, fontWeight: '700' },
  chip: {
    alignSelf: 'flex-start',
    backgroundColor: theme.mossSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipLabel: { color: theme.moss, fontSize: 12, textTransform: 'capitalize' },
});
