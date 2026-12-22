// Judges replays again with the game's own judging code
// A ranked play is judged before it's stored, and the judge's result becomes the play
// Loved and qualified plays are only checked after they're stored
// One worker thread does both, so the formula workers keep the second core
import fs from "fs";
import path from "path";
import { pool } from "../db/pool";
import { createWorkerPool } from "../workerPool";
import { JUDGMENT_KEYS, CATCH_KEYS } from "../db/judgments";
import { calculateAccuracy } from "../../../shared/scoring/scoringCore";
import type { Judgment, Judgments } from "../../../shared/types";
import type { ParsedScore } from "./scoreValidation";
import type { ReplayData } from "./replayValidation";
import type { ReplayJudgment, StoredDifficulty, StoredReplayJob } from "./replayJudge";

type WorkerJudgment = ReplayJudgment & { version: string; durationMs: number };

type Counts = Partial<Record<Judgment, number | null>>;

// A replay_checks row, minus the score id
export interface ReplayCheckRow {
  status: "match" | "mismatch" | "timeout" | "error" | "skipped";
  judgeVersion?: string;
  clientVersion?: string | number | null;
  countDiff?: number;
  judged?: Record<string, number | boolean>;
  durationMs?: number;
  replayKey?: string | null;
  error?: string;
}

// A replay to check against the play that was submitted with it
interface ReplayCheckParams {
  difficulty: StoredDifficulty;
  mods: string[];
  replayData: ReplayData;
  submitted: { judgments: Counts; maxCombo: number; score: number };
  clientVersion?: string | number | null;
  replayId?: string | null;
}

class ReplayCheckError extends Error {}

const BUNDLE_PATH = path.join(__dirname, "..", "..", "build", "headlessReplay.cjs");
// Past this, checks are recorded as skipped, since each holds a whole replay in memory
const MAX_PENDING = 50;
// Past this, ranked replays aren't judged, since each waiting submit holds its replay in memory
const MAX_RANKED_WAITING = 20;

const pending = new Set<Promise<unknown>>();
let warnedMissing = false;
function warnMissingBundle(): void {
  if (!warnedMissing) console.warn(`${BUNDLE_PATH} is not built, so ranked plays are refused and replay checks are off`);
  warnedMissing = true;
}

const judgePool = createWorkerPool<WorkerJudgment>({
  // replayJudgeWorker.ts when running from source, replayJudgeWorker.js when compiled
  workerPath: path.join(__dirname, "replayJudgeWorker" + path.extname(__filename)),
  size: 1,
  timeoutMs: 15 * 1000,
  resourceLimits: { maxOldGenerationSizeMb: 256 },
  ErrorClass: ReplayCheckError,
  name: "replay judge",
});

// A missing submitted count isn't compared, since old clients don't send catch counts
function compareCounts(submitted: Counts, judged: Counts): { matches: boolean; diff: number } {
  let diff = 0;
  for (const key of JUDGMENT_KEYS) {
    if (submitted[key] === undefined || submitted[key] === null) continue;
    diff += Math.abs(submitted[key]! - (judged[key] || 0));
  }
  return { matches: diff === 0, diff };
}

// A foreign key error means the score was deleted before its check finished
const FK_VIOLATION = "23503";

async function record(scoreId: string, row: ReplayCheckRow): Promise<void> {
  await pool.query(
    `INSERT INTO replay_checks (score_id, status, judge_version, client_version,
       count_diff, judged, duration_ms, replay_key, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (score_id) DO NOTHING`,
    [scoreId, row.status, row.judgeVersion ?? null, row.clientVersion ?? null,
      row.countDiff ?? null, row.judged ? JSON.stringify(row.judged) : null,
      row.durationMs ?? null, row.replayKey ?? null, row.error ?? null])
    .catch((error: unknown) => { if ((error as { code?: string }).code !== FK_VIOLATION) throw error; });
}

// Never throws
// A failed or timed-out judge gives back just { row }, with status error or timeout
async function judgeAndCompare({ difficulty, mods, replayData, submitted, clientVersion, replayId }: ReplayCheckParams): Promise<
  { result: null; matches?: undefined; row: ReplayCheckRow } | { result: WorkerJudgment; matches: boolean; row: ReplayCheckRow }
> {
  let result: WorkerJudgment;
  try {
    const job: StoredReplayJob = { ...difficulty, mods, inputs: replayData.inputs, releaseOffset: replayData.metadata?.releaseOffset };
    result = await judgePool.run(job);
  } catch (error) {
    return {
      result: null,
      row: {
        status: error instanceof ReplayCheckError ? "timeout" : "error",
        clientVersion, error: String((error as Error).message).slice(0, 500),
      },
    };
  }
  const { matches: countsMatch, diff } = compareCounts(submitted.judgments, result.judgments);
  // Counts alone aren't enough, because a different order changes combo and score,
  // so an order-only difference is a mismatch with count_diff 0
  const comboMatches = result.maxCombo === submitted.maxCombo;
  const scoreMatches = result.score === submitted.score;
  const matches = countsMatch && comboMatches && scoreMatches;
  return {
    result,
    matches,
    row: {
      status: matches ? "match" : "mismatch",
      judgeVersion: result.version,
      clientVersion,
      countDiff: diff,
      judged: {
        ...result.judgments, maxCombo: result.maxCombo, score: result.score,
        comboMatches,
        scoreMatches,
      },
      durationMs: result.durationMs,
      replayKey: replayId ? `replays/${replayId}.json.gz` : null,
    },
  };
}

async function check(p: ReplayCheckParams & { scoreId: string }): Promise<void> {
  const { row } = await judgeAndCompare(p);
  await record(p.scoreId, row);
}

// A catch count is left NULL when neither the client nor the judge had one, so a judged
// play is stored exactly like a submitted one
function judgedPlay(result: ReplayJudgment, submittedJudgments: Counts): ParsedScore {
  const judgments: Partial<Record<Judgment, number>> = {};
  for (const key of JUDGMENT_KEYS) {
    const v = result.judgments[key] || 0;
    const absent = submittedJudgments[key] === undefined || submittedJudgments[key] === null;
    if ((CATCH_KEYS as readonly string[]).includes(key) && absent && v === 0) continue;
    judgments[key] = v;
  }
  // Every core key gets set above
  return { score: result.score, maxCombo: result.maxCombo, judgments: judgments as Judgments, accuracy: calculateAccuracy(judgments) };
}

// Tests that submit made-up replays to ranked maps turn this off
let rankedJudging = true;
function setRankedJudging(on: boolean): void { rankedJudging = on; }

interface RankedReplayVerdict {
  play: ParsedScore | null;
  // Whether the judged run ever failed, or null when it wasn't judged
  everFailed: boolean | null;
  unchecked?: boolean;
  check: ReplayCheckRow | null;
}

// Never throws, and `play` is null when the judge agrees with the submitted play
// `unchecked` means the judge gave no answer, and the caller then refuses the play
// p.difficulty is in stored ms and p.mods are standard short names
async function judgeRankedReplay(p: ReplayCheckParams): Promise<RankedReplayVerdict> {
  if (!rankedJudging) return { play: null, everFailed: null, check: null };
  if (!fs.existsSync(BUNDLE_PATH)) {
    warnMissingBundle();
    return { play: null, everFailed: null, unchecked: true, check: { status: "skipped", clientVersion: p.clientVersion } };
  }
  if (judgePool.waiting() >= MAX_RANKED_WAITING) {
    return { play: null, everFailed: null, unchecked: true, check: { status: "skipped", clientVersion: p.clientVersion } };
  }
  const { result, matches, row } = await judgeAndCompare(p);
  if (!result) return { play: null, everFailed: null, unchecked: true, check: row };
  return {
    play: matches ? null : judgedPlay(result, p.submitted.judgments),
    everFailed: result.everFailed, unchecked: false, check: row,
  };
}

// Never throws
function recordReplayCheck(scoreId: string, row: ReplayCheckRow | null | undefined): void {
  if (!row) return;
  const tracked: Promise<unknown> = record(scoreId, row).catch((error) => console.error(error)).finally(() => pending.delete(tracked));
  pending.add(tracked);
}

// Never throws or rejects, and p.difficulty is in stored ms
function scheduleReplayCheck(p: ReplayCheckParams & { scoreId: string }): void {
  if (!fs.existsSync(BUNDLE_PATH)) {
    warnMissingBundle();
    return;
  }
  const run = pending.size >= MAX_PENDING
    ? record(p.scoreId, { status: "skipped", clientVersion: p.clientVersion })
    : check(p);
  const tracked: Promise<unknown> = run.catch((error) => console.error(error)).finally(() => pending.delete(tracked));
  pending.add(tracked);
}

async function drainReplayChecks(): Promise<void> {
  while (pending.size) await Promise.all([...pending]);
}

export {
  scheduleReplayCheck, judgeRankedReplay, recordReplayCheck, setRankedJudging, drainReplayChecks, compareCounts,
};
