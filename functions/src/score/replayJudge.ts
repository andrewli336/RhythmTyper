// Judges a replay again with the client's own judging code, bundled to run without a screen
// Never copy a judging rule here, change it in the client module
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getSpeedMultiplier } from "../../../shared/scoring/odCalculations";
import { customFeatures } from "../../../shared/noteKinds";
import type { FileNote, Judgments, ModRef, Note, TypingSection } from "../../../shared/types";
import type { ReplayInput } from "./replayValidation";

const BUNDLE_PATH = path.join(__dirname, "..", "..", "build", "headlessReplay.cjs");

// The difficulty in the judge's units (seconds), the way toJudgeDifficulty builds it
interface JudgeDifficulty {
  notes: Note[];
  typingSections: TypingSection[];
  overallDifficulty: number;
  customKeysEnabled: boolean;
  numberRowEnabled: boolean;
  spacebarEnabled: boolean;
}

// What judgeReplay returns (ReplayJudgment in the client's core/systems/replays/headlessReplay)
export interface ReplayJudgment {
  judgments: Required<{ [K in keyof Judgments]: number }>;
  score: number;
  maxCombo: number;
  accuracy: number;
  everFailed: boolean;
}

// What playedDifficulty returns (PPInputs in the client's formulas/ppInputs)
interface PlayedDifficulty {
  difficulty: { notes: Note[]; overallDifficulty?: number; typingSections: TypingSection[] };
  mods: string[];
  rate: number | null;
  fixedOD: number | null;
}

// The bundle is built outside this package's types, so the shapes we read are written out here
interface HeadlessJudge {
  judgeReplay(options: {
    difficulty: JudgeDifficulty;
    inputs: readonly ReplayInput[] | null | undefined;
    mods?: readonly string[] | null;
    releaseOffset?: number;
    playbackRate?: number;
  }): ReplayJudgment;
  notesToSeconds(notes: readonly FileNote[]): Note[];
  typingSectionsToSeconds(typingSections: readonly Partial<TypingSection>[]): TypingSection[];
  playedDifficulty(options: { difficulty: JudgeDifficulty; mods: readonly ModRef[] | null | undefined; modSettings?: object | null }): PlayedDifficulty;
}

interface LoadedJudge {
  judge: HeadlessJudge;
  version: string;
}

// A stored difficulty (in ms), as it sits in a difficulties row
export interface StoredDifficulty {
  notes?: FileNote[] | null;
  typingSections?: unknown[] | null;
  overallDifficulty: number;
}

let loaded: LoadedJudge | null | undefined;
// The bundled judge and a short hash of it (its version), or null if it isn't built
function loadJudge(): LoadedJudge | null {
  if (loaded !== undefined) return loaded;
  try {
    const version = crypto.createHash("sha256").update(fs.readFileSync(BUNDLE_PATH)).digest("hex").slice(0, 12);
    // The path is only known at run time, so this is a CommonJS require, not an import
    loaded = { judge: require(BUNDLE_PATH) as HeadlessJudge, version };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    loaded = null;
  }
  return loaded;
}

// Turns a difficulties row (ms) into the difficulty in the judge's units (seconds)
function toJudgeDifficulty(judge: HeadlessJudge, { notes, typingSections, overallDifficulty }: StoredDifficulty): JudgeDifficulty {
  const seconds = judge.notesToSeconds(notes || []);
  // Uses the upload's rule, which reads every key of a burst
  // Otherwise a burst's number row or spacebar key would count on the client but be dropped here
  const features = customFeatures(seconds);
  return {
    notes: seconds,
    typingSections: judge.typingSectionsToSeconds(
      (typingSections || []).filter((t): t is Partial<TypingSection> => !!t && typeof t === "object")),
    overallDifficulty,
    // The server doesn't store this, and the validated difficulty only has keys it allowed anyway
    customKeysEnabled: true,
    numberRowEnabled: features.numberRow,
    spacebarEnabled: features.spacebar,
  };
}

// What a replay worker job holds
export interface StoredReplayJob extends StoredDifficulty {
  mods: string[];
  inputs: readonly ReplayInput[] | null | undefined;
  releaseOffset?: unknown;
}

// Notes, typing sections and input timestamps are in ms
function judgeStoredReplay(judge: HeadlessJudge, { notes, typingSections, overallDifficulty, mods, inputs, releaseOffset }: StoredReplayJob): ReplayJudgment {
  return judge.judgeReplay({
    difficulty: toJudgeDifficulty(judge, { notes, typingSections, overallDifficulty }),
    inputs,
    mods,
    releaseOffset: Number(releaseOffset) || 0,
    playbackRate: getSpeedMultiplier(mods),
  });
}

export { loadJudge, judgeStoredReplay, toJudgeDifficulty };
