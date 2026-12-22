// "Advance after placing" (editor.advanceOnPlace): placing a note while paused moves the playhead
// one snap forward once the last placing key is released, so holding several keys makes a chord
// It steps from the note's snapped time, because from a playhead just before that snap,
// the next snap would be the note's own

import { findActiveTimingPoint, getSubdivisionDuration } from '../timing/timingHelpers';
import type { TimingGrid } from '../timing/timingHelpers';

interface PlacementAdvance {
  placed: (key: string, time: number) => void;
  released: (key: string) => number | null;
}

export function createPlacementAdvance(): PlacementAdvance {
  const keys = new Set<string>();
  let placedAt: number | null = null;

  return {
    // A note was placed on `key` at `time` (seconds, snapped)
    placed(key: string, time: number): void {
      keys.add(key);
      placedAt = placedAt === null ? time : Math.max(placedAt, time);
    },
    // `key` was released: the time to step on from if no placing key is still down, otherwise null
    released(key: string): number | null {
      if (!keys.delete(key) || keys.size > 0) return null;
      const at = placedAt;
      placedAt = null;
      return at;
    },
  };
}

// One snap after `time`, no later than `duration`, or null with no timing point
export function nextSnapAfter(time: number, timingPoints: readonly TimingGrid[] | null | undefined, snapInterval: number, duration = Infinity): number | null {
  const timing = findActiveTimingPoint(timingPoints, time);
  if (!timing?.bpm) return null;
  const step = getSubdivisionDuration(timing, snapInterval);
  const snap = Math.round((time - timing.time) / step);
  return Math.min(duration, timing.time + (snap + 1) * step);
}
