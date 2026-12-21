/**
 * New Country 6.4.1 Unlock: the country's mainland outline as the hero in the accent, then the name with
 * "First stop {city} · {Month Year}", the country number on the right and the rarity line with its bar.
 */
import { Text, View } from 'react-native';

import { fitName, rarityCopy, shortName } from '../../geo/countryShapes';
import { RarityLine, Slot } from '../../parts';
import { STICKER_SHADOW } from '../../theme';
import { fonts } from '../../tokens';
import type { Format, NewCountryCard } from '../../types';
import { numberTextWidth } from '../../wrapped';
import type { TemplateProps } from '../types';
import { CountryOutline, CountryShell } from './common';

const HERO: Record<Format, { w: number; h: number }> = { '9x16': { w: 760, h: 760 }, '4x5': { w: 560, h: 540 }, '1x1': { w: 420, h: 400 } };
const SAFE_W: Record<Format, number> = { '9x16': 936, '4x5': 936, '1x1': 952 };

export function Unlock(props: TemplateProps<NewCountryCard>) {
  const { data, format, theme, showSlots } = props;
  const square = format === '1x1';
  const hero = HERO[format];
  const num = square ? 150 : 200;
  // Measured width of "#{n}" in the number font, so the name gets all the room the number leaves.
  const numW = numberTextWidth(`#${data.ordinal}`, num);
  const name = fitName(data.countryName, shortName(data.countryCode, data.countryName), SAFE_W[format] - numW - 40, square ? [140, 112, 90] : [190, 150, 112], false);
  const copy = rarityCopy(data.rarityPct);
  const shadow = theme.shadow ? STICKER_SHADOW : null;

  return (
    <CountryShell {...props}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Slot name="map" show={showSlots}>
          <CountryOutline data={data} width={hero.w} height={hero.h} fill={theme.accent} />
        </Slot>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View style={{ flexShrink: 1 }}>
          <Slot name="title" show={showSlots}>
            {name.lines.map((l) => (
              <Text key={l} numberOfLines={1} style={[{ fontFamily: fonts.title, fontSize: name.size, lineHeight: name.size * 0.95, color: theme.fg }, shadow]}>
                {l}
              </Text>
            ))}
          </Slot>
          <Text style={[{ fontFamily: fonts.medium, fontSize: square ? 34 : 40, color: theme.label, marginTop: 18 }, shadow]}>
            First stop {data.firstCity} · {data.month} {data.year}
          </Text>
        </View>
        <Slot name="stat1" show={showSlots}>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[{ fontFamily: fonts.semibold, fontSize: 30, letterSpacing: 30 * 0.13, color: theme.label }, shadow]}>COUNTRY</Text>
            <Text style={[{ fontFamily: fonts.number, fontSize: num, lineHeight: num * 0.95, color: theme.accent, fontVariant: ['tabular-nums', 'lining-nums'] }, shadow]}>
              #{data.ordinal}
            </Text>
          </View>
        </Slot>
      </View>
      {copy && data.rarityPct != null ? <RarityLine theme={theme} pct={data.rarityPct} copy={copy} bar style={{ marginTop: 36 }} /> : null}
    </CountryShell>
  );
}
