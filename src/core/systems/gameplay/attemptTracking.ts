// One attempt at a map, for playtime
// It's only reported when it ends without a submission, since a submission records its own
// Progress is the furthest song time within the first-to-last object span, so a skipped 200s
// intro isn't counted as played and a retry's clock reset doesn't lose it

import type { CheatFlag } from '../../../../shared/inputFlags';

export interface Attempt {
  mapsetId: string;
  difficultyName: string;
  spanStartSec: number;
  spanEndSec: number;
  furthestSec: number;
  failed: boolean;
  ended: boolean;
}

export type AttemptOutcome = 'retry' | 'quit' | 'failed' | 'completed';

export interface AttemptReport {
  mapsetId: string;
  difficultyName: string;
  progressMs: number;
  rate: number;
  outcome: AttemptOutcome;
  inputFlags?: CheatFlag[];
}

export function beginAttempt(map: {
  mapsetId: string; difficultyName: string; spanStartSec: number; spanEndSec: number;
}): Attempt {
  const spanStartSec = map.spanStartSec > 0 ? map.spanStartSec : 0;
  return {
    mapsetId: map.mapsetId,
    difficultyName: map.difficultyName,
    spanStartSec,
    spanEndSec: map.spanEndSec > spanStartSec ? map.spanEndSec : Infinity,
    furthestSec: 0,
    failed: false,
    ended: false,
  };
}

// `songTimeSec` is negative during the countdown
export function noteAttemptProgress(attempt: Attempt | null | undefined, songTimeSec: number): void {
  if (!attempt || attempt.ended) return;
  if (songTimeSec > attempt.furthestSec) attempt.furthestSec = songTimeSec;
}

// Only the first end counts, so every way out can call it
// A failed attempt reports 'failed' however it was left, and 'completed' sends nothing since the
// submission records it
export function endAttempt(attempt: Attempt | null | undefined, outcome: AttemptOutcome, rate: number | null): AttemptReport | null {
  if (!attempt || attempt.ended) return null;
  attempt.ended = true;
  if (outcome === 'completed') return null;
  const played = Math.min(attempt.furthestSec, attempt.spanEndSec) - attempt.spanStartSec;
  const progressMs = Math.round(played * 1000);
  if (progressMs <= 0) return null;
  return {
    mapsetId: attempt.mapsetId,
    difficultyName: attempt.difficultyName,
    progressMs,
    rate: rate !== null && rate > 0 ? rate : 1,
    outcome: attempt.failed ? 'failed' : outcome,
  };
}
