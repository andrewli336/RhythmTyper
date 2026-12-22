// A map file's timing points and preview time, the way loading and exporting read them

import * as SharedMapMeta from '../../../../shared/mapMeta';
import type { TimingPoint } from '../../../types/notes';
import type { FileTimingPoint } from './rtmValidation';

// The BPM that covers the longest part of the song (the one we show for it)
export function getPrimaryBPM(timingPoints: readonly TimingPoint[] | null | undefined, songDuration: number): number {
  if (!timingPoints || timingPoints.length === 0) return 120;

  const sorted = [...timingPoints].sort((a, b) => a.time - b.time);

  let longestDuration = 0;
  let primaryBPM = sorted[0].bpm;

  for (let i = 0; i < sorted.length; i++) {
    const startTime = sorted[i].time;
    const endTime = i < sorted.length - 1 ? sorted[i + 1].time : songDuration;
    const duration = endTime - startTime;

    if (duration > longestDuration) {
      longestDuration = duration;
      primaryBPM = sorted[i].bpm;
    }
  }

  return primaryBPM;
}

// The first timing point's grid origin, in ms
export function getPrimaryOffset(timingPoints: readonly TimingPoint[] | null | undefined): number {
  if (!timingPoints || timingPoints.length === 0) return 0;

  const sorted = [...timingPoints].sort((a, b) => a.time - b.time);
  return Math.round((sorted[0].time || 0) * 1000);
}

// Old maps stored the grid origin in `offset` (ms) with `time: 0`, so an `offset` marks an old point
export function normalizeTimingPoints<T extends FileTimingPoint>(timingPoints: readonly T[]): (T & TimingPoint)[];
export function normalizeTimingPoints<T>(timingPoints: T): T;
export function normalizeTimingPoints(timingPoints: unknown): unknown {
  if (!Array.isArray(timingPoints)) return timingPoints;
  return (timingPoints as FileTimingPoint[]).map(tp => ({
    ...tp,
    time: tp.offset != null ? tp.offset / 1000 : (tp.time || 0)
  }));
}

// The upload validator normalises it the same way (shared/mapMeta.ts)
export const normalizePreviewTime = SharedMapMeta.normalizePreviewTime;

export const PREVIEW_SECONDS = 9;

// The preview start in seconds, pulled back from the end so a full preview plays
// Only the loaded audio knows the song's length
export function previewStartSeconds(previewTime: number | null | undefined, durationSec: number): number {
  if (!SharedMapMeta.hasPreviewPoint(previewTime)) return durationSec * 0.5;
  const previewMs = previewTime as number;
  if (!Number.isFinite(durationSec)) return previewMs / 1000;
  return Math.min(previewMs / 1000, Math.max(0, durationSec - PREVIEW_SECONDS));
}
