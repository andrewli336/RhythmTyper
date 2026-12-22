// Compiles formulas and builds their input
// It never touches the database, so the worker threads can load it
import {
  fixedOD as fixedODInput, notesToSeconds, transformDuration, transformNotes, transformNotesWithRate,
  transformOD, transformODWithRate, transformTypingSections, transformTypingSectionsWithRate,
  typingSectionsToSeconds,
} from "../../../shared/scoring/modTransforms";
import { countedNotes } from "../../../shared/blocks";
import { countJudgments } from "../../../shared/noteKinds";
import type { FileNote, Judgments, ModRef, Note, TypingSection } from "../../../shared/types";

import { compileFormula } from "../../../shared/compileFormula";

export type FormulaKind = "pp" | "star";

export type Calculate = (data: unknown) => number;

// `notes` is in ms, or seconds when `inSeconds` is set
export interface PPInputSource {
  notes?: (FileNote | Note)[] | null;
  typingSections?: TypingSection[] | null;
  overallDifficulty: number;
  accuracy: number;
  judgments: Judgments;
  mods: readonly ModRef[];
  rate?: number | null;
  inSeconds?: boolean;
  fixedOD?: number | null;
}

// The stored difficulty, in ms
export interface StarInputSource {
  difficulty: { notes?: FileNote[] | null; overallDifficulty: number; typingSections?: TypingSection[] | null };
  metadata?: { duration?: number | null } | null;
  mods?: readonly ModRef[];
}

// The stored difficulty is in ms but the shared mod transforms work in seconds
// Convert first and never mix it into the rate math, or star ratings come out 1000x off
const storedNotesForMods = (notes: readonly FileNote[], mods: readonly ModRef[]): Note[] =>
  transformNotes(notesToSeconds(notes), mods);
const storedSectionsForMods = (sections: Partial<TypingSection>[], mods: readonly ModRef[]): TypingSection[] =>
  transformTypingSections(typingSectionsToSeconds(sections), mods);

// For a difficulty already in seconds, as unranked-mod plays are
// Converting to ms and back would change the numbers slightly
// A custom rate wins over the speed mods
function secondsDifficultyForMods(
  { notes, typingSections, overallDifficulty }: { notes: Note[]; typingSections?: TypingSection[] | null; overallDifficulty: number },
  mods: readonly ModRef[], rate: number | null,
): { notes: Note[]; typingSections: TypingSection[]; overallDifficulty: number } {
  if (typeof rate === "number" && rate !== 1.0) {
    return {
      notes: transformNotesWithRate(notes, rate),
      typingSections: transformTypingSectionsWithRate(typingSections || [], rate),
      overallDifficulty: transformODWithRate(overallDifficulty, rate),
    };
  }
  return {
    notes: transformNotes(notes, mods),
    typingSections: transformTypingSections(typingSections || [], mods),
    overallDifficulty: transformOD(overallDifficulty, mods),
  };
}

function compilePP(code: string): Calculate {
  return compileFormula<Calculate>(code, "PP").calculate;
}

// Unlike pp, a star formula with no `calculate` fails when it runs, not when it loads
function compileStar(code: string): Calculate {
  const func = new Function("data", `${code}\nreturn calculate(data);`) as Calculate;
  return (data) => func(data);
}

// `inSeconds` means an unranked-mod play that the replay bundle rebuilt, maybe with a `rate`
// Everything else passes the stored difficulty in ms
function ppInput({ notes: allNotes, typingSections, overallDifficulty, accuracy, judgments, mods, rate = null, inSeconds = false, fixedOD = null }: PPInputSource) {
  // To the formula, a block is one note, not a chord
  const notes = countedNotes(allNotes || []);
  const transformed = inSeconds
    ? secondsDifficultyForMods({ notes: notes as Note[], typingSections, overallDifficulty }, mods, rate)
    : {
      notes: storedNotesForMods(notes as FileNote[], mods),
      typingSections: storedSectionsForMods(typingSections || [], mods),
      overallDifficulty: transformOD(overallDifficulty, mods),
    };
  // Custom OD is the OD the play actually used, so no rate or speed mod changes it
  if (typeof fixedOD === "number") transformed.overallDifficulty = fixedODInput(fixedOD);
  const transformedNotes = transformed.notes;
  const transformedTypingSections = transformed.typingSections;

  // The same count as the client's pp input and the submit check
  const totalJudgments = countJudgments(transformedNotes, transformedTypingSections);

  return {
    accuracy, overallDifficulty: transformed.overallDifficulty, notes: transformedNotes,
    noteCount: totalJudgments, judgments, judgmentCounts: judgments, mods,
    typingSections: transformedTypingSections
  };
}

function starInput({ difficulty, metadata, mods = [] }: StarInputSource) {
  return {
    notes: storedNotesForMods(countedNotes(difficulty.notes || []), mods),
    overallDifficulty: transformOD(difficulty.overallDifficulty, mods),
    duration: transformDuration((metadata && metadata.duration) || 60, mods),
    mods,
    typingSections: storedSectionsForMods(difficulty.typingSections || [], mods),
  };
}

const COMPILE: Record<FormulaKind, (code: string) => Calculate> = { pp: compilePP, star: compileStar };
const INPUT = { pp: ppInput, star: starInput } as const;

export { COMPILE, INPUT };
