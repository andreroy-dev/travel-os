/**
 * Milestone 6.5.2 Ladder: the title ("Asia makes it four continents") and meta, then the tiers in a row
 * aligned at the bottom: earlier tiers small, the new tier large with its label in the text colour, the next
 * tier locked. Footer "Two to go: …". On solid and transparent backgrounds the block is centred and the badges
 * are 1.3× (narrowed to fit the safe width).
 */
import { View } from 'react-native';

import { ladderFooter, ladderSteps, ladderTitle, unlockedLine } from '../../milestones';
import { Slot, Title } from '../../parts';
import type { Format, MilestoneData } from '../../types';
import type { TemplateProps } from '../types';
import { BadgeArt } from './BadgeArt';
import { Line, MilestoneShell } from './common';

const SMALL: Record<Format, number> = { '9x16': 220, '4x5': 220, '1x1': 150 };
const BIG: Record<Format, number> = { '9x16': 340, '4x5': 340, '1x1': 220 };
const SAFE_W: Record<Format, number> = { '9x16': 936, '4x5': 936, '1x1': 952 };
const GAP = 36;

export function Ladder(props: TemplateProps<MilestoneData>) {
  const { data, format, background, theme, showSlots } = props;
  const square = format === '1x1';
  const photo = background.kind === 'photo';
  const steps = ladderSteps(data);
  const natural = steps.reduce((w, s) => w + (s.state === 'new' ? BIG[format] : SMALL[format]), 0) + GAP * (steps.length - 1);
  const scale = photo ? 1 : Math.min(1.3, (SAFE_W[format] - GAP * (steps.length - 1)) / (natural - GAP * (steps.length - 1)));

  return (
    <MilestoneShell {...props} pill="New">
      <View style={{ flex: 1, justifyContent: photo ? 'flex-end' : 'center' }}>
        <Slot name="title" show={showSlots}>
          <Title theme={theme} text={ladderTitle(data)} base={square ? 80 : 112} />
        </Slot>
        <Line theme={theme} size={square ? 30 : 34} marginTop={square ? 14 : 20}>{unlockedLine(data)}</Line>
        <Slot name="badge" show={showSlots} style={{ marginTop: square ? 36 : 56 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', columnGap: GAP }}>
            {steps.map((s) => (
              <View key={s.tier} style={{ alignItems: 'center' }}>
                <BadgeArt kind={data.kind} tier={s.tier} value={s.value} size={Math.round((s.state === 'new' ? BIG[format] : SMALL[format]) * scale)} locked={s.state === 'locked'} />
                <Line theme={theme} size={square ? 22 : 26} caps color={s.state === 'new' ? theme.fg : theme.label} marginTop={square ? 12 : 18}>
                  {s.label}
                </Line>
              </View>
            ))}
          </View>
        </Slot>
        <Line theme={theme} size={square ? 30 : 34} marginTop={square ? 28 : 44}>{ladderFooter(data)}</Line>
      </View>
    </MilestoneShell>
  );
}
