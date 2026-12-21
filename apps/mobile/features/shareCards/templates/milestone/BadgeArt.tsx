/**
 * Milestone badge artwork (spec 6.5, board 5.0): a 24-point rosette in the tier's metal with a diagonal
 * gradient, two rings, 23 ticks, tier diamonds at the top, the value and kind label in the centre and a glyph
 * per kind. Locked badges are greyscale at 32% opacity and show the target number.
 */
import { useId } from 'react';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';

import { BADGE_LABEL, badgeNumberSize, metalFor, TIERS } from '../../milestones';
import { fonts } from '../../tokens';
import type { BadgeKind, Tier } from '../../types';

/** Copied exactly from the badge artwork board. */
export const ROSETTE_D =
  'M50 2 L62 7 L74 5 L80 15 L91 20 L90 32 L97 42 L92 53 L95 65 L86 73 L83 85 L71 87 L62 96 L50 92 L38 96 L29 87 L17 85 L14 73 L5 65 L8 53 L3 42 L10 32 L9 20 L20 15 L26 5 L38 7Z';

const SPARK_D = 'M50 62C51 67 53 69 58 70 53 71 51 73 50 78 49 73 47 71 42 70 47 69 49 67 50 62Z';
const SUN_ARC_D = 'M36 66 A14 14 0 0 1 64 66';
const SUN_RAYS: [number, number, number, number][] = [
  [66.0, 60.2, 68.8, 59.2], [59.8, 52.1, 61.5, 49.6], [50.0, 49.0, 50.0, 46.0], [40.2, 52.1, 38.5, 49.6], [34.0, 60.2, 31.2, 59.2],
];
const CONTINENT_DOTS: [number, number][] = [[32, 70.2], [38, 68.7], [44, 67.5], [50, 67], [56, 67.5], [62, 68.7], [68, 70.2]];
/** Tier diamond x positions for 1, 2 and 3 diamonds. */
const DIAMONDS: Record<number, number[]> = { 1: [47.6], 2: [44.1, 51.1], 3: [40.6, 47.6, 54.6] };
const TICKS = Array.from({ length: 23 }, (_, i) => (i + 1) * 15);

export interface BadgeArtProps {
  kind: BadgeKind;
  tier: Tier;
  /** The number in the centre: the value when earned, the target when locked. */
  value: number;
  size: number;
  locked?: boolean;
}

export function BadgeArt({ kind, tier, value, size, locked = false }: BadgeArtProps) {
  const gid = `badge${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const m = metalFor(tier, locked);
  const ink = m.ink;
  const diamonds = DIAMONDS[TIERS.indexOf(tier) + 1];
  const single = String(Math.round(value)).length <= 1;
  const numY = single ? 50 : 51;
  const labelY = single ? 58.5 : 59;

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" opacity={locked ? 0.32 : 1}>
      <Defs>
        <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={m.light} />
          <Stop offset="1" stopColor={m.mid} />
        </LinearGradient>
      </Defs>
      <Path d={ROSETTE_D} fill={`url(#${gid})`} />
      <Circle cx={50} cy={50} r={37} fill="none" stroke={ink} strokeWidth={1.4} opacity={0.55} />
      <Circle cx={50} cy={50} r={33} fill="none" stroke={ink} strokeWidth={0.6} opacity={0.5} />
      {TICKS.map((deg) => (
        <Line key={deg} x1={50} y1={13} x2={50} y2={deg % 30 === 0 ? 17.5 : 16} stroke={ink} strokeWidth={0.8} opacity={0.6} transform={`rotate(${deg} 50 50)`} />
      ))}
      {diamonds.map((x) => (
        <Path key={x} d={`M${x} 14.5 l2.4 -3.2 2.4 3.2 -2.4 3.2Z`} fill={ink} />
      ))}
      <SvgText x={50} y={numY} textAnchor="middle" fontFamily={fonts.number} fontSize={badgeNumberSize(value)} fill={ink} letterSpacing={-0.5}>
        {String(Math.round(value))}
      </SvgText>
      <SvgText x={50} y={labelY} textAnchor="middle" fontFamily={fonts.bold} fontSize={4.6} letterSpacing={0.9} fill={ink}>
        {BADGE_LABEL[kind]}
      </SvgText>
      <Glyph kind={kind} ink={ink} value={value} />
    </Svg>
  );
}

function Glyph({ kind, ink, value }: { kind: BadgeKind; ink: string; value: number }) {
  if (kind === 'countries') return <Path d={SPARK_D} fill={ink} />;
  if (kind === 'daysAbroad') {
    return (
      <G>
        <Path d={SUN_ARC_D} fill="none" stroke={ink} strokeWidth={1.6} />
        {SUN_RAYS.map(([x1, y1, x2, y2]) => (
          <Line key={`${x1}-${y1}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={ink} strokeWidth={1.4} strokeLinecap="round" />
        ))}
      </G>
    );
  }
  return (
    <G>
      {CONTINENT_DOTS.map(([cx, cy], i) => (
        <Circle key={cx} cx={cx} cy={cy} r={2.1} fill={i < value ? ink : 'none'} stroke={ink} strokeWidth={0.9} />
      ))}
    </G>
  );
}
