// The watch speed slider changes the audio rate but not nativePlaybackRate
// So effects timed by the wall clock scale their age by the ratio, which is 1 in live play

// Falls back to the live audio rate until the engine has recorded it
type RateState = { nativePlaybackRate?: number | null } | null | undefined;

export const getNativePlaybackRate = (engineState: RateState, liveRate = 1): number =>
  engineState?.nativePlaybackRate ?? (liveRate || 1);

export const getViewSpeed = (engineState: RateState, liveRate = 1): number =>
  (liveRate || 1) / getNativePlaybackRate(engineState, liveRate);

// Frozen while paused, with `speed` from getViewSpeed
export const getPauseAdjustedAge = (
  startTime: number, pausedDuration: number | null | undefined, now: number, pauseStartTime: number | null | undefined, speed = 1
): number => {
  let age = now - startTime - (pausedDuration || 0);
  if (pauseStartTime) age -= now - pauseStartTime;
  return age * speed;
};
