/** Milestone badge fixtures (spec 19) for the share card lab. */
import type { MilestoneData } from './types';

export const countriesSilver: MilestoneData = { kind: 'countries', tier: 'silver', value: 25, nextTarget: 50, earnedMonth: 'April 2026', earnedPlace: 'Japan', tiersEarned: ['bronze', 'silver'] };
export const continentsSilver: MilestoneData = { kind: 'continents', tier: 'silver', value: 4, nextTarget: 6, earnedMonth: 'April 2026', earnedPlace: 'Asia', tiersEarned: ['bronze', 'silver'] };
export const daysGold: MilestoneData = { kind: 'daysAbroad', tier: 'gold', value: 500, nextTarget: null, earnedMonth: 'April 2026', earnedPlace: 'Kyoto', tiersEarned: ['bronze', 'silver', 'gold'] };

export const MILESTONE_FIXTURES: { title: string; data: MilestoneData }[] = [
  { title: 'countriesSilver', data: countriesSilver },
  { title: 'continentsSilver', data: continentsSilver },
  { title: 'daysGold', data: daysGold },
];
