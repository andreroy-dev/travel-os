/**
 * Wrapped 6.6.3 Chart: a title (112 / 92 / 78) and one chart in the map slot (640 / 420 / 300 tall).
 * Card 1 dot count, card 2 bar list of the top 5, card 3 months histogram, card 4 trait tracks with end labels.
 * One mark per chart is in the accent; the rest sit at 30% of the foreground.
 */
import { Text, View } from 'react-native';

import { Slot } from '../../parts';
import { STICKER_SHADOW, type CardTheme } from '../../theme';
import { colors, fonts, SAFE, SIZES } from '../../tokens';
import type { Format, WrappedData } from '../../types';
import { barLength, busiestMonth, chartTitle, dotScale, knobX, MONTHS, monthHeights, traitEnds } from '../../wrapped';
import type { TemplateProps } from '../types';
import { Words, WrappedShell } from './common';

const TITLE: Record<Format, number> = { '9x16': 112, '4x5': 92, '1x1': 78 };
const CHART: Record<Format, number> = { '9x16': 640, '4x5': 420, '1x1': 300 };
const DIM = 0.3;

const innerWidth = (format: Format) => SIZES[format].width - 2 * SAFE[format].side;

export function Chart(props: TemplateProps<WrappedData>) {
  const { data, format, theme, showSlots, card = 0 } = props;
  const width = innerWidth(format);
  const height = CHART[format];
  const k = height / 640;
  const caption = card === 1 ? 'Days per country' : card === 2 ? 'Days away per month' : null;

  return (
    <WrappedShell {...props} topRight={`${data.year} Wrapped`}>
      <Slot name="title" show={showSlots} style={{ marginTop: 32 * k }}>
        <Words theme={theme} size={TITLE[format]} font={fonts.title} color={theme.fg} lines={2}>
          {chartTitle(data, card)}
        </Words>
      </Slot>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Slot name="map" show={showSlots} style={{ width, height }}>
          {card === 0 ? <DotCount data={data} theme={theme} width={width} height={height} /> : null}
          {card === 1 ? <BarList data={data} theme={theme} width={width} height={height} k={k} /> : null}
          {card === 2 ? <Months data={data} theme={theme} width={width} height={height} k={k} /> : null}
          {card === 3 ? <Traits data={data} theme={theme} width={width} k={k} /> : null}
        </Slot>
        {caption ? <Words theme={theme} size={Math.max(22, 28 * k)} caps marginTop={24 * k}>{caption}</Words> : null}
      </View>
    </WrappedShell>
  );
}

/**
 * Colour of the one highlighted mark per chart (design --hi): the accent everywhere except paper, where the
 * design uses teal rather than the terracotta accent.
 */
function highlight(theme: CardTheme): string {
  return theme.fill === colors.paper ? colors.teal : theme.accent;
}

type Part = { data: WrappedData; theme: CardTheme; width: number; height?: number; k?: number };

function DotCount({ data, theme, width, height = 640 }: Part) {
  const legend = 60;
  const s = dotScale(data.countries, data.cities, width, height - legend);
  const big = 128 * s;
  const small = 62 * s;
  const gap = 26 * s;
  const ring = Math.max(3, 8 * s);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', alignItems: 'center', gap }}>
        {Array.from({ length: data.countries }, (_, i) => (
          <View key={`c${i}`} style={{ width: big, height: big, borderRadius: big / 2, backgroundColor: highlight(theme) }} />
        ))}
        {Array.from({ length: data.cities }, (_, i) => (
          <View key={`t${i}`} style={{ width: small, height: small, borderRadius: small / 2, borderWidth: ring, borderColor: theme.fg }} />
        ))}
      </View>
      <View style={{ height: legend, flexDirection: 'row', alignItems: 'center', columnGap: 40 }}>
        <LegendItem theme={theme} filled label={`${data.countries} ${data.countries === 1 ? 'country' : 'countries'}`} />
        <LegendItem theme={theme} label={`${data.cities} ${data.cities === 1 ? 'city' : 'cities'}`} />
      </View>
    </View>
  );
}

function LegendItem({ theme, label, filled = false }: { theme: CardTheme; label: string; filled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', columnGap: 14 }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: filled ? highlight(theme) : 'transparent', borderWidth: filled ? 0 : 5, borderColor: theme.fg }} />
      <Words theme={theme} size={30} color={theme.fg}>{label}</Words>
    </View>
  );
}

function BarList({ data, theme, width, height = 640, k = 1 }: Part) {
  const rows = data.topDestinations.slice(0, 5);
  const nameW = 250 * k + 30;
  const daysW = 110 * k;
  const barW = width - nameW - daysW - 24;
  const max = rows[0]?.days ?? 0;
  const barH = 60 * k;
  const gap = Math.min(48 * k, (height - rows.length * barH) / Math.max(1, rows.length));
  return (
    <View style={{ flex: 1, justifyContent: 'center', rowGap: gap }}>
      {rows.map((r, i) => {
        const color = i === 0 ? highlight(theme) : theme.fg;
        return (
          <View key={`${r.countryName}${i}`} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: nameW }}>
              <Words theme={theme} size={36 * k} font={fonts.semibold} color={theme.fg} lines={1}>{r.countryName}</Words>
            </View>
            <View style={{ width: barLength(r.days, max, barW), height: barH, backgroundColor: color, opacity: i === 0 ? 1 : DIM, borderTopRightRadius: barH / 2, borderBottomRightRadius: barH / 2 }} />
            <View style={{ marginLeft: 24, width: daysW }}>
              <Words theme={theme} size={40 * k} font={fonts.number} color={theme.fg}>{String(r.days)}</Words>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Months({ data, theme, width, height = 640, k = 1 }: Part) {
  const top = busiestMonth(data.daysPerMonth);
  const labelRow = Math.max(100, 90 * k + 20);
  const heights = monthHeights(data.daysPerMonth, height - labelRow, 56 * k);
  const col = width / 12;
  const barW = col * 0.62;
  const shadow = theme.shadow ? STICKER_SHADOW : null;
  const fullW = 340;
  const fullLeft = top < 0 ? 0 : Math.min(Math.max(0, col * top + col / 2 - fullW / 2), width - fullW);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end' }}>
        {data.daysPerMonth.map((d, i) => (
          <View key={i} style={{ width: col, alignItems: 'center' }}>
            {d > 0 ? (
              <Text style={[{ fontFamily: fonts.number, fontSize: 34 * k, color: theme.fg, opacity: i === top ? 1 : 0.6, marginBottom: 8 }, shadow]}>{d}</Text>
            ) : null}
            <View style={{ width: barW, height: heights[i], borderTopLeftRadius: 8, borderTopRightRadius: 8, backgroundColor: i === top ? highlight(theme) : theme.fg, opacity: i === top ? 1 : DIM }} />
          </View>
        ))}
      </View>
      <View style={{ height: labelRow, paddingTop: 14 }}>
        <View style={{ flexDirection: 'row' }}>
          {MONTHS.map((m, i) => (
            <View key={m} style={{ width: col, alignItems: 'center' }}>
              <Text style={[{ fontFamily: fonts.bold, fontSize: 26, color: i === top ? theme.accent : theme.label }, shadow]}>{m[0]}</Text>
            </View>
          ))}
        </View>
        {top >= 0 ? (
          <View style={{ position: 'absolute', left: fullLeft, width: fullW, top: 14 + 40, alignItems: 'center' }}>
            <Words theme={theme} size={30} font={fonts.semibold} color={theme.accent} lines={1}>{`${MONTHS[top]} · ${data.daysPerMonth[top]} ${data.daysPerMonth[top] === 1 ? 'day' : 'days'}`}</Words>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Traits({ data, theme, width, k = 1 }: Part) {
  const track = 8 * Math.max(0.6, k);
  const knob = 40 * Math.max(0.6, k);
  return (
    <View style={{ flex: 1, justifyContent: 'space-evenly' }}>
      {data.personality.traits.slice(0, 3).map((t) => {
        const [low, high] = traitEnds(t.label);
        return (
          <View key={t.label}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <Words theme={theme} size={Math.max(22, 30 * k)} caps>{t.label}</Words>
              <Words theme={theme} size={70 * k} font={fonts.title} color={theme.fg}>{t.value}</Words>
            </View>
            <View style={{ height: knob, justifyContent: 'center', marginTop: 10 * k }}>
              <View style={{ height: track, borderRadius: track / 2, backgroundColor: theme.fg, opacity: DIM }} />
              <View style={{ position: 'absolute', left: knobX(t.position, width, knob) - knob / 2, width: knob, height: knob, borderRadius: knob / 2, backgroundColor: highlight(theme) }} />
            </View>
            {low || high ? (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 * k }}>
                <Words theme={theme} size={Math.max(20, 26 * k)}>{low}</Words>
                <Words theme={theme} size={Math.max(20, 26 * k)}>{high}</Words>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
