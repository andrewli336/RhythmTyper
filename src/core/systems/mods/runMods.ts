// A run's mods the way everything describing the play reads them
// It's pure, with no settings or singletons

import { getSpeedMultiplier, normalizeMods } from '../../../../shared/scoring/odCalculations';
import type { ModRef } from '../../../../shared/types';
import type { GameplayConfig } from '../gameplay/gameplayConfig';

// A run's mods: the short names, and Custom Rate's and Custom OD's values (null when they're unchanged)
export interface RunMods {
  readonly mods: readonly ModRef[];
  readonly customRate: number | null;
  readonly customOD: number | null;
}

// The parts of a difficulty these read
interface DifficultyOD {
  overallDifficulty?: unknown;
}

// `overallDifficulty`, else null
export function mapODOf(difficulty: DifficultyOD | null | undefined): number | null {
  const od = difficulty?.overallDifficulty;
  return typeof od === 'number' && Number.isFinite(od) ? od : null;
}

// difficulty: a Custom OD that's the same as its OD counts as no change
export function runMods(
  { mods = [], customRate = null, customOD = null }: { mods?: unknown; customRate?: unknown; customOD?: unknown },
  difficulty: DifficultyOD | null = null
): RunMods {
  const rate = Number.isFinite(customRate) && customRate !== 1.0 ? customRate as number : null;
  const od = Number.isFinite(customOD) && !(difficulty && customOD === mapODOf(difficulty)) ? customOD as number : null;
  return Object.freeze({
    mods: Object.freeze(normalizeMods(mods)),
    customRate: rate,
    customOD: od,
  });
}

// The run a gameplay config plays (gameplayConfig.ts), with a replay's or a room's own values
export function configRunMods(config: GameplayConfig, difficulty: DifficultyOD | null = null): RunMods {
  return runMods({
    mods: config.mods,
    customRate: config.rateChangeEnabled ? config.customPlaybackRate : null,
    customOD: config.customOD,
  }, difficulty);
}

// Whether the run's rate isn't 1x, so its star rating isn't the nomod one
export const isRateModified = (run: RunMods): boolean => {
  return getSpeedMultiplier(run.mods) !== 1.0 || run.customRate !== null;
};
