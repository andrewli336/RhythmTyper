// What a run's mods do to a difficulty's numbers

import { transformOD, transformODWithRate } from '../../../../shared/scoring/modTransforms';
import { speedModsOf } from '../../../../shared/scoring/odCalculations';
import { mapODOf } from '../mods/runMods';
import type { RunMods } from '../mods/runMods';
import type { DifficultyRatings } from './difficultyRatings';

// The OD as played, or null
// A custom OD ignores the rate, since it sets the real-time windows, and pp takes it unchanged too
export const effectiveOD = (difficulty: DifficultyRatings | null | undefined, run: RunMods): number | null => {
  if (run.customOD !== null) return run.customOD;
  const baseOD = mapODOf(difficulty);
  if (baseOD === null) return null;

  const { fast, slow } = speedModsOf(run.mods);
  if (fast && difficulty!.overallDifficultyNC !== undefined) return difficulty!.overallDifficultyNC;
  if (slow && difficulty!.overallDifficultyHT !== undefined) return difficulty!.overallDifficultyHT;
  if (run.customRate !== null) return transformODWithRate(baseOD, run.customRate);
  // The way the server worked it out (submitMap stores transformOD of NC/HT), clamps and all
  return transformOD(baseOD, run.mods);
};
