/**
 * Shared layout for the New Country templates (spec 6.4): logo top left, an optional "NEW COUNTRY" pill top
 * right, then the template body filling the safe area. On transparent the logo is still drawn (with the
 * sticker shadow) so the card keeps its brand.
 */
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { shapeD } from '../../geo/countryShapes';
import { CardFrame, Logo, Pill, Slot } from '../../parts';
import { colors } from '../../tokens';
import type { NewCountryCard } from '../../types';
import type { TemplateProps } from '../types';

export const TOP_ROW = 60;

export function CountryShell({ data, format, background, theme, scrim, zone, showSlots, pill = true, children }: TemplateProps<NewCountryCard> & { pill?: boolean; children: ReactNode }) {
  return (
    <CardFrame format={format} background={background} theme={theme} scrim={scrim} zone={zone}>
      <View style={{ height: TOP_ROW, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Slot name="logo" show={showSlots}>
          <Logo theme={theme} draft={data.status === 'draft'} />
        </Slot>
        {pill ? (
          <Slot name="badge" show={showSlots}>
            <Pill theme={theme}>New country</Pill>
          </Slot>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </CardFrame>
  );
}

/** The country's mainland outline fitted to a box. Draws nothing until the outline has loaded. */
export function CountryOutline({ data, code, width, height, fill, opacity = 1, stroke }: { data: NewCountryCard; code?: string; width: number; height: number; fill: string; opacity?: number; stroke?: string }) {
  const c = (code ?? data.countryCode).toUpperCase();
  const d = shapeD(c, data.outlines.find((o) => o.properties.code === c), width, height);
  return (
    <Svg width={width} height={height}>
      {d ? <Path d={d} fill={fill} fillOpacity={opacity} stroke={stroke} strokeWidth={stroke ? 2 : 0} /> : null}
    </Svg>
  );
}

/** Paper backgrounds use ink tints; everything else white tints (spec 6.4.3). */
export function isPaper(fill: string | null): boolean {
  return fill === colors.paper;
}
