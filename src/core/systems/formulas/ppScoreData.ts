// The one place pp params become a formula's calculate() input, so calculatePP and the live
// worker can't disagree
// It's pure, so it runs in a worker and under vitest

import {
  fixedOD as fixedODInput, transformOD, transformNotes, transformDuration, transformTypingSections,
  transformODWithRate, transformNotesWithRate, transformDurationWithRate, transformTypingSectionsWithRate,
} from "../../../../shared/scoring/modTransforms";
import { countedNotes } from "../notes/blocks";
import { countJudgments } from "../../../../shared/noteKinds";
import type { Judgments, ModRef, Note, TypingSection } from '../../../../shared/types';

// The parts of a difficulty the formulas read, in seconds (an old file may lack an OD)
export interface FormulaDifficulty {
  notes: Note[];
  typingSections: TypingSection[];
  overallDifficulty?: number;
}

// Seconds
export interface FormulaMetadata {
  duration?: number;
}

// accuracy is 0-100, rate is Custom Rate's and fixedOD is Custom OD's
export interface PPParams {
  difficulty: FormulaDifficulty;
  metadata: FormulaMetadata;
  accuracy: number;
  judgments?: Partial<Judgments>;
  mods?: readonly ModRef[];
  rate?: number | null;
  fixedOD?: number | null;
}

// What a pp formula's calculate() gets, which MUST MATCH THE SERVER
export interface PPScoreData {
  accuracy: number;
  overallDifficulty: number;
  notes: Note[];
  noteCount: number;
  duration: number;
  judgments: Partial<Judgments>;
  judgmentCounts: Partial<Judgments>;
  mods: readonly ModRef[];
  typingSections: TypingSection[];
}

// `rate` overrides the speed mods' transform, and `fixedOD` is the OD as played, which neither changes
export function buildPPScoreData({ difficulty, metadata, accuracy, judgments = {}, mods = [], rate = null, fixedOD = null }: PPParams): PPScoreData {
  const custom = typeof rate === 'number' && rate !== 1.0;
  const transformedOD = typeof fixedOD === 'number' ? fixedODInput(fixedOD) : custom
    ? transformODWithRate(difficulty.overallDifficulty as number, rate)
    : transformOD(difficulty.overallDifficulty as number, mods);
  // To the formula a block is one note, not a chord
  const notes = countedNotes(difficulty.notes || []);
  const transformedNotes = custom
    ? transformNotesWithRate(notes, rate)
    : transformNotes(notes, mods);
  const transformedTypingSections = custom
    ? transformTypingSectionsWithRate(difficulty.typingSections || [], rate)
    : transformTypingSections(difficulty.typingSections || [], mods);
  const transformedDuration = custom
    ? transformDurationWithRate(metadata.duration || 60, rate)
    : transformDuration(metadata.duration || 60, mods);

  // The same count the server's formula input uses (noteKinds.countJudgments)
  const totalJudgments = countJudgments(transformedNotes, transformedTypingSections);

  // MUST MATCH THE SERVER
  return {
    accuracy: accuracy, overallDifficulty: transformedOD, notes: transformedNotes,
    noteCount: totalJudgments, duration: transformedDuration, judgments: judgments,
    judgmentCounts: judgments, mods: mods, typingSections: transformedTypingSections
  };
}

// The part of a difficulty judged so far, for pp "if the map ended here"
// It's cut by judgments, not the clock, which can lag and drop the last objects
// Times are in map-timeline seconds, and the rate applies after
export function difficultyPrefix<D extends Partial<FormulaDifficulty>>(difficulty: D, noteCutoff: number, sectionCutoff: number = noteCutoff): D & Pick<FormulaDifficulty, 'notes' | 'typingSections'> {
  return {
    ...difficulty,
    notes: (difficulty.notes || []).filter(n => (n.startTime ?? 0) <= noteCutoff),
    typingSections: (difficulty.typingSections || []).filter(s => s.startTime <= sectionCutoff),
  };
}
