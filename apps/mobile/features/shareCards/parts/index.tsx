/** Shared building blocks for every card (spec 4.4, 6.1, 7). Cards are drawn at real pixel size. */
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, type TextStyle, type ViewStyle } from 'react-native';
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

/** "vyago" in Plus Jakarta Sans 800, −0.035em, outlined to a path (design reference/vyago-wordmark.svg). */
const WORDMARK = {
  viewBox: '11 -558 2862 778',
  aspect: 2862 / 778,
  d: 'M226 0 11 -546H173L322 -133H260L409 -546H571L356 0Z M687.0 220Q663.0 220 640.5 216.0Q618.0 212 601.0 203V80Q615.0 84 634.0 87.0Q653.0 90 669.0 90Q713.0 90 732.0 69.5Q751.0 49 763.0 23L800.0 -62L798.0 63L558.0 -546H719.0L878.0 -113H818.0L977.0 -546H1138.0L904.0 51Q882.0 107 850.0 145.0Q818.0 183 777.5 201.5Q737.0 220 687.0 220Z M1318.0 12Q1259.0 12 1216.0 -7.0Q1173.0 -26 1150.0 -61.5Q1127.0 -97 1127.0 -146Q1127.0 -192 1148.0 -227.5Q1169.0 -263 1212.5 -287.0Q1256.0 -311 1321.0 -321L1488.0 -348V-238L1348.0 -213Q1316.0 -207 1299.0 -192.5Q1282.0 -178 1282.0 -151Q1282.0 -126 1301.0 -112.0Q1320.0 -98 1348.0 -98Q1385.0 -98 1413.0 -114.0Q1441.0 -130 1456.5 -157.5Q1472.0 -185 1472.0 -218V-360Q1472.0 -391 1447.5 -412.0Q1423.0 -433 1381.0 -433Q1341.0 -433 1310.5 -411.0Q1280.0 -389 1266.0 -353L1146.0 -410Q1162.0 -456 1197.0 -489.0Q1232.0 -522 1281.0 -540.0Q1330.0 -558 1388.0 -558Q1457.0 -558 1510.0 -533.0Q1563.0 -508 1592.5 -463.5Q1622.0 -419 1622.0 -360V0H1482.0V-88L1516.0 -94Q1492.0 -58 1463.0 -34.5Q1434.0 -11 1398.0 0.5Q1362.0 12 1318.0 12Z M1965.0 220Q1902.0 220 1848.0 199.0Q1794.0 178 1755.5 140.5Q1717.0 103 1700.0 52L1839.0 3Q1850.0 41 1884.0 63.0Q1918.0 85 1965.0 85Q2002.0 85 2029.0 71.5Q2056.0 58 2070.5 32.0Q2085.0 6 2085.0 -29V-154L2114.0 -118Q2086.0 -72 2042.0 -49.5Q1998.0 -27 1939.0 -27Q1863.0 -27 1803.0 -61.5Q1743.0 -96 1709.0 -156.5Q1675.0 -217 1675.0 -294Q1675.0 -371 1709.0 -430.5Q1743.0 -490 1802.0 -524.0Q1861.0 -558 1936.0 -558Q1995.0 -558 2039.0 -534.5Q2083.0 -511 2114.0 -463L2095.0 -427V-546H2235.0V-29Q2235.0 43 2200.0 99.5Q2165.0 156 2104.5 188.0Q2044.0 220 1965.0 220ZM1960.0 -163Q1998.0 -163 2026.0 -179.0Q2054.0 -195 2069.5 -224.0Q2085.0 -253 2085.0 -292Q2085.0 -331 2069.0 -360.5Q2053.0 -390 2025.0 -406.5Q1997.0 -423 1960.0 -423Q1922.0 -423 1892.5 -406.5Q1863.0 -390 1846.5 -360.5Q1830.0 -331 1830.0 -292Q1830.0 -254 1846.5 -225.0Q1863.0 -196 1892.5 -179.5Q1922.0 -163 1960.0 -163Z M2581.0 12Q2500.0 12 2433.5 -25.0Q2367.0 -62 2327.5 -126.5Q2288.0 -191 2288.0 -273Q2288.0 -356 2327.5 -420.0Q2367.0 -484 2433.5 -521.0Q2500.0 -558 2581.0 -558Q2662.0 -558 2728.0 -521.0Q2794.0 -484 2833.5 -420.0Q2873.0 -356 2873.0 -273Q2873.0 -191 2833.5 -126.5Q2794.0 -62 2728.0 -25.0Q2662.0 12 2581.0 12ZM2581.0 -123Q2622.0 -123 2652.5 -142.0Q2683.0 -161 2700.5 -195.0Q2718.0 -229 2718.0 -273Q2718.0 -317 2700.5 -350.5Q2683.0 -384 2652.5 -403.5Q2622.0 -423 2581.0 -423Q2540.0 -423 2509.0 -403.5Q2478.0 -384 2460.5 -350.5Q2443.0 -317 2443.0 -273Q2443.0 -229 2460.5 -195.0Q2478.0 -161 2509.0 -142.0Q2540.0 -123 2581.0 -123Z',
};

/**
 * Sticker (clear) logos get the design's drop shadow (cards.css .bg-clear svg: 0 2px 10px rgba(0,0,0,.35)), so the
 * white mark and wordmark stay readable on light photos. iOS shadows follow the drawn shapes of a View with no
 * background; Android and web use the CSS drop-shadow filter.
 */
const LOGO_SHADOW: ViewStyle = Platform.select<ViewStyle>({
  ios: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
  default: { filter: 'drop-shadow(0px 2px 10px rgba(0, 0, 0, 0.35))' },
});

/**
 * Compass mark + outlined "vyago" wordmark (spec 4.4): mark h × h, gap 0.22h, wordmark 0.62h tall nudged down 0.14h,
 * rounded to whole pixels as the design exports do (44 → 10 gap, 100 × 27 wordmark, 6 down).
 */
export function Logo({ theme, h = 44, draft = false }: { theme: CardTheme; h?: number; draft?: boolean }) {
  const wordH = Math.round(h * 0.62);
  const wordW = Math.round(h * 0.62 * WORDMARK.aspect);
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center' }, theme.shadow && LOGO_SHADOW]} accessibilityLabel="Vyago">
      <Svg width={h} height={h} viewBox="0 0 100 100">
        <Circle cx={50} cy={50} r={34} stroke={theme.ring} strokeWidth={8} fill="none" strokeDasharray={draft ? '9 7' : undefined} />
        <Path d="M50 5v10 M50 85v10 M5 50h10 M85 50h10" stroke={theme.ring} strokeWidth={8} strokeLinecap="round" />
        <Path d={SPARK} fill={theme.spark} />
      </Svg>
      <Svg width={wordW} height={wordH} viewBox={WORDMARK.viewBox} style={{ marginLeft: Math.round(0.22 * h), marginTop: Math.round(0.14 * h) }}>
        <Path d={WORDMARK.d} fill={theme.word} />
      </Svg>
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
  // Design cards.css .vc .meta: Inter 500 34/1.35 in the muted label colour on every background.
  return <Text style={[{ fontFamily: fonts.medium, fontSize: 34, lineHeight: 34 * 1.35, color: theme.label, marginTop: 22 }, theme.shadow && STICKER_SHADOW, style]}>{children}</Text>;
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
