/**
 * Milestone 6.5.3 Headline: the number huge (560 / 430 / 330, stepping down for four digits), the kind words
 * in the accent stacked on two lines (beside the number at 1:1), then two lines of meta with the badge at the
 * bottom right (230 / 190 / 160).
 */
import { Text, View } from 'react-native';

import { BADGE_LABEL, headlineMeta, headlineNumberSize, tierName } from '../../milestones';
import { Slot } from '../../parts';
import { STICKER_SHADOW } from '../../theme';
import { fonts } from '../../tokens';
import type { Format, MilestoneData } from '../../types';
import type { TemplateProps } from '../types';
import { BadgeArt } from './BadgeArt';
import { Line, MilestoneShell } from './common';

const NUMBER: Record<Format, number> = { '9x16': 560, '4x5': 430, '1x1': 330 };
const WORDS: Record<Format, number> = { '9x16': 168, '4x5': 130, '1x1': 100 };
const BADGE: Record<Format, number> = { '9x16': 230, '4x5': 190, '1x1': 160 };

export function Headline(props: TemplateProps<MilestoneData>) {
  const { data, format, theme, showSlots } = props;
  const square = format === '1x1';
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  const num = headlineNumberSize(data.value, NUMBER[format]);
  const words = WORDS[format];
  const [line1, line2] = headlineMeta(data);
  const [w1, ...rest] = BADGE_LABEL[data.kind].split(' ');

  return (
    <MilestoneShell {...props} kicker={`Milestone · ${tierName(data.tier)}`}>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Slot name="stat1" show={showSlots}>
          <View style={{ flexDirection: square ? 'row' : 'column', alignItems: square ? 'center' : 'flex-start', columnGap: 40 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: fonts.number, fontSize: num, lineHeight: num * 0.92, color: theme.fg, fontVariant: ['tabular-nums', 'lining-nums'] }, shadow]}>
              {data.value}
            </Text>
            <Slot name="title" show={showSlots}>
              {[w1, rest.join(' ')].filter(Boolean).map((w) => (
                <Text key={w} style={[{ fontFamily: fonts.number, fontSize: words, lineHeight: words * 0.95, color: theme.accent }, shadow]}>
                  {w}
                </Text>
              ))}
            </Slot>
          </View>
        </Slot>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', columnGap: 32 }}>
        <View style={{ flexShrink: 1 }}>
          <Line theme={theme} size={square ? 30 : 34} color={theme.fg}>{line1}</Line>
          {line2 ? <Line theme={theme} size={square ? 30 : 34} color={theme.fg} marginTop={8}>{line2}</Line> : null}
        </View>
        <Slot name="badge" show={showSlots}>
          <BadgeArt kind={data.kind} tier={data.tier} value={data.value} size={BADGE[format]} />
        </Slot>
      </View>
    </MilestoneShell>
  );
}
