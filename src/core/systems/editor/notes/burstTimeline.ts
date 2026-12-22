// Bursts' bars on the editor timeline, with a handle at each end
// The drawer and the mouse both read these rects, so a press lands on what's drawn

import type { Point, Rect } from '../../../../constants/ui/editorElements';
import type { TimelineWindow } from '../timeline/timelineLayout';

// What the bars read from a burst
type TimedBurst = { startTime: number; endTime: number };

export type BurstEdge = 'start' | 'end';

export interface BurstBar<B> {
  burst: B;
  rect: Rect;
}

// How far from an end a press still grabs that end, in game pixels
const HANDLE = 6;

// Each burst inside the window, with its bar `{x, y, width, height}`
export function burstTimelineBars<B extends TimedBurst>(
  bursts: readonly B[] | null | undefined, timeline: Rect, { startTime, endTime }: Pick<TimelineWindow, 'startTime' | 'endTime'>
): BurstBar<B>[] {
  const span = endTime - startTime;
  if (!(span > 0)) return [];
  const xAt = (t: number): number => timeline.x + timeline.width * ((t - startTime) / span);
  const y = timeline.y + 2;
  const height = timeline.height - 4;
  return (bursts || [])
    .filter(b => b.endTime >= startTime && b.startTime <= endTime)
    .map(burst => {
      const x0 = xAt(Math.max(burst.startTime, startTime));
      const x1 = xAt(Math.min(burst.endTime, endTime));
      return { burst, rect: { x: x0, y, width: Math.max(1, x1 - x0), height } };
    });
}

// The bar under `point` and which end (null for the middle), checking the last drawn first
export function burstTimelineAt<B>(point: Point, bars: readonly BurstBar<B>[]): { burst: B; edge: BurstEdge | null } | null {
  for (let i = bars.length - 1; i >= 0; i--) {
    const { burst, rect } = bars[i];
    if (point.y < rect.y || point.y > rect.y + rect.height) continue;
    if (point.x < rect.x - HANDLE || point.x > rect.x + rect.width + HANDLE) continue;
    const nearStart = Math.abs(point.x - rect.x) <= HANDLE;
    const nearEnd = Math.abs(point.x - (rect.x + rect.width)) <= HANDLE;
    // If a bar is too short to tell its ends apart, it takes the nearer one
    const edge: BurstEdge | null = nearStart && nearEnd
      ? (point.x - rect.x < rect.x + rect.width - point.x ? 'start' : 'end')
      : nearStart ? 'start' : nearEnd ? 'end' : null;
    if (edge || (point.x >= rect.x && point.x <= rect.x + rect.width)) return { burst, edge };
  }
  return null;
}

// The time that `x` is at in the window
export function timelineTimeAt(x: number, timeline: Rect, { startTime, endTime }: Pick<TimelineWindow, 'startTime' | 'endTime'>): number {
  const p = Math.min(1, Math.max(0, (x - timeline.x) / timeline.width));
  return startTime + p * (endTime - startTime);
}

// The burst with its `edge` moved to `time`, kept at least `minLength` long (the end
// never goes past the start, and the start never goes past the end)
export function moveBurstEdge<B extends TimedBurst>(burst: B, edge: BurstEdge, time: number, minLength: number): B {
  if (edge === 'start') return { ...burst, startTime: Math.min(time, burst.endTime - minLength) };
  return { ...burst, endTime: Math.max(time, burst.startTime + minLength) };
}
