/** Trip card 2.3 Stopline: a big day count on the left, a vertical list of stops on the right. Needs 2+ stops. */
import { Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { dateRange, formatNumber, statAvailable } from '../../logic';
import { CardFrame, Kicker, Logo, Slot, Title } from '../../parts';
import { STICKER_SHADOW, type CardTheme } from '../../theme';
import { fonts } from '../../tokens';
import type { CityStop, StatKey } from '../../types';
import type { TemplateProps } from '../types';
import { TripStat } from './common';

const DAYS = { '9x16': 330, '4x5': 280, '1x1': 250 } as const;
const COL = { '9x16': 340, '4x5': 340, '1x1': 280 } as const;
// Design cards.css .t-stopline: stop names 66 (54 at 4:5), rows 34 apart (22 at 4:5), block 56 / 36 / 40 above the stats.
const CITY = { '9x16': 66, '4x5': 54, '1x1': 66 } as const;
const GAP = { '9x16': 34, '4x5': 22, '1x1': 34 } as const;
const BLOCK_GAP = { '9x16': 56, '4x5': 36, '1x1': 40 } as const;
const MORE = 46;
const BOTTOM = { '9x16': 104, '4x5': 104, '1x1': 88 } as const;
const LEDGER_TITLE = { '9x16': 132, '4x5': 112, '1x1': 96 } as const;

type Row = { kind: 'stop'; stop: CityStop } | { kind: 'more'; count: number; names: string };

function rows(stops: CityStop[], compact: boolean): Row[] {
  if (!compact && stops.length <= 7) return stops.map((stop) => ({ kind: 'stop', stop }));
  const middle = stops.slice(1, -1);
  return [
    { kind: 'stop', stop: stops[0] },
    { kind: 'more', count: middle.length, names: middle.map((s) => s.city).join(', ') },
    { kind: 'stop', stop: stops[stops.length - 1] },
  ];
}

function Ring({ theme, dashed }: { theme: CardTheme; dashed?: boolean }) {
  return (
    <Svg width={24} height={24}>
      <Circle cx={12} cy={12} r={9.5} stroke={theme.ring} strokeWidth={5} fill={theme.fill ?? 'transparent'} strokeDasharray={dashed ? '4 3' : undefined} />
    </Svg>
  );
}

export function Stopline({ data, format, background, theme, toggles, showSlots, scrim, zone }: TemplateProps) {
  const longTitle = [...data.title].length > 24;
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  const list = rows(data.stops, format === '1x1');
  const bottom = (['countries', 'flights', 'distance'] as StatKey[]).filter((k) => (k === 'flights' || toggles[k]) && statAvailable(data, k));

  return (
    <CardFrame format={format} background={background} theme={theme} scrim={scrim} zone={zone}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Slot name="logo" show={showSlots}>
          <Logo theme={theme} draft={data.status === 'draft'} />
        </Slot>
        {toggles.dates && dateRange(data.startDate, data.endDate) ? <Kicker theme={theme}>{dateRange(data.startDate, data.endDate)}</Kicker> : null}
      </View>
      <View style={{ flex: 1 }} />
      {longTitle ? (
        <Slot name="title" show={showSlots} style={{ marginBottom: 40 }}>
          <Title theme={theme} text={data.title} base={LEDGER_TITLE[format]} />
        </Slot>
      ) : null}
      {/* Days column and stops are top-aligned and the block sits on the stats row, as in the design (.sl align-items: flex-start, one .fill above). */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: bottom.length ? BLOCK_GAP[format] : 0 }}>
        <View style={{ width: COL[format] }}>
          <Slot name="stat1" show={showSlots}>
            <Text style={[{ fontFamily: fonts.number, fontSize: DAYS[format], lineHeight: DAYS[format] * 0.8, color: theme.fg }, shadow]}>{formatNumber(data.days)}</Text>
            <Text style={[{ fontFamily: fonts.semibold, fontSize: 30, lineHeight: 30 * 1.25, letterSpacing: 2.7, color: theme.label, marginTop: 10 }, shadow]}>DAYS</Text>
          </Slot>
          {!longTitle ? (
            <Slot name="title" show={showSlots} style={{ marginTop: 40 }}>
              <Title theme={theme} text={data.title} base={52} lines={3} />
            </Slot>
          ) : null}
        </View>
        <Slot name="map" show={showSlots} style={{ flex: 1, marginLeft: 64 }}>
          <View style={{ position: 'absolute', left: 10, top: 12, bottom: 12, width: 4, backgroundColor: theme.ring, opacity: 0.35 }} />
          {list.map((row, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: i ? GAP[format] : 0 }}>
              <View style={{ marginTop: 16 }}>
                <Ring theme={theme} dashed={row.kind === 'more'} />
              </View>
              <View style={{ marginLeft: 30, flex: 1 }}>
                <Text
                  numberOfLines={1}
                  style={[
                    row.kind === 'stop'
                      ? { fontFamily: fonts.title, fontSize: CITY[format], lineHeight: CITY[format] * 1.05, color: theme.fg }
                      : { fontFamily: fonts.title, fontSize: MORE, lineHeight: MORE * 1.05, color: theme.label },
                    shadow,
                  ]}
                >
                  {row.kind === 'stop' ? row.stop.city : `+${row.count} ${row.count === 1 ? "stop" : "stops"}`}
                </Text>
                <Text numberOfLines={1} style={[{ fontFamily: fonts.medium, fontSize: 28, color: theme.label, marginTop: 4 }, shadow]}>
                  {row.kind === 'stop'
                    ? `${row.stop.countryName} · ${row.stop.nights ? `${row.stop.nights} ${row.stop.nights === 1 ? 'night' : 'nights'}` : 'day trip'}`
                    : row.names}
                </Text>
              </View>
            </View>
          ))}
        </Slot>
      </View>
      {bottom.length ? (
        <View style={{ flexDirection: 'row', columnGap: 64 }}>
          {bottom.map((k, i) => (
            <Slot key={k} name={`stat${i + 2}` as 'stat2'} show={showSlots}>
              <TripStat theme={theme} data={data} k={k} size={BOTTOM[format]} short />
            </Slot>
          ))}
        </View>
      ) : null}
    </CardFrame>
  );
}
