/**
 * New Country 6.4.2 Passport Stamp: a rounded stamp (9 px accent border, 3 px dashed inner border inset 14,
 * rotated −6°) with "ENTRY · COUNTRY {n}", the name in caps and "{CITY} · {MONTH YEAR}", the outline ghosted
 * at 24% on the right. Below: "{n} COUNTRIES" and the rarity line.
 * Long names fit 200/150/112, then wrap to two lines, then fall back to the short name.
 */
import { Text, View } from 'react-native';

import { fitName, rarityCopy, shortName } from '../../geo/countryShapes';
import { RarityLine, Slot } from '../../parts';
import { STICKER_SHADOW } from '../../theme';
import { fonts } from '../../tokens';
import type { Format, NewCountryCard } from '../../types';
import type { TemplateProps } from '../types';
import { CountryOutline, CountryShell } from './common';

const STAMP_W: Record<Format, number> = { '9x16': 820, '4x5': 720, '1x1': 620 };
const PAD = 52;

export function PassportStamp(props: TemplateProps<NewCountryCard>) {
  const { data, format, theme, showSlots } = props;
  const square = format === '1x1';
  const w = STAMP_W[format];
  const h = Math.round(w * 0.66);
  const steps = square ? [150, 112, 90] : [200, 150, 112];
  const name = fitName(data.countryName, shortName(data.countryCode, data.countryName), w - PAD * 2, steps, true);
  const ghost = Math.round(h * 0.78);
  const copy = rarityCopy(data.rarityPct);
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  const small = square ? 26 : 30;
  const count = square ? 130 : 180;

  return (
    <CountryShell {...props} pill={false}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Slot name="badge" show={showSlots}>
          <View style={{ width: w, height: h, borderRadius: 40, borderWidth: 9, borderColor: theme.accent, transform: [{ rotate: '-6deg' }], overflow: 'hidden' }}>
            <View style={{ position: 'absolute', right: PAD * 0.4, top: (h - 18 - ghost) / 2 }}>
              <CountryOutline data={data} width={ghost} height={ghost} fill={theme.accent} opacity={0.24} />
            </View>
            <View style={{ position: 'absolute', left: 5, top: 5, right: 5, bottom: 5, borderRadius: 28, borderWidth: 3, borderStyle: 'dashed', borderColor: theme.accent }} />
            <View style={{ flex: 1, paddingHorizontal: PAD - 9, justifyContent: 'center' }}>
              <Text style={[{ fontFamily: fonts.bold, fontSize: small, letterSpacing: small * 0.16, color: theme.accent }, shadow]}>ENTRY · COUNTRY {data.ordinal}</Text>
              <Slot name="title" show={showSlots}>
                {name.lines.map((l) => (
                  <Text key={l} numberOfLines={1} style={[{ fontFamily: fonts.title, fontSize: name.size, lineHeight: name.size * 0.98, color: theme.accent }, shadow]}>
                    {l}
                  </Text>
                ))}
              </Slot>
              <Text style={[{ fontFamily: fonts.bold, fontSize: small, letterSpacing: small * 0.16, color: theme.accent }, shadow]}>
                {data.firstCity.toUpperCase()} · {data.month.toUpperCase()} {data.year}
              </Text>
            </View>
          </View>
        </Slot>
      </View>
      <Slot name="stat1" show={showSlots}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <Text style={[{ fontFamily: fonts.number, fontSize: count, lineHeight: count * 0.95, color: theme.fg, fontVariant: ['tabular-nums', 'lining-nums'] }, shadow]}>{data.ordinal}</Text>
          <Text style={[{ fontFamily: fonts.semibold, fontSize: count * 0.24, letterSpacing: count * 0.24 * 0.1, color: theme.label, marginLeft: count * 0.12, marginBottom: count * 0.1 }, shadow]}>
            {data.ordinal === 1 ? 'COUNTRY' : 'COUNTRIES'}
          </Text>
        </View>
      </Slot>
      {copy && data.rarityPct != null ? <RarityLine theme={theme} pct={data.rarityPct} copy={copy} style={{ marginTop: 20 }} /> : null}
    </CountryShell>
  );
}
