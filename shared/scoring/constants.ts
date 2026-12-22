// Scoring constants shared by the client and the server

import type { Judgment } from '../types';

const JUDGMENT_TYPES = {
  PERFECT: 'perfect',
  GOOD: 'good',
  OK: 'ok',
  MISS: 'miss',
  CAUGHT: 'caught',
  CATCH_MISS: 'catch_miss'
} as const satisfies Record<string, Judgment>;

const SCORE_VALUES: Record<Judgment, number> = {
  perfect: 300,
  good: 100,
  ok: 50,
  miss: 0,
  caught: 100,
  catch_miss: 0
};

// Accuracy per judgment as a percentage of a Perfect, which is kept separate from the score values
const ACCURACY_WEIGHTS = {
  perfect: 100,
  good: 50,
  ok: 25,
  miss: 0
};

const COMBO_BREAKERS: readonly Judgment[] = ['miss', 'catch_miss'];

// A judgment scores its value times 1 + 0.001 per combo, with no cap, like osu!
const COMBO_MULTIPLIER_PER_COMBO = 0.001;

// A player's best plays count 0.95^i of their pp and accuracy, best first from i = 0
// playerTotals.ts spells the same weighting out in SQL
const TOP_PLAY_WEIGHT = 0.95;
const topPlayWeight = (index: number): number => Math.pow(TOP_PLAY_WEIGHT, index);

export { ACCURACY_WEIGHTS, COMBO_BREAKERS, COMBO_MULTIPLIER_PER_COMBO, JUDGMENT_TYPES, SCORE_VALUES, TOP_PLAY_WEIGHT, topPlayWeight };
