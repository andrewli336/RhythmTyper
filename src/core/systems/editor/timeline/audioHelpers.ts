import { audioManager } from '../../../managers/audioManager';
import { getSubdivisionDuration, getBarDuration } from '../timing/timingHelpers';
import { timelineWindowAt } from './timelineLayout';
import { timelineTimeAt } from '../notes/burstTimeline';
import { PLAYBACK_SPEED } from '../../../../constants/ui/editorOptions';
import type { Point, Rect } from '../../../../constants/ui/editorElements';
import type { TimingGrid } from '../timing/timingHelpers';

type SeekDirection = 'prev' | 'next';

// Snaps to the nearest step boundary in `direction`, counting from timing.time
// (the epsilon stops it getting stuck on a boundary)
function calculateSnapSeekTime(currentTime: number, timing: TimingGrid, step: number, direction: SeekDirection, maxDuration: number): number {
  const adjustedTime = currentTime - timing.time;
  const currentUnit = adjustedTime / step;
  const targetUnit = direction === 'prev'
    ? Math.floor(currentUnit - 0.01)
    : Math.ceil(currentUnit + 0.01);
  const targetTime = (targetUnit * step) + timing.time;
  return direction === 'prev'
    ? Math.max(0, targetTime)
    : Math.min(maxDuration, targetTime);
}

export function calculateBeatSeekTime(currentTime: number, timing: TimingGrid, snapInterval: number, direction: SeekDirection, maxDuration = Infinity): number {
  return calculateSnapSeekTime(currentTime, timing, getSubdivisionDuration(timing, snapInterval), direction, maxDuration);
}

export function calculateBarSeekTime(currentTime: number, timing: TimingGrid, direction: SeekDirection, maxDuration = Infinity): number {
  return calculateSnapSeekTime(currentTime, timing, getBarDuration(timing), direction, maxDuration);
}

// Clamps X to the timeline's bounds
export function getTimelineTimeAtCoords(coords: Point, timeline: Rect, duration: number, currentTime: number, zoom = 1): number {
  return timelineTimeAt(coords.x, timeline, timelineWindowAt(currentTime, duration, zoom));
}

export function progressToMetronomeVolume(progress: number): number {
  return Math.round(progress * 10) / 10;
}

export function progressToPlaybackSpeed(progress: number): number {
  const rawRate = PLAYBACK_SPEED.min + (progress * (PLAYBACK_SPEED.max - PLAYBACK_SPEED.min));
  const snappedRate = audioManager.snapToCommonRate(rawRate);
  return Math.abs(rawRate - snappedRate) < 0.05 ? snappedRate : rawRate;
}

// OD 0-9, in steps of 0.1
export function progressToOD(progress: number): number {
  return Math.max(0, Math.min(9, Math.round(progress * 90) / 10));
}
