// A difficulty's length, BPM and OD label with the run's mods applied (see runMods.ts)

import { getSpeedMultiplier } from '../../../../shared/scoring/odCalculations';
import { mapODOf } from '../../../core/systems/mods/runMods';
import { effectiveOD } from '../../../core/systems/maps/moddedDifficulty';
import type { RunMods } from '../../../core/systems/mods/runMods';

// The length in seconds and the BPM as played
// A speed mod takes priority over the custom rate
export const rateAdjustedLengthAndBpm = (
  length: number, bpm: number | undefined, run: RunMods
): { length: number; bpm: number | undefined } => {
  const speed = getSpeedMultiplier(run.mods);
  const rate = speed !== 1.0 ? speed : run.customRate;
  if (rate === null) return { length, bpm };
  return { length: length / rate, bpm: bpm! * rate };
};

const MODIFIED = '#fbbf24';
const NORMAL = '#86efac';
const MISSING = '#ef4444';

// The OD label and colour, built on effectiveOD
export const odDisplay = (difficulty: Parameters<typeof effectiveOD>[0], run: RunMods): { text: string; color: string } => {
  // Custom OD is the OD you play at whatever the rate (realTimeOD), so show it as it was set
  if (run.customOD !== null) return { text: `OD: ${run.customOD.toFixed(1)}*`, color: MODIFIED };
  const baseOD = mapODOf(difficulty);
  if (baseOD === null) return { text: 'OD: ???', color: MISSING };

  const od = effectiveOD(difficulty, run)!;
  return od !== baseOD
    ? { text: `OD: ${od.toFixed(2)}*`, color: MODIFIED }
    : { text: `OD: ${baseOD.toFixed(1)}`, color: NORMAL };
};
