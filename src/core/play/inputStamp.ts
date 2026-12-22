// Works out a key event's judged time from the event's own timestamp
// The handler can run well after the key moved, because drawing a frame holds up the event queue

// When a frame was judged, as a performance.now() time, and its judgment clock in whole ms
export interface FrameStamp {
  perf: number;
  ms: number;
}

// What a frame leaves for notBeforeFrame, only if it settled misses
// A frame that didn't settle misses might have a clock still left over from the last attempt
export const frameStamp = (settled: boolean, perf: number, ms: number): FrameStamp | null =>
  (settled ? { perf, ms } : null);

// After this long without a frame, such as a pause or a retry, the song clock might have been reset
const SAME_STRETCH_MS = 100;

// The event's performance.now() time, where a missing or future timestamp counts as now
export function eventPerfTime(event: { timeStamp: number }, now: number = performance.now()): number {
  const t = event.timeStamp;
  return Number.isFinite(t) && t > 0 && t <= now ? t : now;
}

// An input's judged time in ms, never earlier than the last judged frame
// Otherwise the replay, which runs in timestamp order, would see the press before the misses
// that live play already settled, and the server would count a hit
export function notBeforeFrame(ms: number, eventPerf: number, frame: FrameStamp | null): number {
  if (!frame || eventPerf - frame.perf > SAME_STRETCH_MS) return ms;
  return Math.max(ms, frame.ms);
}
