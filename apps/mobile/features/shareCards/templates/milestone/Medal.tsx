/**
 * Milestone 6.5.1 Medal: the badge centred, "{value} {kind}" under it, "{Tier} · unlocked in {place}, {Month
 * Year}", then a 14-tall progress bar to the next tier with the current value, "{n} more for {tier}" and the
 * target under it. Gold has no bar and says "Highest tier".
 */
import { Text, View } from 'react-native';

import { kindWords, progressToNext, toGoLine, unlockedLine } from '../../milestones';
import { Slot } from '../../parts';
import { STICKER_SHADOW } from '../../theme';
import { fonts } from '../../tokens';
import type { Format, MilestoneData } from '../../types';
import type { TemplateProps } from '../types';
import { BadgeArt } from './BadgeArt';
import { Line, MilestoneShell } from './common';

const BADGE: Record<Format, number> = { '9x16': 620, '4x5': 480, '1x1': 380 };

export function Medal(props: TemplateProps<MilestoneData>) {
  const { data, format, theme, showSlots } = props;
  const square = format === '1x1';
  const size = square ? 96 : 128;
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  const gold = data.nextTarget == null;
  const pct = progressToNext(data);

  return (
    <MilestoneShell {...props} kicker="Milestone">
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Slot name="badge" show={showSlots}>
          <BadgeArt kind={data.kind} tier={data.tier} value={data.value} size={BADGE[format]} />
        </Slot>
      </View>
      <Slot name="title" show={showSlots}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: fonts.title, fontSize: size, lineHeight: size * 0.96, letterSpacing: -0.015 * size, color: theme.fg, textAlign: 'center' }, shadow]}>
          {data.value} {kindWords(data.kind, data.value)}
        </Text>
      </Slot>
      <Line theme={theme} size={square ? 30 : 34} center marginTop={square ? 14 : 22}>{unlockedLine(data)}</Line>
      <Slot name="stat1" show={showSlots} style={{ marginTop: square ? 28 : 44 }}>
        {gold ? (
          <Line theme={theme} size={26} caps center color={theme.fg}>{toGoLine(data)}</Line>
        ) : (
          <View>
            <View style={{ height: 14, borderRadius: 7, backgroundColor: theme.land, overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(2, pct * 100)}%`, height: 14, borderRadius: 7, backgroundColor: theme.fg }} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 }}>
              <Line theme={theme} size={26} caps color={theme.fg}>{String(data.value)}</Line>
              <Line theme={theme} size={26} caps color={theme.fg}>{toGoLine(data)}</Line>
              <Line theme={theme} size={26} caps color={theme.fg}>{String(data.nextTarget)}</Line>
            </View>
          </View>
        )}
      </Slot>
    </MilestoneShell>
  );
}
