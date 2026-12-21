/**
 * New Country 6.4.3 Tally: every country as a tile in first-visit order (5 columns), each with its outline;
 * the new country last, in the accent with an accent border. Over 25 countries the last 24 show plus a
 * "+N more" tile; over 60 the tiles show dots. Below: "{Country} is #{n}", the rarity line, and "{n} / OF 195".
 */
import { Text, View } from 'react-native';

import { fitName, rarityCopy, shortName, tallyLayout } from '../../geo/countryShapes';
import { RarityLine, Slot } from '../../parts';
import { STICKER_SHADOW } from '../../theme';
import { colors, fonts } from '../../tokens';
import type { Format, NewCountryCard } from '../../types';
import type { TemplateProps } from '../types';
import { CountryOutline, CountryShell, isPaper } from './common';

const TILE: Record<Format, number> = { '9x16': 168, '4x5': 128, '1x1': 104 };
const GAP = 18;
const COLS = 5;
const WORLD = 195;

export function Tally(props: TemplateProps<NewCountryCard>) {
  const { data, format, theme, showSlots } = props;
  const square = format === '1x1';
  const tile = TILE[format];
  const paper = isPaper(theme.fill);
  const tileBg = paper ? 'rgba(14,27,36,0.05)' : 'rgba(255,255,255,0.07)';
  const tileInk = paper ? colors.stone : 'rgba(227,240,236,0.6)';
  const layout = tallyLayout(data.visitedCodes, data.countryCode);
  const cells = [...layout.tiles.map((t) => ({ ...t, more: 0 })), ...(layout.more ? [{ code: 'more', isNew: false, more: layout.more }] : [])];
  // "+N more" sits first so the new country stays last.
  if (layout.more) cells.unshift(cells.pop()!);
  const head = square ? 78 : 104;
  const big = square ? 150 : 200;
  const title = fitName(`${data.countryName} is #${data.ordinal}`, `${shortName(data.countryCode, data.countryName)} is #${data.ordinal}`, 936 - big * 1.3, [head, Math.round(head * 0.8), Math.round(head * 0.66)], false);
  const copy = rarityCopy(data.rarityPct);
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  const inner = tile - 30;

  return (
    <CountryShell {...props}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Slot name="map" show={showSlots}>
          <View style={{ width: COLS * tile + (COLS - 1) * GAP, flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: GAP }}>
            {cells.map((c) => (
              <View
                key={c.code}
                testID={`tally-${c.code}`}
                style={{ width: tile, height: tile, borderRadius: 22, backgroundColor: tileBg, alignItems: 'center', justifyContent: 'center', borderWidth: c.isNew ? 5 : 0, borderColor: theme.accent }}
              >
                {c.more ? (
                  <Text style={{ fontFamily: fonts.bold, fontSize: tile * 0.2, color: theme.label }}>+{c.more} more</Text>
                ) : layout.outlines ? (
                  <CountryOutline data={data} code={c.code} width={inner} height={inner} fill={c.isNew ? theme.accent : tileInk} />
                ) : (
                  <View style={{ width: tile * 0.16, height: tile * 0.16, borderRadius: tile, backgroundColor: c.isNew ? theme.accent : tileInk }} />
                )}
              </View>
            ))}
          </View>
        </Slot>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View style={{ flexShrink: 1 }}>
          <Slot name="title" show={showSlots}>
            {title.lines.map((l) => (
              <Text key={l} numberOfLines={1} style={[{ fontFamily: fonts.title, fontSize: title.size, lineHeight: title.size, color: theme.fg }, shadow]}>
                {l}
              </Text>
            ))}
          </Slot>
          {copy && data.rarityPct != null ? <RarityLine theme={theme} pct={data.rarityPct} copy={copy} bar style={{ marginTop: 22 }} /> : null}
        </View>
        <Slot name="stat1" show={showSlots}>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[{ fontFamily: fonts.number, fontSize: big, lineHeight: big * 0.95, color: theme.accent, fontVariant: ['tabular-nums', 'lining-nums'] }, shadow]}>{data.ordinal}</Text>
            <Text style={[{ fontFamily: fonts.semibold, fontSize: 30, letterSpacing: 30 * 0.13, color: theme.label }, shadow]}>OF {WORLD}</Text>
          </View>
        </Slot>
      </View>
    </CountryShell>
  );
}
