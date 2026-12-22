// The snap preview metronome, and helpers for snapping everything
import { getSubdivisionDuration } from './timingHelpers';
import type { SnapStats } from './timingHelpers';

// The interval id, the way setInterval returns it
type IntervalId = ReturnType<typeof setInterval>;
type SetPreviewInterval = (value: IntervalId | null | ((current: IntervalId | null) => IntervalId | null)) => void;

// Stops itself after totalTicks, with no separate safety timeout, since one left running after
// a restart would null out the new preview's id
export function startSnapPreview(
  bpm: number, snapInterval: number, metronomeVolume: number, audioManager: { playMetronomeTick: (volume?: number) => unknown },
  setPreviewIntervalRef: SetPreviewInterval, denominator = 4
): IntervalId {
  const intervalMs = getSubdivisionDuration({ bpm, timeSignature: [4, denominator] }, snapInterval) * 1000;
  // 4 bars of 4 beats
  const totalTicks = 16 * snapInterval;

  audioManager.playMetronomeTick(metronomeVolume);

  let beatCount = 1;
  const interval = setInterval(() => {
    audioManager.playMetronomeTick(metronomeVolume);
    beatCount++;

    if (beatCount >= totalTicks) {
      clearInterval(interval);
      // Only if it's still this preview's id
      setPreviewIntervalRef(current => (current === interval ? null : current));
    }
  }, intervalMs);

  setPreviewIntervalRef(interval);

  return interval;
}

export function stopSnapPreview(previewIntervalRef: IntervalId | null | undefined, setPreviewIntervalRef: SetPreviewInterval): void {
  if (previewIntervalRef) {
    clearInterval(previewIntervalRef);
    setPreviewIntervalRef(null);
  }
}

export function generateSnapResultsMessage(stats: Pick<SnapStats, 'notesChanged' | 'sectionsChanged' | 'avgMovement' | 'maxMovement'>, snapInterval: number): string {
  const { notesChanged, sectionsChanged, avgMovement, maxMovement } = stats;

  if (notesChanged === 0 && sectionsChanged === 0) {
    return 'All notes and typing sections are already snapped.';
  }

  const avgMs = (avgMovement * 1000).toFixed(1);
  const maxMs = (maxMovement * 1000).toFixed(1);

  const count = (n: number, noun: string): string | null => (n > 0 ? `${n} ${noun}${n !== 1 ? 's' : ''}` : null);
  const counts = [count(notesChanged, 'note'), count(sectionsChanged, 'section')].filter(Boolean).join(', ');
  return `Snapped to 1/${snapInterval} beat:\n${counts}\nAvg: ${avgMs}ms | Max: ${maxMs}ms`;
}
