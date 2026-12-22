// Steps for the beat-locked "Metronome" easing
// It uses no singletons, so callers pass their own timing points

import { findActiveTimingPoint, getBeatDuration } from '../editor/timing/timingHelpers';
import type { TimingPoint } from '../../../types/notes';

// Seconds per step, and where the grid starts (its timing point's time)
export interface BeatGrid {
  stepSeconds: number;
  anchor: number;
}

// Beats per step, coarsest first, all on the beat grid
const STEP_MULTIPLIERS = [8, 4, 2, 1, 0.5, 0.25, 0.125];

// Deliberately a few big steps, since about 6 already looks almost smooth
// The window spans a factor of 2, so at most one step size fits in it
const MIN_STEPS = 2;
const MAX_STEPS = 4;

// Seconds per step, or null when even the finest can't reach MIN_STEPS (the caller falls back)
function pickBeatStepSeconds(approachTime: number, beatDuration: number): number | null {
  if (!(approachTime > 0) || !(beatDuration > 0)) return null;

  for (const multiplier of STEP_MULTIPLIERS) {
    const stepSeconds = multiplier * beatDuration;
    const steps = approachTime / stepSeconds;
    if (steps >= MIN_STEPS && steps <= MAX_STEPS) return stepSeconds;
  }
  return null;
}

// Once per frame, not once per note, because findActiveTimingPoint goes through every timing point
export function resolveBeatGrid(
  timingPoints: readonly TimingPoint[] | null | undefined, atTime: number, approachTime: number
): BeatGrid | null {
  const timing: TimingPoint | null = findActiveTimingPoint(timingPoints, atTime);
  if (!timing || !(timing.bpm > 0)) return null;

  const stepSeconds = pickBeatStepSeconds(approachTime, getBeatDuration(timing));
  if (!stepSeconds) return null;

  return { stepSeconds, anchor: timing.time || 0 };
}

// Floors progress onto the ABSOLUTE beat grid so every circle steps together, and off-beat notes
// stay under 1.0 until hit
export function steppedBeatProgress(elapsed: number, approachTime: number, timeSinceAnchor: number, stepSeconds: number): number {
  if (!(approachTime > 0) || !(stepSeconds > 0)) return 0;
  const phase = ((timeSinceAnchor % stepSeconds) + stepSeconds) % stepSeconds;
  return Math.max(0, Math.min(1, (elapsed - phase) / approachTime));
}
