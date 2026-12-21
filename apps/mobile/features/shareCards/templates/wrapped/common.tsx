/**
 * Shared layout for the Travel Wrapped series (spec 6.6): logo top left with the year or "{YEAR} WRAPPED" top
 * right, the card body, and a footer with "{YEAR} WRAPPED" and four progress dashes (48×6, the current one at
 * full fg, the rest at 40% of the label colour).
 */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { CardFrame, Kicker, Logo, Slot } from '../../parts';
import { STICKER_SHADOW, type CardTheme } from '../../theme';
import { fonts } from '../../tokens';
import type { WrappedData } from '../../types';
import { dashes } from '../../wrapped';
import type { TemplateProps } from '../types';

export const TOP_ROW = 60;
const FOOTER = 48;

export function WrappedShell({ data, format, background, theme, scrim, zone, showSlots, card = 0, topRight, footer = true, children }: TemplateProps<WrappedData> & { topRight?: string; footer?: boolean; children: ReactNode }) {
  return (
    <CardFrame format={format} background={background} theme={theme} scrim={scrim} zone={zone}>
      <View style={{ height: TOP_ROW, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Slot name="logo" show={showSlots}>
          <Logo theme={theme} />
        </Slot>
        {topRight ? <Kicker theme={theme}>{topRight}</Kicker> : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      {footer ? (
        <View style={{ height: FOOTER, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <Kicker theme={theme}>{`${data.year} Wrapped`}</Kicker>
          <Dashes theme={theme} card={card} />
        </View>
      ) : null}
    </CardFrame>
  );
}

export function Dashes({ theme, card }: { theme: CardTheme; card: number }) {
  return (
    <View style={{ flexDirection: 'row', columnGap: 12, paddingBottom: 10 }} accessibilityLabel={`Card ${card + 1} of 4`}>
      {dashes(card).map((on, i) => (
        <View key={i} style={{ width: 48, height: 6, borderRadius: 3, backgroundColor: on ? theme.fg : theme.label, opacity: on ? 1 : 0.4 }} />
      ))}
    </View>
  );
}

/** One line of card text with the sticker shadow on transparent backgrounds. */
export function Words({ theme, size, color, font = fonts.medium, children, caps = false, center = false, lines, opacity = 1, marginTop = 0 }: {
  theme: CardTheme; size: number; color?: string; font?: string; children: string; caps?: boolean; center?: boolean; lines?: number; opacity?: number; marginTop?: number;
}) {
  return (
    <Text
      numberOfLines={lines}
      adjustsFontSizeToFit={lines != null}
      style={[
        {
          fontFamily: caps ? fonts.bold : font,
          fontSize: size,
          lineHeight: font === fonts.number || font === fonts.title ? size * 0.95 : size * 1.25,
          letterSpacing: caps ? size * 0.13 : 0,
          color: color ?? theme.label,
          textAlign: center ? 'center' : 'left',
          opacity,
          marginTop,
          fontVariant: font === fonts.number ? ['tabular-nums', 'lining-nums'] : undefined,
        },
        theme.shadow && STICKER_SHADOW,
      ]}
    >
      {caps ? children.toUpperCase() : children}
    </Text>
  );
}
