// Runs a compiled formula on its inputs with no network or window

import { transformOD, transformNotes, transformDuration, transformTypingSections } from "../../../../shared/scoring/modTransforms";
import { buildPPScoreData } from "./ppScoreData";
import { countedNotes } from "../notes/blocks";
import type { ModRef } from '../../../../shared/types';
import type { FormulaDifficulty, FormulaMetadata, PPParams, PPScoreData } from './ppScoreData';

// A compiled formula (shared/compileFormula) or one of the bundled fallbacks
export interface StarRatingFormula {
  calculate(difficulty: FormulaDifficulty, metadata: FormulaMetadata): number;
}
export interface PPFormula {
  calculate(scoreData: PPScoreData): number;
}

export function runStarRating(formula: StarRatingFormula, difficulty: FormulaDifficulty, metadata: FormulaMetadata, mods: readonly ModRef[] = []): number {
  const transformedDifficulty = {
    ...difficulty,
    notes: transformNotes(countedNotes(difficulty.notes || []), mods),
    typingSections: transformTypingSections(difficulty.typingSections || [], mods),
    // A missing OD counts as 5, as on the server
    overallDifficulty: transformOD(typeof difficulty.overallDifficulty === "number" ? difficulty.overallDifficulty : 5, mods)
  };
  const transformedMetadata = {
    ...metadata,
    duration: transformDuration(metadata.duration || 60, mods)
  };
  return formula.calculate(transformedDifficulty, transformedMetadata);
}

// Rounded to 4 decimal places
export function runPP(formula: PPFormula, params: PPParams): number {
  return Number(formula.calculate(buildPPScoreData(params)).toFixed(4));
}
