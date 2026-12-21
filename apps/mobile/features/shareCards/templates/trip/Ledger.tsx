/** Trip card 2.1 Ledger: logo + kicker on top; title, meta, route strip and stats stacked from the bottom. */
import { View } from 'react-native';

import { kickerMonth, metaLine, visibleStats } from '../../logic';
import { CardFrame, Kicker, Logo, Meta, Slot, Title } from '../../parts';
import type { TemplateProps } from '../types';
import { RouteStrip, TripStat } from './common';

const TITLE = { '9x16': 132, '4x5': 112, '1x1': 96 } as const;
const NUM = { '9x16': 156, '4x5': 112, '1x1': 96 } as const;

export function Ledger({ data, format, background, theme, toggles, showSlots, scrim, zone }: TemplateProps) {
  const stats = visibleStats(data, toggles);
  const grid = format === '9x16' && stats.length > 2;
  const two = stats.length <= 2;
  const num = two && format === '9x16' ? 190 : NUM[format];
  const kicker = kickerMonth(data.startDate);
  const tight = format === '1x1';

  return (
    <CardFrame format={format} background={background} theme={theme} scrim={scrim} zone={zone}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Slot name="logo" show={showSlots}>
          <Logo theme={theme} draft={data.status === 'draft'} />
        </Slot>
        {kicker ? <Kicker theme={theme}>{`Trip · ${kicker}`}</Kicker> : null}
      </View>
      <View style={{ flex: 1 }} />
      <Slot name="title" show={showSlots}>
        <Title theme={theme} text={data.title} base={TITLE[format]} />
        <Meta theme={theme} style={format === '1x1' ? { marginTop: 16 } : undefined}>{metaLine(data, toggles)}</Meta>
      </Slot>
      {toggles.routeStrip && data.stops.length > 1 ? (
        <Slot name="map" show={showSlots}>
          <RouteStrip theme={theme} stops={data.stops} gapTop={tight ? 30 : 44} gapBottom={tight ? 36 : 52} />
        </Slot>
      ) : (
        <View style={{ height: tight ? 36 : 52 }} />
      )}
      <View style={grid ? { flexDirection: 'row', flexWrap: 'wrap', rowGap: 48, columnGap: 40 } : { flexDirection: 'row', columnGap: 56 }}>
        {stats.map((k, i) => (
          <Slot key={k} name={`stat${i + 1}` as 'stat1'} show={showSlots} style={grid ? { width: '47%' } : undefined}>
            <TripStat theme={theme} data={data} k={k} size={num} />
          </Slot>
        ))}
      </View>
    </CardFrame>
  );
}
