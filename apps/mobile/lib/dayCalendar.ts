/**
 * Lays a day's plans out on an hour grid: one block per timed plan (side by side when they overlap)
 * and the open stretches between them. Pure, in minutes from local midnight, so node can test it.
 */
import type { Stop } from './tripPhase';

export type CalendarBlock = { stop: Stop; start: number; end: number; lane: number; lanes: number };
export type CalendarOpening = { start: number; end: number };
export type DayLayout = {
  /** First and last minute shown, on whole hours. */
  from: number;
  to: number;
  blocks: CalendarBlock[];
  untimed: Stop[];
  openings: CalendarOpening[];
};

const DAY = 1440;
const OPENS = 9 * 60;
const CLOSES = 22 * 60;
const GRID_END = 23 * 60;
/** With no end time a plan takes two hours, or until the next one, as in the "right now" card. */
const ASSUMED = 120;
const SHORTEST = 30;
const WORTH_FILLING = 120;

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** `nowMinutes` is the local time when this day is today; `past` when it is already over. */
export function dayLayout(stops: Stop[], { nowMinutes = null, past = false }: { nowMinutes?: number | null; past?: boolean } = {}): DayLayout {
  const timed = stops.filter((s) => s.time).sort((a, b) => a.time.localeCompare(b.time));
  const spans = timed.map((stop, index) => {
    const start = minutesOf(stop.time);
    const following = timed[index + 1] ? minutesOf(timed[index + 1].time) : Infinity;
    const end = stop.endTime ? minutesOf(stop.endTime) : Math.min(start + ASSUMED, following > start ? following : Infinity);
    // An end "before" the start is the next day (a night flight): it runs to midnight here.
    return { stop, start, end: Math.min(DAY, Math.max(start + SHORTEST, end <= start ? DAY : end)) };
  });

  const blocks: CalendarBlock[] = [];
  let group: CalendarBlock[] = [];
  let groupEnd = -1;
  const close = () => {
    const lanes = Math.max(0, ...group.map((b) => b.lane + 1));
    for (const block of group) block.lanes = lanes;
    blocks.push(...group);
    group = [];
  };
  for (const span of spans) {
    if (span.start >= groupEnd) close();
    let lane = 0;
    while (group.some((b) => b.lane === lane && b.end > span.start)) lane += 1;
    group.push({ ...span, lane, lanes: 1 });
    groupEnd = Math.max(groupEnd, span.end);
  }
  close();

  const openings: CalendarOpening[] = [];
  if (!past) {
    let cursor = Math.max(OPENS, nowMinutes == null ? 0 : Math.ceil(nowMinutes / 30) * 30);
    for (const block of [...blocks, { start: CLOSES, end: CLOSES }]) {
      const end = Math.min(block.start, CLOSES);
      if (end - cursor >= WORTH_FILLING) openings.push({ start: cursor, end });
      cursor = Math.max(cursor, block.end);
    }
  }

  const from = Math.min(OPENS, ...blocks.map((b) => Math.floor(b.start / 60) * 60));
  const to = Math.max(GRID_END, ...blocks.map((b) => Math.min(DAY, Math.ceil(b.end / 60) * 60)));
  return { from, to, blocks, untimed: stops.filter((s) => !s.time), openings };
}

export const openingLabel = ({ start, end }: CalendarOpening) => {
  const hours = Math.round((end - start) / 30) / 2;
  return `Open · ${hours} h`;
};
