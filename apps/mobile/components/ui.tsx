import { Image, type ImageSource } from 'expo-image';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useScrollToTop } from 'expo-router';
import Animated, {
  interpolate,
  useAnimatedKeyboard,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Appear, PressableScale, RiseNote, SkeletonList, useReducedMotion } from '@/components/motion';
import { elevation, radius, space, theme, tints, type, type Tint } from '@/components/tokens';

import { select, success, tap } from '@/lib/haptics';
import { createStyles, useScheme } from '@/components/theme';

export { elevation, radius, space, theme, tints, type, type Tint };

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
  compactTitle,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  safeTop?: boolean;
  /** Small centred title that fades in under the status bar once the large title has scrolled away. */
  compactTitle?: string;
}) {
  useScheme();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  // Tapping the active tab again scrolls this screen back to the top.
  const ref = useRef<Animated.ScrollView>(null);
  useScrollToTop(ref as any);
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [40, 90], [0, 1], 'clamp') }));
  const scroll = (
    <Animated.ScrollView
      ref={ref}
      onScroll={onScroll}
      scrollEventThrottle={16}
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
    </Animated.ScrollView>
  );
  if (!compactTitle) return scroll;
  return (
    <View style={{ flex: 1, backgroundColor: theme.paper }}>
      {scroll}
      <Animated.View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: insets.top + 44,
            paddingTop: insets.top,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.paper,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.line,
          },
          barStyle,
        ]}>
        <Text style={{ color: theme.ink, fontSize: 17, fontWeight: '800' }}>{compactTitle}</Text>
      </Animated.View>
    </View>
  );
}

function KeyboardSpacer() {
  useScheme();
  const keyboard = useAnimatedKeyboard();
  const spacer = useAnimatedStyle(() => ({ height: keyboard.height.value }));
  return <Animated.View style={spacer} />;
}

export function Title({ children }: { children: string }) {
  useScheme();
  return <Text style={styles.title}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  useScheme();
  return <Text style={styles.muted}>{children}</Text>;
}

export function Card({ children }: { children: ReactNode }) {
  useScheme();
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
  autoCapitalize = 'none',
  autoComplete,
  autoCorrect,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secure?: boolean;
  /** 'decimal-pad' for money, 'number-pad' for counts, 'email-address' for emails. */
  keyboardType?: 'default' | 'decimal-pad' | 'number-pad' | 'email-address' | 'phone-pad' | 'url';
  /** 'words' for people's names. */
  autoCapitalize?: 'none' | 'words' | 'sentences';
  /** Lets the phone offer the person's own details. */
  autoComplete?: 'given-name' | 'family-name' | 'email' | 'username-new';
  autoCorrect?: boolean;
}) {
  useScheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.faint}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        multiline={multiline}
        secureTextEntry={secure}
        keyboardType={keyboardType}
        returnKeyType="done"
        autoCorrect={secure ? false : autoCorrect}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, focused && styles.inputFocused, multiline && styles.multiline]}
      />
    </View>
  );
}

export type ButtonSize = 'lg' | 'md' | 'sm';
export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

/**
 * lg (52) is the one main action on a screen; md (44) for secondary actions; sm (36, with a 44pt
 * hit area) for actions inside rows and cards. `tone="quiet"` is the older name for `variant="secondary"`.
 */
export function Button({
  label,
  onPress,
  busy,
  busyLabel,
  disabled,
  tone,
  variant,
  size = 'lg',
  width,
  icon,
  iconSize,
  logo,
  accessibilityLabel,
  disabledReason,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  /** Shown under the button while it is disabled, so a grey button says why. */
  disabledReason?: string;
  /** Shown while busy, for example "Saving…". */
  busyLabel?: string;
  disabled?: boolean;
  tone?: 'primary' | 'quiet';
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Defaults to full width for lg and to fit-content for md and sm. */
  width?: 'full' | 'auto';
  icon?: SFSymbol;
  /** Overrides the icon's size, so a symbol can match a brand image beside it (Apple next to Google). */
  iconSize?: number;
  /** A brand image shown in place of the icon, for example the Vyago mark on sign-in buttons. */
  logo?: ImageSource;
  accessibilityLabel?: string;
}) {
  useScheme();
  const kind: ButtonVariant = variant ?? (tone === 'quiet' ? 'secondary' : 'primary');
  const fit = (width ?? (size === 'lg' ? 'full' : 'auto')) === 'auto';
  const look = buttonLooks()[kind];
  const height = { lg: 52, md: 44, sm: 36 }[size];
  const font = size === 'sm' ? 14 : size === 'md' ? 15 : 16;
  const off = busy || disabled;
  const reason = disabled && !busy ? disabledReason : undefined;
  const button = (
    <PressableScale
      onPress={() => {
        select();
        onPress();
      }}
      disabled={off}
      hitSlop={size === 'sm' ? 4 : undefined}
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.button,
        { minHeight: height, paddingHorizontal: size === 'sm' ? 14 : 18, backgroundColor: look.bg },
        look.border ? { borderWidth: kind === 'danger' ? 1.5 : 1, borderColor: look.border } : null,
        kind === 'primary' && size === 'lg' ? styles.buttonLift : null,
        fit && { alignSelf: 'flex-start' },
        off && styles.busy,
      ]}>
      <View style={styles.buttonRow}>
        {busy ? (
          <ActivityIndicator size="small" color={look.fg} />
        ) : logo ? (
          <Image source={logo} style={{ width: 22, height: 22 }} contentFit="contain" />
        ) : icon ? (
          <SymbolView name={icon} tintColor={look.fg} size={iconSize ?? (size === 'sm' ? 14 : 17)} />
        ) : null}
        <Text style={[styles.buttonLabel, { color: look.fg, fontSize: font }]}>
          {busy && busyLabel ? busyLabel : label}
        </Text>
      </View>
    </PressableScale>
  );
  if (!reason) return button;
  return (
    <View style={[{ gap: 6 }, fit && { alignSelf: 'flex-start' }]}>
      {button}
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18, textAlign: 'center' }}>{reason}</Text>
    </View>
  );
}

const buttonLooks = (): Record<ButtonVariant, { bg: string; fg: string; border?: string }> => ({
  primary: { bg: theme.moss, fg: theme.onAccent },
  secondary: { bg: theme.surface, fg: theme.ink, border: theme.line },
  quiet: { bg: 'transparent', fg: theme.moss },
  danger: { bg: theme.surface, fg: theme.danger, border: theme.danger },
});

/** A 44pt round icon-only button. The label is read by screen readers. */
export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  tone = 'ink',
  filled,
}: {
  icon: SFSymbol;
  onPress: () => void;
  accessibilityLabel: string;
  tone?: 'ink' | 'moss' | 'danger' | 'onAccent';
  filled?: boolean;
}) {
  useScheme();
  const color = { ink: theme.ink, moss: theme.moss, danger: theme.danger, onAccent: theme.onAccent }[tone];
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      style={[styles.iconButton, filled && { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line }]}>
      <SymbolView name={icon} tintColor={color} size={20} />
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
  holdToConfirm,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  compact?: boolean;
  accessibilityLabel?: string;
  /**
   * Press and hold (about 0.8 s) to run `onPress`, with a fill showing progress; a short tap only shows a hint.
   * Use it where the hold replaces a confirmation dialog. Screen readers get a normal activate action.
   */
  holdToConfirm?: boolean;
}) {
  useScheme();
  if (holdToConfirm) {
    return (
      <HoldButton
        label={label}
        onPress={onPress}
        busy={busy}
        compact={compact}
        accessibilityLabel={accessibilityLabel ?? label}
      />
    );
  }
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

const HOLD_MS = 800;

function HoldButton({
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
  accessibilityLabel: string;
}) {
  useScheme();
  const reduced = useReducedMotion();
  const fill = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hint, setHint] = useState(false);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  function cancel() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    fill.value = withTiming(0, { duration: 160 });
  }
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint="Double tap to confirm"
        accessibilityState={{ disabled: !!busy }}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => onPress()}
        disabled={busy}
        onPressIn={() => {
          setHint(false);
          select();
          fill.value = withTiming(1, { duration: reduced ? 0 : HOLD_MS });
          timer.current = setTimeout(() => {
            timer.current = null;
            success();
            onPress();
            fill.value = withTiming(0, { duration: 160 });
          }, HOLD_MS);
        }}
        onPressOut={() => {
          if (timer.current) {
            cancel();
            setHint(true);
          }
        }}
        style={[styles.dangerButton, compact && styles.compactButton, busy && styles.busy, { overflow: 'hidden' }]}>
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: theme.danger, opacity: 0.18 }, fillStyle]}
        />
        <View style={styles.buttonRow}>
          {busy ? <ActivityIndicator color={theme.danger} /> : null}
          <Text style={styles.dangerLabel}>{label}</Text>
        </View>
      </Pressable>
      {hint ? (
        <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18, textAlign: 'center' }}>Press and hold to confirm</Text>
      ) : null}
    </View>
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
  useScheme();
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
  useScheme();
  const palette = {
    moss: [theme.mossSoft, theme.moss],
    danger: [theme.coralSoft, theme.danger],
    clay: [theme.coralSoft, theme.clayDeep],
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
  useScheme();
  if (!message) return null;
  return <RiseNote message={message} />;
}

/**
 * A pill. Static when it has no `onPress`; a filter or choice chip (36pt, select haptic) when it does.
 */
export function Chip({
  label,
  onPress,
  selected,
  icon,
}: {
  label: string;
  onPress?: () => void;
  selected?: boolean;
  icon?: SFSymbol;
}) {
  useScheme();
  const text = label.replaceAll('_', ' ');
  if (!onPress) {
    return (
      <View style={styles.chip}>
        <Text style={styles.chipLabel}>{text}</Text>
      </View>
    );
  }
  return (
    <PressableScale
      onPress={() => {
        select();
        onPress();
      }}
      hitSlop={4}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!selected }}
      accessibilityLabel={text}
      style={[styles.chipButton, selected ? styles.chipOn : styles.chipOff]}>
      <View style={styles.buttonRow}>
        {icon ? <SymbolView name={icon} size={14} tintColor={selected ? theme.onAccent : theme.ink} /> : null}
        <Text style={[styles.chipButtonLabel, { color: selected ? theme.onAccent : theme.ink }]}>{text}</Text>
      </View>
    </PressableScale>
  );
}

/** A horizontal row of chips that scrolls when it overflows. */
export function ChipRow({ children }: { children: ReactNode }) {
  useScheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
      {children}
    </ScrollView>
  );
}

/** Two to four mutually exclusive views (plan 3.2). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  useScheme();
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <PressableScale
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={option.label}
            onPress={() => {
              if (on) return;
              select();
              onChange(option.value);
            }}
            style={[styles.segment, on ? styles.segmentOn : null]}>
            <Text style={[styles.segmentLabel, { color: on ? theme.ink : theme.muted }]}>{option.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

/** A row of small actions under a header (Add expense, Settle up, Export). */
export function ActionPills({
  actions,
}: {
  actions: { label: string; icon?: SFSymbol; onPress: () => void; primary?: boolean }[];
}) {
  useScheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {actions.map((action) => (
        <Button
          key={action.label}
          label={action.label}
          icon={action.icon}
          size="sm"
          variant={action.primary ? 'primary' : 'secondary'}
          onPress={action.onPress}
        />
      ))}
    </ScrollView>
  );
}

/** A bar pinned to the bottom edge for a form's one primary action. */
export function BottomBar({ children }: { children: ReactNode }) {
  useScheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      {children}
    </View>
  );
}

/** A floating round action button, bottom right. */
export function Fab({
  icon = 'plus',
  label,
  onPress,
  bottom,
}: {
  icon?: SFSymbol;
  label: string;
  onPress: () => void;
  bottom?: number;
}) {
  useScheme();
  const insets = useSafeAreaInsets();
  return (
    <PressableScale
      accessibilityLabel={label}
      onPress={() => {
        select();
        onPress();
      }}
      style={[styles.fab, elevation.floating, { bottom: bottom ?? insets.bottom + 20 }]}>
      <SymbolView name={icon} size={22} tintColor={theme.onAccent} weight="semibold" />
    </PressableScale>
  );
}

/** One list row: leading visual, title and subtitle, trailing value or chevron. */
export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  icon,
  tint = 'teal',
  onPress,
  chevron,
  destructive,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string | null;
  leading?: ReactNode;
  trailing?: ReactNode;
  icon?: SFSymbol;
  tint?: Tint;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  accessibilityLabel?: string;
}) {
  useScheme();
  const [bg, fg] = tints[tint];
  const body = (
    <View style={styles.listRow}>
      {leading ??
        (icon ? (
          <View style={[styles.rowIcon, { backgroundColor: destructive ? theme.negativeSoft : bg }]}>
            <SymbolView name={icon} size={16} tintColor={destructive ? theme.negative : fg} />
          </View>
        ) : null)}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.rowTitle, destructive ? { color: theme.negative } : null]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {typeof trailing === 'string' ? <Text style={styles.rowTrailing}>{trailing}</Text> : trailing}
      {chevron ?? !!onPress ? <SymbolView name="chevron.right" size={13} tintColor={theme.faint} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <PressableScale onPress={onPress} accessibilityLabel={accessibilityLabel ?? title}>
      {body}
    </PressableScale>
  );
}

/** A card holding grouped rows with hairlines between them (Settings style). */
export function RowGroup({ title, children }: { title?: string; children: ReactNode }) {
  useScheme();
  const items = (Array.isArray(children) ? children : [children]).flat().filter(Boolean);
  return (
    <View style={{ gap: 6 }}>
      {title ? <Text style={styles.groupTitle}>{title}</Text> : null}
      <View style={styles.rowGroup}>
        {items.map((child, i) => (
          <View key={i} style={i > 0 ? styles.hairline : null}>
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * Loading, empty and error in one place. The skeleton shows only after 300 ms so quick loads do not flash.
 */
export function ScreenState({
  loading,
  error,
  onRetry,
  empty,
  children,
  rows = 3,
}: {
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty?: { title: string; body: string; icon?: SFSymbol; action?: string; onAction?: () => void } | null;
  children?: ReactNode;
  rows?: number;
}) {
  useScheme();
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setLate(true), 300);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [loading]);
  if (loading) return late ? <SkeletonList count={rows} /> : null;
  if (error) {
    return (
      <Card>
        <Text style={styles.cardTitle}>That did not load</Text>
        <Muted>{error}</Muted>
        {onRetry ? <Button label="Try again" size="md" variant="secondary" icon="arrow.clockwise" onPress={onRetry} /> : null}
      </Card>
    );
  }
  if (empty) return <Empty {...empty} />;
  return <>{children}</>;
}

/** Formats money with the currency's own symbol and decimals. */
export function formatMoney(amount: number, currency: string, opts: { signed?: boolean } = {}) {
  let text: string;
  try {
    text = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(Math.abs(amount));
  } catch {
    text = `${currency} ${Math.abs(amount).toFixed(2)}`;
  }
  if (amount < 0) return `−${text}`;
  if (opts.signed && amount > 0) return `+${text}`;
  return text;
}

/** A money amount with tabular digits. `tone="auto"` colours owed and owing. */
export function Money({
  amount,
  currency,
  size = 'body',
  tone = 'ink',
  signed,
}: {
  amount: number;
  currency: string;
  size?: 'display' | 'title2' | 'headline' | 'body' | 'subhead';
  tone?: 'ink' | 'auto' | 'muted';
  signed?: boolean;
}) {
  useScheme();
  const color =
    tone === 'muted'
      ? theme.muted
      : tone === 'auto'
        ? amount > 0
          ? theme.positive
          : amount < 0
            ? theme.negative
            : theme.muted
        : theme.ink;
  const base = size === 'body' ? { fontSize: 17, fontWeight: '600' as const } : type[size];
  return (
    <Text style={[base, { color, fontVariant: ['tabular-nums'] }]}>{formatMoney(amount, currency, { signed })}</Text>
  );
}

const avatarTints: Tint[] = ['teal', 'coral', 'sky', 'plum', 'sun', 'rose', 'sage', 'stone'];

/** The same colour for the same name, everywhere. */
export function avatarTint(seed: string): Tint {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return avatarTints[hash % avatarTints.length];
}

export function initials(name: string) {
  const parts = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  useScheme();
  const [bg, fg] = tints[avatarTint(name)];
  return (
    <View
      accessibilityLabel={name}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: Math.max(12, size * 0.38) }}>{initials(name)}</Text>
    </View>
  );
}

export function AvatarStack({ names, size = 28, max = 4 }: { names: string[]; size?: number; max?: number }) {
  useScheme();
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return (
    <View style={{ flexDirection: 'row' }} accessibilityLabel={names.join(', ')}>
      {shown.map((name, i) => (
        <View key={`${name}-${i}`} style={{ marginLeft: i === 0 ? 0 : -size / 4, borderRadius: size, borderWidth: 2, borderColor: theme.card }}>
          <Avatar name={name} size={size} />
        </View>
      ))}
      {rest > 0 ? (
        <View style={{ marginLeft: -size / 4, width: size + 4, height: size + 4, borderRadius: size, backgroundColor: theme.surfaceMuted, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: theme.card }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.muted }}>+{rest}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** A tinted rounded square with a symbol (category, place type). */
export function IconTile({ icon, tint = 'teal', size = 36 }: { icon: SFSymbol; tint?: Tint; size?: number }) {
  useScheme();
  const [bg, fg] = tints[tint];
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <SymbolView name={icon} size={size * 0.47} tintColor={fg} />
    </View>
  );
}

/** An on/off switch with a springy thumb. Same contract as the stock Switch: `value` in, `onValueChange` out. */
export function BouncySwitch({
  value,
  onValueChange,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
}) {
  useScheme();
  const reduced = useReducedMotion();
  const progress = useSharedValue(value ? 1 : 0);
  const stretch = useSharedValue(0);
  useEffect(() => {
    if (reduced) {
      progress.value = withTiming(value ? 1 : 0, { duration: 120 });
      return;
    }
    progress.value = withSpring(value ? 1 : 0, { damping: 11, stiffness: 260, mass: 0.8 });
  }, [value, reduced, progress]);
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * 20 }, { scaleX: 1 + stretch.value * 0.18 }],
  }));
  const track = useAnimatedStyle(() => ({
    backgroundColor: progress.value > 0.5 ? theme.moss : theme.line,
  }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value }}
      hitSlop={6}
      onPressIn={() => {
        if (!reduced) stretch.value = withTiming(1, { duration: 90 });
      }}
      onPressOut={() => {
        stretch.value = withTiming(0, { duration: 140 });
      }}
      onPress={() => onValueChange(!value)}>
      <Animated.View style={[{ width: 51, height: 31, borderRadius: 16, padding: 2, justifyContent: 'center' }, track]}>
        <Animated.View
          style={[
            {
              width: 27,
              height: 27,
              borderRadius: 14,
              backgroundColor: '#FFFFFF',
              shadowColor: '#000',
              shadowOpacity: 0.2,
              shadowRadius: 2,
              shadowOffset: { width: 0, height: 1 },
              elevation: 2,
            },
            thumb,
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

/** A labelled on/off row. */
export function SwitchRow({
  title,
  subtitle,
  value,
  onChange,
  icon,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  icon?: SFSymbol;
}) {
  useScheme();
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      icon={icon}
      chevron={false}
      trailing={
        <BouncySwitch
          value={value}
          onValueChange={(next) => {
            select();
            onChange(next);
          }}
          accessibilityLabel={title}
        />
      }
    />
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
  useScheme();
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

const styles = createStyles(() => ({
  screen: {
    flex: 1,
    width: '100%',
    backgroundColor: theme.paper,
    ...(Platform.OS === 'web' ? { minHeight: '100vh' } : null),
  },
  content: { padding: 20, paddingBottom: 48, gap: 14 },
  title: { ...type.display, color: theme.ink },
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
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLift: {
    shadowColor: theme.mossDeep,
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  busy: { opacity: 0.75 },
  buttonRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  buttonLabel: { fontWeight: '700' },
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
  chipLabel: { color: theme.moss, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' },
  chipButton: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    justifyContent: 'center',
    borderWidth: 1,
  },
  chipOn: { backgroundColor: theme.moss, borderColor: theme.moss },
  chipOff: { backgroundColor: theme.surface, borderColor: theme.line },
  chipButtonLabel: { fontSize: 15, fontWeight: '600', textTransform: 'capitalize' },
  segmented: {
    flexDirection: 'row',
    backgroundColor: theme.surfaceMuted,
    borderRadius: radius.pill,
    padding: 3,
  },
  segment: { flex: 1, minHeight: 34, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: theme.surface, ...elevation.card },
  segmentLabel: { fontSize: 15, fontWeight: '600' },
  bottomBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: theme.paper,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.line,
    gap: 8,
  },
  fab: {
    position: 'absolute',
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.clay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8 },
  rowIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 16, fontWeight: '600', color: theme.ink },
  rowSubtitle: { fontSize: 13, color: theme.muted, lineHeight: 18 },
  rowTrailing: { fontSize: 15, fontWeight: '600', color: theme.ink, fontVariant: ['tabular-nums'] },
  groupTitle: { ...type.caption, color: theme.muted, textTransform: 'uppercase', letterSpacing: 0.6, paddingHorizontal: 4 },
  rowGroup: {
    backgroundColor: theme.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 14,
  },
  hairline: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line },
}));
