/**
 * Shared layout for the milestone templates (spec 6.5): logo top left, a caps kicker or the "NEW" pill top
 * right, then the template body filling the safe area.
 */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { CardFrame, Kicker, Logo, Pill, Slot } from '../../parts';
import { STICKER_SHADOW, type CardTheme } from '../../theme';
import { fonts } from '../../tokens';
import type { MilestoneData } from '../../types';
import type { TemplateProps } from '../types';

export const TOP_ROW = 60;

export function MilestoneShell({ format, background, theme, scrim, zone, showSlots, kicker, pill, children }: TemplateProps<MilestoneData> & { kicker?: string; pill?: string; children: ReactNode }) {
  return (
    <CardFrame format={format} background={background} theme={theme} scrim={scrim} zone={zone}>
      <View style={{ height: TOP_ROW, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Slot name="logo" show={showSlots}>
          <Logo theme={theme} />
        </Slot>
        {pill ? <Pill theme={theme}>{pill}</Pill> : kicker ? <Kicker theme={theme}>{kicker}</Kicker> : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </CardFrame>
  );
}

/** Body copy in the label colour, with the sticker shadow on transparent backgrounds. */
export function Line({ theme, size, color, children, center = false, caps = false, marginTop = 0 }: { theme: CardTheme; size: number; color?: string; children: string; center?: boolean; caps?: boolean; marginTop?: number }) {
  return (
    <Text
      style={[
        {
          fontFamily: caps ? fonts.bold : fonts.medium,
          fontSize: size,
          letterSpacing: caps ? size * 0.13 : 0,
          color: color ?? theme.label,
          textAlign: center ? 'center' : 'left',
          marginTop,
        },
        theme.shadow && STICKER_SHADOW,
      ]}
    >
      {caps ? children.toUpperCase() : children}
    </Text>
  );
}
