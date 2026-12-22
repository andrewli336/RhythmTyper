// The client's scoring state
// Judging itself lives in shared/scoring/ so the client and server match

import { calculateHitWindows, calculateReleaseWindows } from '../../../../shared/scoring/odCalculations';
import {
  JUDGMENT_TYPES, calculateAccuracy, calculateScore, findEndableHoldNote, findHittableNote, updateCombo,
} from '../../../../shared/scoring/scoringCore';
import type { Judgment, JudgingOD, NoteType } from '../../../../shared/types';
import type { MapNote } from '../../../types/notes';

export { JUDGMENT_TYPES, calculateAccuracy };

// `startTime` is when its key went down, on the judgment clock
export interface ScoringHold {
  note: MapNote;
  startTime: number;
}

// For the results graphs; typing sections and bursts have no key
export interface JudgmentHistoryEntry {
  time: number;
  key?: string;
  judgment: Judgment;
  accuracy: number;
}

export type JudgmentCounts = Record<Judgment, number>;

export interface ScoringState {
  score: number;
  combo: number;
  maxCombo: number;
  judgmentCounts: JudgmentCounts;
  accuracy: number;
  activeHolds: ScoringHold[];
  // In milliseconds, for the UR
  hitErrors: number[];
  judgmentHistory: JudgmentHistoryEntry[];
}

interface MissedHoldEnd {
  note: MapNote;
  missedStart: boolean;
}

export type MissType = 'tap' | 'hold_start' | 'hold_end' | 'mine' | NoteType;

export const createInitialScoringState = (): ScoringState => ({
  score: 0,
  combo: 0,
  maxCombo: 0,
  judgmentCounts: { perfect: 0, good: 0, ok: 0, miss: 0, caught: 0, catch_miss: 0 },
  accuracy: 100.0,
  activeHolds: [],
  hitErrors: [],
  judgmentHistory: []
});

// Scores the judgment at the combo from before it
export const addJudgment = (
  state: ScoringState, judgment: Judgment, at: Pick<JudgmentHistoryEntry, 'time' | 'key'>
): ScoringState => {
  const judgmentCounts = { ...state.judgmentCounts, [judgment]: (state.judgmentCounts[judgment] || 0) + 1 };
  const combo = updateCombo(state.combo, judgment);
  const accuracy = calculateAccuracy(judgmentCounts);
  return {
    ...state,
    score: state.score + calculateScore(judgment, state.combo),
    combo,
    maxCombo: Math.max(state.maxCombo, combo),
    judgmentCounts,
    accuracy,
    judgmentHistory: [...state.judgmentHistory, { ...at, judgment, accuracy }],
  };
};

// Hold ends run out on the release clock, so a release late in the window isn't missed before
// it's judged
// Catches are judged elsewhere
export const findMissedNotes = ({ judgmentTime, releaseTime = judgmentTime, notes, activeHolds, missedStartHolds = [], od }: {
  judgmentTime: number;
  releaseTime?: number;
  notes: readonly MapNote[];
  activeHolds: readonly Pick<ScoringHold, 'note'>[];
  missedStartHolds?: readonly MapNote[];
  od: JudgingOD;
}): { missedTapNotes: MapNote[]; missedHoldStarts: MapNote[]; missedHoldEnds: MissedHoldEnd[] } => {
  const maxWindow = calculateHitWindows(od).ok / 1000;
  // A hold's end is judged on the wider release windows, so it runs out later
  const releaseWindow = calculateReleaseWindows(od).ok / 1000;

  const missedTapNotes = notes.filter(note =>
    note.type === 'tap' &&
    (judgmentTime - note.startTime) > maxWindow
  );

  const missedHoldStarts = notes.filter(note =>
    note.type === 'hold' &&
    !note.catchStart &&
    (judgmentTime - note.startTime) > maxWindow &&
    !activeHolds.some(hold => hold.note === note)
  );

  const missedHoldEndsFromActive = activeHolds.filter(holdNote =>
    !holdNote.note.catchEnd &&
    (releaseTime - holdNote.note.endTime!) > releaseWindow
  );

  const missedHoldEndsFromMissedStarts = missedStartHolds.filter(note =>
    note.type === 'hold' &&
    !note.catchEnd &&
    (releaseTime - note.endTime!) > releaseWindow
  );

  const missedHoldEnds = [
    ...missedHoldEndsFromActive.map(holdNote => ({ note: holdNote.note, missedStart: false })),
    ...missedHoldEndsFromMissedStarts.map(note => ({ note, missedStart: true }))
  ];

  return {
    missedTapNotes, missedHoldStarts, missedHoldEnds
  };
};

interface KeyHitResult {
  judgment: Judgment;
  timeDiff: number;
  noteType: NoteType;
  eventType: 'start';
  note: MapNote;
}

export const processKeyHit = (
  scoringState: ScoringState, key: string, currentTime: number, notes: readonly MapNote[], od: JudgingOD
): { newState: ScoringState; hitResult: KeyHitResult | null } => {
  const hit = findHittableNote(key, currentTime, notes, od);
  if (!hit) return { newState: scoringState, hitResult: null };

  const { note, judgment, timeDiff } = hit;
  const scored = addJudgment(scoringState, judgment, { time: note.startTime, key: note.key });
  const newState: ScoringState = {
    ...scored,
    activeHolds: note.type === 'hold'
      ? [...scoringState.activeHolds, { note, startTime: currentTime }]
      : scoringState.activeHolds,
    hitErrors: judgment !== JUDGMENT_TYPES.MISS ? [...scoringState.hitErrors, timeDiff * 1000] : scoringState.hitErrors,
  };

  return { newState, hitResult: { judgment, timeDiff, noteType: note.type, eventType: 'start', note } };
};

interface HoldReleaseResult {
  judgment: Judgment;
  timeDiff: number;
  noteType: 'hold';
  eventType: 'end';
  earlyRelease: boolean;
}

// Releases add no hit error, since their 1.5x wider windows would inflate the UR
export const processHoldRelease = (
  scoringState: ScoringState, key: string, currentTime: number, od: JudgingOD
): { newState: ScoringState; hitResult: HoldReleaseResult | null; endedHold: ScoringHold | null } => {
  const endResult = findEndableHoldNote<MapNote>(key, currentTime, scoringState.activeHolds, od);
  if (!endResult) return { newState: scoringState, hitResult: null, endedHold: null };

  const { note, timeDiff, judgment, earlyRelease } = endResult;
  // Scoring's holds are always wrapped (ScoringHold)
  const holdNote = endResult.holdNote as ScoringHold;
  const newState: ScoringState = {
    ...addJudgment(scoringState, judgment, { time: note.endTime!, key: note.key }),
    activeHolds: scoringState.activeHolds.filter(h => h !== holdNote),
  };

  return {
    newState,
    hitResult: { judgment, timeDiff, noteType: 'hold', eventType: 'end', earlyRelease },
    endedHold: holdNote
  };
};

// A hold end's miss is recorded at its end
export const processMissedNotes = (
  scoringState: ScoringState, missedNotes: readonly MapNote[], missType: MissType
): ScoringState => {
  let newState = scoringState;
  for (const note of missedNotes) {
    const judgmentCounts = { ...newState.judgmentCounts, miss: (newState.judgmentCounts.miss || 0) + 1 };
    const accuracy = calculateAccuracy(judgmentCounts);
    const time = missType === 'hold_end' ? (note.endTime || note.startTime) : note.startTime;
    newState = {
      ...newState,
      judgmentCounts,
      combo: 0,
      accuracy,
      judgmentHistory: [...newState.judgmentHistory, { time, key: note.key, judgment: JUDGMENT_TYPES.MISS, accuracy }],
    };
  }
  return newState;
};
