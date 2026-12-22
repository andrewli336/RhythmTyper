// Recorded input is in arrival order, not time order
// A release is stamped up to the release offset before it arrived, and sorting would change the
// combo each input scores at
// So each release plays at its timestamp plus the stored offset, which is 0 when a replay has none

import { RELEASE_OFFSET_MAX_MS } from '../../../constants/gameplayConstants';
import { releaseLagMsAt } from '../timing/timingOffset';
import type { RecordedInput } from './inputHandlers';

type TimedInput = Pick<RecordedInput, 'timestamp' | 'type'>;

// In whole ms of song time, rounded as the play rounded it
// `rate` is the play's rate, not the viewer's
export function replayReleaseLagMs(metadata: { releaseOffset?: unknown } | null | undefined, rate = 1): number {
  const ms = Number(metadata?.releaseOffset);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return releaseLagMsAt(Math.min(ms, RELEASE_OFFSET_MAX_MS), rate);
}

// In seconds
// A release arrived `lagMs` after its timestamp
export const arrivalSec = (input: TimedInput, lagMs = 0): number =>
  (input.timestamp + (input.type === 'keyup' ? lagMs : 0)) / 1000;

// Stops at the first input still in the future, so one behind it waits and then plays at once
export function drainDueInputs<I extends TimedInput>(
  inputs: readonly I[], cursor: number, nowSec: number, lagMs = 0
): { due: I[]; nextCursor: number } {
  let end = cursor;
  while (end < inputs.length && arrivalSec(inputs[end], lagMs) <= nowSec) end++;
  return { due: inputs.slice(cursor, end), nextCursor: end };
}
