// Judges a replay headlessly through the run's live judge, so never write a rule out again here
// A "frame" runs whenever something could be decided, not every 16ms

import { createEngineState } from '../gameplay/engineState';
import { buildGameplayNotes, buildGameplayBursts, buildTypingSections } from '../gameplay/mapDerivedData';
import { createJudge } from '../gameplay/judge';
import { mapOD } from '../gameplay/gameplayConfig';
import { replayReleaseLagMs, arrivalSec } from '../gameplay/replayInput';
import { summarizeScore } from '../scoring/rankingSystem';
import { ModsManager } from '../mods/modsSystem';
import { calculateHitWindows, calculateReleaseWindows } from '../../../../shared/scoring/odCalculations';
import { MISS_DETECTION_WINDOW } from '../../../constants/gameplayConstants';
import type { Judgments } from '../../../../shared/types';
import type { MapNote, MapTypingSection } from '../../../types/notes';
import type { GameplayBurst } from '../gameplay/burstTracker';
import type { RunDifficulty } from '../gameplay/mapDerivedData';
import type { RecordedInput } from '../gameplay/inputHandlers';
import type { TypingTimers } from '../gameplay/typingSectionLifecycle';
import type { JudgmentHistoryEntry } from '../gameplay/scoringSystem';

interface JudgeReplayOptions {
  difficulty: RunDifficulty & { overallDifficulty?: unknown };
  inputs: readonly RecordedInput[] | null | undefined;
  mods?: readonly unknown[] | null;
  playbackRate?: number;
  detail?: boolean;
  frameMs?: number;
  frameOffsetMs?: number;
  releaseOffset?: unknown;
}

interface ReplayJudgment {
  judgments: Required<{ [K in keyof Judgments]: number }>;
  score: number;
  maxCombo: number;
  accuracy: number;
  everFailed: boolean;
  judgmentHistory?: JudgmentHistoryEntry[];
  hitErrors?: number[];
}

// Just past a boundary, so a window that has run out is seen as run out
const EPS = 1e-6;

function modsFor(shortNames: readonly unknown[] | null | undefined): ModsManager {
  const manager = new ModsManager();
  const wanted = new Set((shortNames || []).map(m => String(m).toUpperCase()));
  for (const mod of manager.getAllMods()) {
    if (wanted.has(mod.shortName)) manager.activeMods.add(mod.id);
  }
  return manager;
}

// The first whole ms where a frame sees the typing clock past `t` (seconds)
const typingFrameAfter = (t: number): number => Math.ceil((t + 1e-6) * 1000) / 1000;

function decisionTimes(
  notes: readonly MapNote[], typingSections: readonly MapTypingSection[], okWindow: number, releaseWindow: number,
  releaseLag = 0, bursts: readonly GameplayBurst[] = []
): number[] {
  const times: number[] = [];
  // A burst that wasn't finished gets judged once its end has passed
  for (const burst of bursts) times.push(burst.endTime + EPS);
  for (const note of notes) {
    times.push(note.startTime, note.startTime + okWindow + EPS);
    // A hold's end runs out on the release clock, `releaseLag` behind
    if (note.type === 'hold') times.push(note.endTime! + releaseLag, note.endTime! + releaseWindow + EPS + releaseLag);
  }
  // A frame sees sections just before its whole-ms reading, so it sees a boundary the ms after
  for (const section of typingSections) times.push(typingFrameAfter(section.startTime), typingFrameAfter(section.endTime));
  return times.filter(Number.isFinite).sort((a, b) => a - b);
}

function frameGrid(
  notes: readonly MapNote[], typingSections: readonly MapTypingSection[], inputs: readonly RecordedInput[],
  okWindow: number, releaseWindow: number, step: number, offset: number, lagMs: number, bursts: readonly GameplayBurst[]
): number[] {
  const times = decisionTimes(notes, typingSections, okWindow, releaseWindow, lagMs / 1000, bursts);
  // Not inputs[0] and the last, since the stream is in arrival order, not time order
  let firstInput = 0, lastInput = 0;
  for (const input of inputs) {
    firstInput = Math.min(firstInput, input.timestamp / 1000);
    lastInput = Math.max(lastInput, arrivalSec(input, lagMs));
  }
  const first = Math.min(times[0] ?? 0, firstInput, 0) - step + offset;
  const last = Math.max(times[times.length - 1] ?? 0, lastInput);
  const grid: number[] = [];
  // Worked out by index rather than adding `step` up each time, since a running sum drifts off the grid
  for (let k = 0; first + k * step <= last + step; k++) grid.push(first + k * step);
  return grid;
}

// The difficulty is in seconds and input timestamps are in ms
// frameMs, used by tests, runs game-like frames, which must judge the same
export function judgeReplay({
  difficulty, inputs, mods = [], playbackRate = 1, detail = false, frameMs, frameOffsetMs = 0, releaseOffset = 0,
}: JudgeReplayOptions): ReplayJudgment {
  const modsManager = modsFor(mods);
  const engineRef = { current: createEngineState() };
  const state = engineRef.current.state;
  state.time.isPlaying = true;

  const gameplayConfig = {};
  const notes = buildGameplayNotes({ difficultyData: difficulty, difficulty, gameplayConfig });
  const typingSections = buildTypingSections({ difficultyData: difficulty });
  const bursts = buildGameplayBursts({ difficultyData: difficulty, difficulty, gameplayConfig });
  state.noteManager.initialize(notes, bursts);

  const od = mapOD(difficulty);
  const okWindow = calculateHitWindows(od).ok / 1000;
  const releaseWindow = calculateReleaseWindows(od).ok / 1000;

  let now = -Infinity;
  const pending = new Map<number, { at: number; fn: () => void }>();
  let nextTimerId = 1;
  const timers: TypingTimers = {
    set: (fn, ms) => {
      const id = nextTimerId++;
      pending.set(id, { at: now + (ms / 1000) * playbackRate, fn });
      return id;
    },
    clear: (id) => pending.delete(id as number),
  };
  const fireTimers = () => {
    for (const [id, timer] of pending) {
      if (timer.at <= now) {
        pending.delete(id);
        timer.fn();
      }
    }
  };

  // The release clock trails by the play's release offset, in whole ms as the play rounded it
  const lagMs = replayReleaseLagMs({ releaseOffset }, playbackRate);
  const releaseLag = lagMs / 1000;
  const judge = createJudge({
    engineRef,
    difficulty,
    typingSections,
    modsManager,
    replay: true,
    nativeRate: () => playbackRate,
    // A replay's visual clock runs at offset 0
    drawTime: () => state.time.currentTime,
    releaseLagMs: () => lagMs,
    timers,
  });
  const playInput = (input: RecordedInput) => judge.playInput({ ...input, timestamp: input.timestamp / 1000 });

  const frame = () => {
    state.time.currentTime = now;
    fireTimers();
    judge.frame({ now, releaseNow: now - releaseLag });
  };

  // In saved order (the order the play judged them), each at its arrival time
  const played = (inputs || []).filter(input => Number.isFinite(input?.timestamp));
  const arrival = (input: RecordedInput) => arrivalSec(input, lagMs);
  const decided = frameMs
    ? frameGrid(notes, typingSections, played, okWindow, releaseWindow, frameMs / 1000, frameOffsetMs / 1000, lagMs, bursts)
    : decisionTimes(notes, typingSections, okWindow, releaseWindow, releaseLag, bursts);
  let i = 0;
  let d = 0;
  while (i < played.length || d < decided.length) {
    const inputAt = i < played.length ? arrival(played[i]) : Infinity;
    const decideAt = d < decided.length ? decided[d] : Infinity;
    now = Math.max(now, Math.min(inputAt, decideAt));
    state.time.currentTime = now;
    // Inputs first, then the frame, as the render loop does
    while (i < played.length && arrival(played[i]) <= now) playInput(played[i++]);
    const isFrame = d < decided.length && decided[d] <= now;
    while (d < decided.length && decided[d] <= now) d++;
    if (isFrame || !frameMs) frame();
  }
  // Past everything, so whatever's unjudged was missed
  now = Math.max(now, 0) + Math.max(okWindow, releaseWindow) + MISS_DETECTION_WINDOW + 1;
  frame();

  // Clear the cosmetic fade timers, which keep Node running
  state.noteManager.reset();

  const summary = summarizeScore(state.scoringState, modsManager.getScoreMultiplier());
  const counts = summary.judgmentCounts;
  return {
    judgments: {
      perfect: counts.perfect || 0,
      good: counts.good || 0,
      ok: counts.ok || 0,
      miss: counts.miss || 0,
      caught: counts.caught || 0,
      catch_miss: counts.catch_miss || 0,
    },
    score: summary.score,
    maxCombo: summary.maxCombo,
    accuracy: summary.accuracy,
    everFailed: state.everFailed,
    ...(detail ? { judgmentHistory: state.scoringState.judgmentHistory, hitErrors: state.scoringState.hitErrors } : {}),
  };
}
