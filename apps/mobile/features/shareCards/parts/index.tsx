/** Shared building blocks for every card (spec 4.4, 6.1, 7). Cards are drawn at real pixel size. */
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { titleSize } from '../logic';
import { STICKER_SHADOW, type CardTheme } from '../theme';
import { useScrimAlpha } from '../useScrimAlpha';
import { colors, fonts, SAFE, SIZES } from '../tokens';
import type { Background, Format, SlotName } from '../types';

// ---------- slot ----------

export function Slot({ name, show, style, children }: { name: SlotName; show?: boolean; style?: ViewStyle; children: ReactNode }) {
  return (
    <View testID={`slot-${name}`} style={[style, show && s.slotLine]}>
      {children}
      {show ? (
        <View style={s.slotTag} pointerEvents="none">
          <Text style={s.slotTagText}>{name}</Text>
        </View>
      ) : null}
    </View>
  );
}

// ---------- logo ----------

const SPARK = 'M50 24C53 41 59 47 76 50 59 53 53 59 50 76 47 59 41 53 24 50 41 47 47 41 50 24Z';

/** Compass mark + "vyago" wordmark. The wordmark is set in Archivo here until the outlined brand path is supplied. */
export function Logo({ theme, h = 44, draft = false }: { theme: CardTheme; h?: number; draft?: boolean }) {
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Svg width={h} height={h} viewBox="0 0 100 100">
        <Circle cx={50} cy={50} r={34} stroke={theme.ring} strokeWidth={8} fill="none" strokeDasharray={draft ? '9 7' : undefined} />
        <Path d="M50 5v10 M50 85v10 M5 50h10 M85 50h10" stroke={theme.ring} strokeWidth={8} strokeLinecap="round" />
        <Path d={SPARK} fill={theme.spark} />
      </Svg>
      <Text
        style={[
          { marginLeft: 0.22 * h, fontFamily: fonts.title, fontSize: h * 0.86, lineHeight: h, color: theme.word, letterSpacing: -0.035 * h * 0.86, marginTop: 0.14 * h * 0.5 },
          shadow,
        ]}
      >
        vyago
      </Text>
      {draft ? (
        <View style={[s.draft, { borderColor: theme.label, marginLeft: 0.3 * h }]}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 22, letterSpacing: 2, color: theme.label }}>DRAFT</Text>
        </View>
      ) : null}
    </View>
  );
}

// ---------- text ----------

export function Kicker({ theme, children }: { theme: CardTheme; children: string }) {
  return <Text style={[{ fontFamily: fonts.bold, fontSize: 27, letterSpacing: 27 * 0.13, color: theme.label }, theme.shadow && STICKER_SHADOW]}>{children.toUpperCase()}</Text>;
}

export function Title({ theme, text, base, lines = 2, style }: { theme: CardTheme; text: string; base: number; lines?: number; style?: TextStyle }) {
  const size = titleSize(text, base);
  return (
    <Text
      numberOfLines={lines}
      ellipsizeMode="tail"
      style={[{ fontFamily: fonts.title, fontSize: size, lineHeight: size * 0.96, letterSpacing: -0.015 * size, color: theme.fg }, theme.shadow && STICKER_SHADOW, style]}
    >
      {text}
    </Text>
  );
}

export function Meta({ theme, children, style }: { theme: CardTheme; children: string; style?: TextStyle }) {
  if (!children) return null;
  return <Text style={[{ fontFamily: fonts.medium, fontSize: 34, color: theme.fg, marginTop: 22 }, theme.shadow && STICKER_SHADOW, style]}>{children}</Text>;
}

/** Number with its unit after it, and a caps label underneath. */
export function Stat({ theme, value, unit, label, size }: { theme: CardTheme; value: string; unit?: string; label: string; size: number }) {
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <Text style={[{ fontFamily: fonts.number, fontSize: size, lineHeight: size * 0.92, color: theme.fg, fontVariant: ['tabular-nums', 'lining-nums'] }, shadow]}>{value}</Text>
        {unit ? (
          <Text style={[{ fontFamily: fonts.bold, fontSize: size * 0.26, letterSpacing: size * 0.26 * 0.08, color: theme.fg, marginLeft: size * 0.06, marginBottom: size * 0.12 }, shadow]}>
            {unit.toUpperCase()}
          </Text>
        ) : null}
      </View>
      <Text style={[{ fontFamily: fonts.semibold, fontSize: 30, letterSpacing: 30 * 0.09, color: theme.label, marginTop: 10 }, shadow]}>{label.toUpperCase()}</Text>
    </View>
  );
}

// ---------- frame ----------

/** Ink scrim over a photo (spec 7): 42% at the top fading out by 16%, clear until 20% above the text zone, then `alpha`. */
export function Scrim({ alpha, zone }: { alpha: number; zone: number }) {
  const fadeStart = Math.max(0.17, zone - 0.2);
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.ink} stopOpacity={0.42} />
          <Stop offset="0.16" stopColor={colors.ink} stopOpacity={0} />
          <Stop offset={fadeStart} stopColor={colors.ink} stopOpacity={0} />
          <Stop offset={zone} stopColor={colors.ink} stopOpacity={alpha} />
          <Stop offset="1" stopColor={colors.ink} stopOpacity={alpha} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#scrim)" />
    </Svg>
  );
}

/**
 * Card at its real export size. Photo and scrim are the only absolutely placed layers;
 * everything else sits in the safe area and is laid out with flex.
 */
export function CardFrame({
  format, background, theme, scrim, zone, children,
}: { format: Format; background: Background; theme: CardTheme; scrim?: number; zone?: number; children: ReactNode }) {
  const { width, height } = SIZES[format];
  const safe = SAFE[format];
  const textZone = zone ?? 0.4;
  // Measured per photo (spec 7); 0.68 until ready or when this build can't measure. An explicit `scrim` wins.
  const adaptive = useScrimAlpha(background.kind === 'photo' ? background.uri : null, { format, zone: textZone });
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: theme.fill ?? 'transparent' }} collapsable={false}>
      {background.kind === 'photo' ? (
        <>
          <Image source={{ uri: background.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          <Scrim alpha={scrim ?? adaptive} zone={textZone} />
        </>
      ) : null}
      <View style={{ position: 'absolute', left: safe.side, right: safe.side, top: safe.top, bottom: safe.bottom }}>{children}</View>
    </View>
  );
}

// ---------- pill and rarity (New Country, spec 6.4) ----------

/** Saffron pill with ink caps, e.g. "NEW COUNTRY". On teal the lighter saffron is used (spec 4.1). */
export function Pill({ theme, children }: { theme: CardTheme; children: string }) {
  const bg = theme.accent === colors.terracotta ? colors.saffron : theme.accent;
  return (
    <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 26, paddingVertical: 12 }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 28, letterSpacing: 28 * 0.13, color: colors.ink }}>{children.toUpperCase()}</Text>
    </View>
  );
}

/** "Only 11% of Vyago travellers have been here", with an optional 132×12 bar filled to the percentage. */
export function RarityLine({ theme, pct, copy, bar = false, style }: { theme: CardTheme; pct: number; copy: string; bar?: boolean; style?: ViewStyle }) {
  const fill = Math.max(0, Math.min(100, pct)) / 100;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', columnGap: 24 }, style]}>
      {bar ? (
        <View style={{ width: 132, height: 12, borderRadius: 6, backgroundColor: theme.land, overflow: 'hidden' }}>
          <View style={{ width: Math.max(12, 132 * fill), height: 12, borderRadius: 6, backgroundColor: theme.accent }} />
        </View>
      ) : null}
      <Text style={[{ fontFamily: fonts.medium, fontSize: 34, color: theme.label, flexShrink: 1 }, theme.shadow && STICKER_SHADOW]}>{copy}</Text>
    </View>
  );
}

/** Shows a real-size card scaled down. Same tree as the export, never a separate preview layout. */
export function Scaled({ format, scale, children }: { format: Format; scale: number; children: ReactNode }) {
  const { width, height } = SIZES[format];
  return (
    <View style={{ width: width * scale, height: height * scale, overflow: 'hidden' }}>
      <View style={{ width, height, transform: [{ translateX: (-width * (1 - scale)) / 2 }, { translateY: (-height * (1 - scale)) / 2 }, { scale }] }}>
        {children}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  slotLine: { borderWidth: 5, borderStyle: 'dashed', borderColor: colors.saffron, margin: -9, padding: 4 },
  slotTag: { position: 'absolute', top: -2, left: -2, backgroundColor: colors.saffron, paddingHorizontal: 10, paddingVertical: 2 },
  slotTagText: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink },
  draft: { borderWidth: 2, borderStyle: 'dashed', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 4 },
});
