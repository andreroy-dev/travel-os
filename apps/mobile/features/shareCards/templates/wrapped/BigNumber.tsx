/**
 * Wrapped 6.6.1 Big Number: a kicker (42, label colour), then one fact huge in the middle of the card:
 * "6" at 600 / 440 / 340 with "COUNTRIES" in the accent at 160, "Japan" / "April" at 320, "The Slow / Explorer"
 * at 232 in the accent, and the meta at 40. The year sits top right.
 */
import { View } from 'react-native';

import { Slot } from '../../parts';
import { fonts } from '../../tokens';
import type { Format, WrappedData } from '../../types';
import { bigNumberCopy } from '../../wrapped';
import type { TemplateProps } from '../types';
import { Words, WrappedShell } from './common';

const NUMBER: Record<Format, number> = { '9x16': 600, '4x5': 440, '1x1': 340 };
const UNIT: Record<Format, number> = { '9x16': 160, '4x5': 124, '1x1': 100 };
const WORD: Record<Format, number> = { '9x16': 320, '4x5': 240, '1x1': 196 };
const NAME: Record<Format, number> = { '9x16': 232, '4x5': 176, '1x1': 144 };
const KICKER: Record<Format, number> = { '9x16': 42, '4x5': 38, '1x1': 34 };
const META: Record<Format, number> = { '9x16': 40, '4x5': 36, '1x1': 32 };

export function BigNumber(props: TemplateProps<WrappedData>) {
  const { data, format, theme, showSlots, card = 0 } = props;
  const copy = bigNumberCopy(data, card);
  const numeric = card === 0;
  const factSize = numeric ? NUMBER[format] : WORD[format];
  const accentSize = numeric ? UNIT[format] : NAME[format];

  return (
    <WrappedShell {...props} topRight={String(data.year)}>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Words theme={theme} size={KICKER[format]}>{copy.kicker}</Words>
        <Slot name="title" show={showSlots}>
          {copy.fact ? (
            <Words theme={theme} size={factSize} font={fonts.number} color={theme.fg} lines={1} marginTop={numeric ? 0 : 16}>
              {copy.fact}
            </Words>
          ) : null}
          {copy.accent.map((w) => (
            <Words key={w} theme={theme} size={accentSize} font={fonts.number} color={theme.accent} lines={1} marginTop={numeric ? -accentSize * 0.1 : 0}>
              {numeric ? w.toUpperCase() : w}
            </Words>
          ))}
        </Slot>
        {copy.meta ? (
          <Slot name="stat1" show={showSlots}>
            <Words theme={theme} size={META[format]} color={theme.fg} marginTop={28}>{copy.meta}</Words>
          </Slot>
        ) : null}
      </View>
    </WrappedShell>
  );
}
