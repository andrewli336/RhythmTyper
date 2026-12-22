// The judging and scoring core both sides share, with times in seconds

import { ACCURACY_WEIGHTS, COMBO_BREAKERS, COMBO_MULTIPLIER_PER_COMBO, JUDGMENT_TYPES, SCORE_VALUES } from './constants';
import { calculateHitWindows, calculateReleaseWindows, getJudgmentFromOD } from './odCalculations';
import type { HitWindows, Judgment, JudgingOD } from '../types';

// What judging reads from a note, so callers keep their own note type
interface JudgedNote {
  type?: string;
  key?: string;
  startTime?: number;
  endTime?: number;
  catchStart?: boolean;
  catchEnd?: boolean;
}

// An active hold is either the note itself or a wrapper around it
type ActiveHold<N extends JudgedNote = JudgedNote> = N | { note: N };

interface HittableNote<N extends JudgedNote> {
  note: N;
  timeDiff: number;
  judgment: Judgment;
  noteType: string | undefined;
}

interface EndableHold<N extends JudgedNote> {
  holdNote: ActiveHold<N>;
  note: N;
  timeDiff: number;
  judgment: Judgment;
  earlyRelease: boolean;
}

const noteOfHold = <N extends JudgedNote>(hold: ActiveHold<N>): N =>
  ('note' in hold && hold.note ? hold.note : hold) as N;

// A missing OD judges at 5, and a realTimeOD passes straight through
function judgingOD(od: unknown): JudgingOD {
  if (od && typeof od === 'object') return od as JudgingOD;
  return (typeof od === 'number' && !isNaN(od)) ? od : 5;
}

// timeDiff is in seconds, and `windows` is the release windows for a hold's end
function evaluateJudgment(timeDiff: number, od: JudgingOD, windows?: HitWindows): Judgment {
  const timeDiffMs = timeDiff * 1000;
  const judgment = getJudgmentFromOD(timeDiffMs, od, windows);
  return judgment || JUDGMENT_TYPES.MISS;
}

function findHittableNote<N extends JudgedNote>(
  key: string, currentTime: number, notes: readonly N[] | null | undefined, odIn: unknown,
): HittableNote<N> | null {
  if (!notes || notes.length === 0) {
    return null;
  }

  const od = judgingOD(odIn);

  const windows = calculateHitWindows(od);
  const maxWindow = windows.ok / 1000;

  // currentTime is already on the judgment clock, since callers apply the offsets
  const hittableNotes: { note: N; timeDiff: number; absTimeDiff: number; noteType: string | undefined }[] = [];
  for (const note of notes) {

    if (note.key && note.key.toLowerCase() !== key.toLowerCase()) {
      continue;
    }

    // Catch detection handles holds that start with a catch
    if (note.type === 'tap' || (note.type === 'hold' && !note.catchStart)) {
      const noteTime = note.startTime ?? 0;
      const timeDiff = noteTime - currentTime;
      const absTimeDiff = Math.abs(timeDiff);

      if (absTimeDiff <= maxWindow) {
        hittableNotes.push({
          note: note, timeDiff: timeDiff, absTimeDiff: absTimeDiff, noteType: note.type
        });
      }
    }
  }

  if (hittableNotes.length === 0) {
    return null;
  }

  let closest = hittableNotes[0];
  for (const candidate of hittableNotes) {
    if (candidate.absTimeDiff < closest.absTimeDiff) {
      closest = candidate;
    }
  }

  const judgment = evaluateJudgment(closest.timeDiff, od);
  return {
    note: closest.note, timeDiff: closest.timeDiff, judgment: judgment,
    noteType: closest.noteType
  };
}

function findEndableHoldNote<N extends JudgedNote>(
  key: string, currentTime: number, activeHolds: readonly ActiveHold<N>[] | null | undefined, odIn: unknown,
): EndableHold<N> | null {
  if (!activeHolds || activeHolds.length === 0) {
    return null;
  }

  const od = judgingOD(odIn);

  // A hold's end is judged with the wider release windows
  const windows = calculateReleaseWindows(od);
  const maxWindow = windows.ok / 1000;

  // currentTime is already on the release clock, since callers apply the offsets
  let activeHold: ActiveHold<N> | null = null;
  for (const hold of activeHolds) {
    const holdNote = noteOfHold(hold);
    if (holdNote.key && holdNote.key.toLowerCase() === key.toLowerCase()) {
      activeHold = hold;
      break;
    }
  }

  if (!activeHold) {
    return null;
  }

  const note = noteOfHold(activeHold);
  const endTime = note.endTime || note.startTime || 0;

  const timeDiff = endTime - currentTime;
  const absTimeDiff = Math.abs(timeDiff);

  if (absTimeDiff <= maxWindow) {
    const judgment: Judgment = note.catchEnd ? JUDGMENT_TYPES.CAUGHT : evaluateJudgment(timeDiff, od, windows);
    return {
      holdNote: activeHold, note: note, timeDiff: timeDiff, judgment: judgment,
      earlyRelease: false
    };
  } else if (currentTime < endTime) {
    // For holds that end with a catch, an early release is a catch_miss, not a miss
    const earlyJudgment: Judgment = note.catchEnd ? JUDGMENT_TYPES.CATCH_MISS : JUDGMENT_TYPES.MISS;
    return {
      holdNote: activeHold, note: note, timeDiff: timeDiff, judgment: earlyJudgment,
      earlyRelease: true
    };
  }

  // Past its end, so miss detection should have already taken it
  return null;
}

// What a judgment scores, at the combo it was hit on
function calculateScore(judgment: Judgment, combo: number): number {
  return Math.round(SCORE_VALUES[judgment] * (1.0 + combo * COMBO_MULTIPLIER_PER_COMBO));
}

function updateCombo(combo: number, judgment: Judgment): number {
  return COMBO_BREAKERS.includes(judgment) ? 0 : combo + 1;
}

// Counts by judgment, with missing or null counts as 0
function calculateAccuracy(judgmentCounts: Partial<Record<Judgment, number | null>>): number {
  const perfectCount = judgmentCounts.perfect || 0;
  const goodCount = judgmentCounts.good || 0;
  const okCount = judgmentCounts.ok || 0;
  const missCount = judgmentCounts.miss || 0;
  const caughtCount = judgmentCounts.caught || 0;
  const catchMissCount = judgmentCounts.catch_miss || 0;

  const totalHits = perfectCount + goodCount + okCount + missCount;

  if (totalHits === 0 && caughtCount === 0 && catchMissCount === 0) {
    return 0;  // No judgments means 0% accuracy, since the play state is invalid
  }

  // Catch judgments are worth 1/3 of a perfect
  const catchWeight = 100 / 3;
  const w = ACCURACY_WEIGHTS;
  const weightedScore = (perfectCount * w.perfect) + (goodCount * w.good) + (okCount * w.ok) + (missCount * w.miss)
    + (caughtCount * catchWeight) + (catchMissCount * 0);
  const maxPossibleScore = (totalHits * w.perfect) + ((caughtCount + catchMissCount) * catchWeight);

  if (maxPossibleScore === 0) {
    return 0;
  }

  return (weightedScore / maxPossibleScore) * 100;
}

export { JUDGMENT_TYPES, calculateAccuracy, calculateScore, findEndableHoldNote, findHittableNote, updateCombo };
