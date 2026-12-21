/**
 * Shared layout for the Map Sticker templates (spec 6.3). Each one is designed as a transparent sticker first.
 * On photo and solid backgrounds the sticker is centred in the safe area with the logo in the top row;
 * on transparent the top row stays empty and the logo moves to a 34 px sticker footer.
 */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Text as SvgText } from 'react-native-svg';

import { formatNumber, kickerMonth } from '../../logic';
import { CardFrame, Logo, Slot } from '../../parts';
import { STICKER_SHADOW, type CardTheme } from '../../theme';
import { colors, fonts } from '../../tokens';
import type { Format, MapCard } from '../../types';
import type { TemplateProps } from '../types';

export const FOOTER_LOGO = 34;
const TOP_ROW = 44;

export function MapShell({ data, format, background, theme, scrim, zone, showSlots, footer, children }: TemplateProps<MapCard> & { footer?: ReactNode; children: ReactNode }) {
  const clear = background.kind === 'clear';
  const draft = data.status === 'draft';
  return (
    <CardFrame format={format} background={background} theme={theme} scrim={scrim} zone={zone}>
      <View style={{ height: TOP_ROW, flexDirection: 'row', alignItems: 'center' }}>
        {!clear ? (
          <Slot name="logo" show={showSlots}>
            <Logo theme={theme} draft={draft} />
          </Slot>
        ) : null}
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', marginBottom: TOP_ROW }}>
        {children}
        {clear || footer ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', columnGap: 30, marginTop: 40 }}>
            {clear ? (
              <Slot name="logo" show={showSlots}>
                <Logo theme={theme} h={FOOTER_LOGO} draft={draft} />
              </Slot>
            ) : null}
            {footer}
          </View>
        ) : null}
      </View>
    </CardFrame>
  );
}

/** "APR 2026" under the stats. */
export function MonthLine({ theme, start }: { theme: CardTheme; start: string | null }) {
  const m = kickerMonth(start);
  if (!m) return null;
  return <Text style={[{ fontFamily: fonts.bold, fontSize: 30, letterSpacing: 30 * 0.13, color: theme.label }, theme.shadow && STICKER_SHADOW]}>{m}</Text>;
}

/** Number in Archivo with a caps unit after it: "12,610 KM". */
export function InlineStat({ theme, value, unit, size }: { theme: CardTheme; value: number; unit: string; size: number }) {
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
      <Text style={[{ fontFamily: fonts.number, fontSize: size, lineHeight: size * 0.95, color: theme.fg, fontVariant: ['tabular-nums', 'lining-nums'] }, shadow]}>
        {formatNumber(value)}
      </Text>
      <Text style={[{ fontFamily: fonts.semibold, fontSize: size * 0.4, letterSpacing: size * 0.4 * 0.1, color: theme.label, marginLeft: size * 0.28, marginBottom: size * 0.08 }, shadow]}>
        {unit.toUpperCase()}
      </Text>
    </View>
  );
}

/** Land outline colour for transparent exports (spec 6.3.1): white at 35%. */
export function landOutline(clear: boolean): string | undefined {
  return clear ? 'rgba(255,255,255,0.35)' : undefined;
}

/** City or country label on a map, kept inside the map's width. Inter 700 30. */
export function MapLabel({ x, y, text, width, theme, size = 30 }: { x: number; y: number; text: string; width: number; theme: CardTheme; size?: number }) {
  const anchor = x < width * 0.12 ? 'start' : x > width * 0.88 ? 'end' : 'middle';
  const dx = anchor === 'start' ? -size * 0.6 : anchor === 'end' ? size * 0.6 : 0;
  return (
    <>
      {theme.shadow ? (
        <SvgText x={x + dx} y={y} textAnchor={anchor} fontFamily={fonts.bold} fontSize={size} fill="none" stroke={colors.ink} strokeOpacity={0.35} strokeWidth={6} strokeLinejoin="round">
          {text}
        </SvgText>
      ) : null}
      <SvgText x={x + dx} y={y} textAnchor={anchor} fontFamily={fonts.bold} fontSize={size} fill={theme.fg}>
        {text}
      </SvgText>
    </>
  );
}

export const MAP_W: Record<Format, number> = { '9x16': 936, '4x5': 900, '1x1': 820 };

/** Distinct country count, falling back to the cities when the DTO has no countries. */
export function countryCount(data: MapCard): number {
  return data.countries.length || new Set(data.cities.map((c) => c.countryCode)).size;
}
