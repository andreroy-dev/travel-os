import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  badgeNumberSize, crossedTarget, greyscale, headlineMeta, ladderSteps, headlineNumberSize, ladderFooter, ladderTitle, metalFor, progressToNext, shareLabel,
  tierProgress, toGoLine, unlockedLine,
} from './milestones.ts';

const countriesSilver = { kind: 'countries', tier: 'silver', value: 25, nextTarget: 50, earnedMonth: 'April 2026', earnedPlace: 'Japan', tiersEarned: ['bronze', 'silver'] };
const continentsSilver = { kind: 'continents', tier: 'silver', value: 4, nextTarget: 6, earnedMonth: 'April 2026', earnedPlace: 'Asia', tiersEarned: ['bronze', 'silver'] };
const daysGold = { kind: 'daysAbroad', tier: 'gold', value: 500, nextTarget: null, earnedMonth: 'April 2026', earnedPlace: 'Kyoto', tiersEarned: ['bronze', 'silver', 'gold'] };

test('tiers are inclusive at 10/25/50, 100/250/500 and 2/4/6', () => {
  assert.deepEqual(tierProgress('countries', 9), { tier: null, tiersEarned: [], nextTarget: 10 });
  assert.deepEqual(tierProgress('countries', 10), { tier: 'bronze', tiersEarned: ['bronze'], nextTarget: 25 });
  assert.equal(tierProgress('countries', 49).tier, 'silver');
  assert.deepEqual(tierProgress('countries', 50), { tier: 'gold', tiersEarned: ['bronze', 'silver', 'gold'], nextTarget: null });
  assert.equal(tierProgress('daysAbroad', 99).tier, null);
  assert.equal(tierProgress('daysAbroad', 250).tier, 'silver');
  assert.equal(tierProgress('daysAbroad', 500).nextTarget, null);
  assert.equal(tierProgress('continents', 1).tier, null);
  assert.equal(tierProgress('continents', 2).tier, 'bronze');
  assert.equal(tierProgress('continents', 4).nextTarget, 6);
  assert.equal(tierProgress('continents', 7).tier, 'gold');
});

test('badge number size steps down by digit count', () => {
  assert.deepEqual([4, 25, 500, 1200].map(badgeNumberSize), [23, 21, 17, 14]);
  assert.equal(headlineNumberSize(500, 560), 560);
  assert.equal(headlineNumberSize(1200, 560), 420);
});

test('medal copy and progress', () => {
  assert.equal(unlockedLine(countriesSilver), 'Silver · unlocked in Japan, April 2026');
  assert.equal(toGoLine(countriesSilver), '25 more for Gold');
  assert.equal(toGoLine(daysGold), 'Highest tier');
  assert.equal(progressToNext(countriesSilver), 0.5);
  assert.equal(progressToNext({ ...countriesSilver, value: 30 }), 0.6);
  assert.equal(progressToNext(daysGold), 1);
  assert.equal(shareLabel(countriesSilver), '25 countries · Silver');
});

test('ladder copy', () => {
  assert.equal(ladderTitle(continentsSilver), 'Asia makes it four continents');
  assert.equal(ladderTitle(countriesSilver), 'Japan makes it 25 countries');
  assert.equal(ladderTitle(daysGold), '500 days abroad');
  assert.equal(ladderFooter(continentsSilver), 'Two to go: Gold at 6 continents');
  assert.equal(ladderFooter(countriesSilver), '25 to go: Gold at 50 countries');
  assert.equal(ladderFooter(daysGold), 'Every tier earned');
});

test('locked badges use greyscale metals', () => {
  assert.equal(greyscale('#FFFFFF'), '#FFFFFF');
  assert.equal(greyscale('#000000'), '#000000');
  assert.deepEqual(metalFor('gold'), { light: '#F6D37A', mid: '#C8972F', ink: '#6B4A0E' });
  const g = metalFor('bronze', true);
  for (const c of Object.values(g)) assert.match(c, /^#([0-9A-F]{2})\1\1$/);
});

test('headline meta and ladder steps', () => {
  assert.equal(crossedTarget(daysGold), 500);
  assert.equal(crossedTarget(countriesSilver), 25);
  assert.deepEqual(headlineMeta(daysGold), ['Gold · April 2026', 'Day 500 was in Kyoto.']);
  assert.deepEqual(headlineMeta(countriesSilver), ['Silver · April 2026', 'Country 25 was Japan.']);
  assert.deepEqual(headlineMeta(continentsSilver), ['Silver · April 2026', 'Asia made it four.']);
  assert.deepEqual(ladderSteps(continentsSilver).map((s) => [s.tier, s.value, s.state, s.label]), [
    ['bronze', 2, 'earned', 'Bronze · 2'], ['silver', 4, 'new', 'Silver · 4 · New'], ['gold', 6, 'locked', 'Gold · 6'],
  ]);
  assert.deepEqual(ladderSteps(daysGold).map((s) => s.state), ['earned', 'earned', 'new']);
  assert.deepEqual(ladderSteps({ kind: 'countries', tier: 'bronze', value: 12 }).map((s) => [s.tier, s.state]), [['bronze', 'new'], ['silver', 'locked']]);
});

test('medal progress is the value over the next target, never 0 at a tier threshold', () => {
  // Design 5.1: 25 countries (silver) toward gold at 50 draws the bar at 50%.
  assert.equal(progressToNext({ kind: 'countries', value: 25, nextTarget: 50, tiersEarned: ['bronze', 'silver'] }), 0.5);
  assert.equal(progressToNext({ kind: 'countries', value: 10, nextTarget: 25, tiersEarned: ['bronze'] }), 0.4);
  assert.equal(progressToNext({ kind: 'continents', value: 4, nextTarget: 6, tiersEarned: ['bronze', 'silver'] }), 4 / 6);
  assert.equal(progressToNext({ kind: 'daysAbroad', value: 250, nextTarget: 500, tiersEarned: ['bronze', 'silver'] }), 0.5);
  assert.ok(progressToNext({ kind: 'countries', value: 25, nextTarget: 50, tiersEarned: ['bronze', 'silver'] }) > 0);
  assert.equal(progressToNext({ kind: 'countries', value: 60, nextTarget: 50, tiersEarned: [] }), 1);
  assert.equal(progressToNext({ kind: 'daysAbroad', value: 500, nextTarget: null, tiersEarned: ['bronze', 'silver', 'gold'] }), 1);
});
