// Shifts clocks by ms offsets, and the three clocks are NOT interchangeable:
//   judgment = raw - offset(audioOffset)                  — judging, typing windows
//   visual   = raw - offset(audioOffset + visualOffset)   — drawing
//   release  = raw - offset(audioOffset + releaseOffset)  — key releases, hold ends
// The call site picks the clock, so these never read settings
// Offsets are real-world latency, so they scale with playbackRate

// Use this directly when scheduling ahead (autoplay presses at the note's time + offset)
export const offsetSeconds = (offsetMs: number, playbackRate = 1): number => (offsetMs / 1000) * playbackRate;

export const applyOffset = (time: number, offsetMs: number, playbackRate = 1): number => time - offsetSeconds(offsetMs, playbackRate);

// Audio offset plus online offset
// The online offset is in song time, so it's divided by the rate here, and applyOffset's
// ×rate then undoes that
export const effectiveAudioOffsetMs = (
  userOffsetMs: number | null | undefined, onlineOffsetsEnabled: boolean, onlineOffsetMs: number | null | undefined,
  playbackRate = 1
): number =>
  (userOffsetMs || 0)
  + (onlineOffsetsEnabled && Number.isFinite(onlineOffsetMs) ? onlineOffsetMs! / (playbackRate || 1) : 0);

// Inputs are judged on the rounded ms, so a replay (which only has that) judges the same
export const toInputMs = (t: number): number => Math.round(t * 1000);

// The release clock's lag in whole ms of song time, so live play and replays agree
// Left unrounded, the lag under HT put them 0.5ms apart
export const releaseLagMsAt = (offsetMs: number, rate = 1): number => Math.round(offsetMs * rate);

// An input's timestamp in seconds, a press on the judgment clock and a release on the release clock
export interface InputStamp {
  judgedAt?: number | null;
  releasedAt?: number | null;
}

// Both clocks at an input's timestamp
// A release's stamp plus the lag is its keyup on the judgment clock, which only holds because
// release stamps are never clamped
export const clocksAtInput = (
  { judgedAt, releasedAt }: InputStamp, lagMs: number
): { now: number; releaseNow: number } => (judgedAt != null
  ? { now: judgedAt, releaseNow: (toInputMs(judgedAt) - lagMs) / 1000 }
  : { now: (toInputMs(releasedAt!) + lagMs) / 1000, releaseNow: releasedAt! });
