// Sanity checks on a submitted score that don't need the replay

import { calculateScore, calculateAccuracy } from "../../../shared/scoring/scoringCore";
import {
  getModMultiplier, resolveMod, SPEED_UP_MODS, SLOW_DOWN_MODS, MOD_SETTING_RANGES,
} from "../../../shared/scoring/odCalculations";

import { mineCount } from "../../../shared/blocks";
import { countJudgments } from "../../../shared/noteKinds";
import type { FileNote, Judgment, Judgments, ModRef, ModSettings, TypingSection } from "../../../shared/types";
import { CORE_KEYS, CATCH_KEYS, JUDGMENT_KEYS } from "../db/judgments";
import { httpError } from "../http/appError";

// A play's judgment counts, as rebuilt by parseSubmittedScore
type JudgmentCounts = Partial<Record<Judgment, number>>;

// The difficulty we check a play against (notes are in the file's ms)
interface CheckedDifficulty {
  notes?: FileNote[] | null;
  typingSections?: TypingSection[] | null;
  starRating?: number | null;
}

interface ScoreCheck {
  isValid: boolean;
  errors: string[];
  maxPossibleScore: number;
  maxPossibleCombo: number;
  totalNotes: number;
}

export type { ModSettings };

export interface ParsedScore {
  score: number;
  maxCombo: number;
  judgments: Judgments;
  accuracy: number;
}

const SPEED_MODS = [...SPEED_UP_MODS, ...SLOW_DOWN_MODS];

function performSimpleValidation(
  scoreData: { score: number; maxCombo: number; judgmentCounts?: JudgmentCounts | null },
  difficultyData: CheckedDifficulty, mods: readonly string[] = [],
): ScoreCheck {
  // parseSubmittedScore already made these non-negative integers, so only the ceilings are left
  const { score, maxCombo, judgmentCounts } = scoreData;

  const errors: string[] = [];

  const scoreModMultiplier = getModMultiplier(mods);

  const totalNotes = calculateTotalNotes(difficultyData);
  const maxPossibleCombo = totalNotes;

  const baseMaxScore = calculateMaxScore(totalNotes);
  // Round the same way the client does
  const maxPossibleScore = Math.round(baseMaxScore * scoreModMultiplier);

  if (score > maxPossibleScore) {
    errors.push(`Score ${score} exceeds maximum possible ${maxPossibleScore}`);
  }

  if (maxCombo > maxPossibleCombo) {
    errors.push(`Combo ${maxCombo} exceeds total notes ${maxPossibleCombo}`);
  }

  if (judgmentCounts) {
    const submittedTotal = JUDGMENT_KEYS.reduce((sum, key) => sum + (judgmentCounts[key] || 0), 0);
    // Only enforce this when totalNotes came from real note data, not the fallback estimate
    const hasRealNoteData = (difficultyData.notes && Array.isArray(difficultyData.notes)) ||
                            (difficultyData.typingSections && Array.isArray(difficultyData.typingSections));
    // Each pressed mine adds a miss on top, so the total can exceed the difficulty's by the mine count
    const mines = mineCount(difficultyData.notes);
    const extra = submittedTotal - totalNotes;
    if (hasRealNoteData && (extra < 0 || extra > mines || extra > (judgmentCounts.miss || 0))) {
      errors.push(mines
        ? `Judgment count ${submittedTotal} does not fit expected ${totalNotes} plus up to ${mines} mine misses`
        : `Judgment count ${submittedTotal} does not match expected ${totalNotes}`);
    }

    // Otherwise a play that missed half the notes could claim a near-SS score
    const comboHits = comboJudgments(judgmentCounts);
    if (maxCombo > comboHits) {
      errors.push(`Combo ${maxCombo} exceeds the ${comboHits} judgments that build one`);
    }
    // maxScoreForJudgments takes time in proportion to the counts the client sent
    // So it only runs once those counts are known to fit the difficulty
    if (submittedTotal <= totalNotes + mines) {
      const maxForJudgments = Math.round(
        maxScoreForJudgments(judgmentCounts, maxCombo) * scoreModMultiplier);
      if (score > maxForJudgments) {
        errors.push(`Score ${score} exceeds ${maxForJudgments}, the most these judgments can earn`);
      }
    }
  }

  const isValid = errors.length === 0;

  return {
    isValid, errors, maxPossibleScore, maxPossibleCombo, totalNotes
  };
}

function calculateTotalNotes(difficultyData: CheckedDifficulty): number {
  // Counted from the notes, because a stored noteCount doesn't count holds as 2 judgments
  let total = countJudgments(
    Array.isArray(difficultyData.notes) ? difficultyData.notes : [], difficultyData.typingSections);

  if (total === 0) {
    // No note data, so make a rough guess from the star rating
    const starRating = difficultyData.starRating || 5;
    total = Math.floor(100 + starRating * 50);
  }

  return total;
}

function calculateMaxScore(totalNotes: number): number {
  // An all-perfect run, scored note by note with the same shared calculateScore as the client
  let totalScore = 0;
  for (let i = 0; i < totalNotes; i++) {
    totalScore += calculateScore('perfect', i);
  }
  return totalScore;
}

// Judgments that score and add to the combo, unlike miss and catch_miss, which reset it
const COMBO_KINDS = ["perfect", "good", "ok", "caught"] as const;

const comboJudgments = (counts: JudgmentCounts): number =>
  COMBO_KINDS.reduce((sum, kind) => sum + (counts[kind] || 0), 0);

// The most raw score these judgments and max combo could earn, plus n for rounding
// It takes time in proportion to the client's counts, so the caller caps them by the difficulty first
function maxScoreForJudgments(counts: JudgmentCounts, maxCombo: number): number {
  const n = comboJudgments(counts);
  if (n === 0 || maxCombo <= 0) return 0;
  const kinds = COMBO_KINDS
    .filter((kind) => counts[kind]! > 0)
    .sort((a, b) => calculateScore(b, 0) - calculateScore(a, 0));
  const fullStreaks = Math.floor(n / maxCombo);
  const remainder = n % maxCombo;
  let total = n;
  let k = 0;
  let left = counts[kinds[0]]!;
  for (let combo = Math.min(maxCombo, n) - 1; combo >= 0; combo--) {
    for (let times = fullStreaks + (combo < remainder ? 1 : 0); times > 0; times--) {
      while (left === 0) left = counts[kinds[++k]]!;
      total += calculateScore(kinds[k], combo);
      left--;
    }
  }
  return total;
}

const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

// Rebuilds judgments from known keys and works out accuracy itself, because the
// client's accuracy would feed pp, grade and player_stats
function parseSubmittedScore({ score, maxCombo, judgments: rawJudgments }: { score?: unknown; maxCombo?: unknown; judgments?: unknown }): ParsedScore {
  const errors: string[] = [];
  const judgments = rawJudgments as Record<string, unknown>;
  if (!isCount(score)) errors.push(`score ${score}`);
  if (!isCount(maxCombo)) errors.push(`maxCombo ${maxCombo}`);
  if (!judgments || typeof judgments !== "object" || Array.isArray(judgments)) {
    errors.push("judgments missing");
  }
  const clean: Record<string, unknown> = {};
  if (!errors.length) {
    for (const key of CORE_KEYS) {
      const v = judgments[key] ?? 0;
      if (!isCount(v)) errors.push(`judgments.${key} ${v}`);
      clean[key] = v;
    }
    // Missing catch keys mean a play from before catches existed, stored as NULL
    for (const key of CATCH_KEYS) {
      if (judgments[key] === undefined || judgments[key] === null) continue;
      if (!isCount(judgments[key])) errors.push(`judgments.${key} ${judgments[key]}`);
      clean[key] = judgments[key];
    }
    if (!errors.length && Object.values(clean).every((n) => n === 0)) {
      errors.push("no judgments");
    }
  }
  if (errors.length) {
    console.warn({ refused: "invalid score submission", errors });
    throw httpError(400, "Invalid score submission");
  }
  const counts = clean as unknown as Judgments;
  return { score: score as number, maxCombo: maxCombo as number, judgments: counts, accuracy: calculateAccuracy(counts) };
}

// Puts mods in standard form, refusing repeats because the ceilings multiply once per entry
function parseSubmittedMods(rawMods: unknown): string[] {
  if (rawMods === undefined || rawMods === null) return [];
  const errors: string[] = [];
  const mods: string[] = [];
  if (!Array.isArray(rawMods)) {
    errors.push("mods not a list");
  } else {
    for (const raw of rawMods) {
      if (!raw) continue;
      const mod = resolveMod(raw);
      if (!mod) errors.push(`unknown mod ${JSON.stringify(raw)}`);
      else if (mod === "AT") errors.push("autoplay");
      else if (mods.includes(mod)) errors.push(`repeated mod ${mod}`);
      else mods.push(mod);
    }
    // A custom rate replaces the rate from Double Time or Half Time, so it counts as a speed mod too
    const speedMods = mods.filter((m) => SPEED_MODS.includes(m) || m === "CR");
    if (speedMods.length > 1) errors.push(`speed mods ${speedMods.join("+")}`);
  }
  if (errors.length) {
    console.warn({ refused: "invalid score submission", errors });
    throw httpError(400, "Invalid score submission");
  }
  return mods;
}

const MAX_SEED = 0xffffffff;

// Checks only the values `mods` uses, and returns null when no mod has one
function parseModSettings(raw: unknown, mods: readonly string[]): ModSettings | null {
  const src = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const out: ModSettings = {};
  const errors: string[] = [];
  const inRange = (key: "rate" | "od") => {
    const v = src[key];
    const { min, max } = MOD_SETTING_RANGES[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) {
      errors.push(`modSettings.${key} ${JSON.stringify(v)}`);
    } else {
      out[key] = v;
    }
  };
  if (mods.includes("CR")) {
    inRange("rate");
    out.preservePitch = src.preservePitch === true;
  }
  if (mods.includes("CO")) inRange("od");
  if (mods.includes("RD")) {
    if (!Number.isInteger(src.seed) || (src.seed as number) < 0 || (src.seed as number) > MAX_SEED) {
      errors.push(`modSettings.seed ${JSON.stringify(src.seed)}`);
    } else {
      out.seed = src.seed as number;
    }
  }
  if (errors.length) {
    console.warn({ refused: "invalid score submission", errors });
    throw httpError(400, "Invalid score submission");
  }
  return Object.keys(out).length ? out : null;
}

// Kept generous so a client that counts a map a little differently is never refused
function exceedsUnboardedCeiling(score: number, difficultyData: CheckedDifficulty, mods: readonly string[] = []): boolean {
  const totalNotes = calculateTotalNotes(difficultyData);
  const ceiling = Math.round(calculateMaxScore(2 * totalNotes + 100) * getModMultiplier(mods));
  return score > ceiling;
}

// Whether a play's pp is set to 0 by its mods
// failed is null for a play from before the failed column existed, and it keeps its pp
function modZeroesPP(mods: readonly ModRef[], judgments: Partial<Judgments>, failed: boolean | null): boolean {
  if (failed === null) return false;
  if (mods.includes("NF") && failed) return true;
  if (mods.includes("SD") && (judgments.miss || 0) > 0 && !failed) return true;
  const imperfect = (judgments.good || 0) + (judgments.ok || 0) + (judgments.miss || 0);
  return mods.includes("PF") && imperfect > 0 && !failed;
}

export {
  performSimpleValidation, parseSubmittedScore, parseSubmittedMods, parseModSettings,
  exceedsUnboardedCeiling, modZeroesPP
};