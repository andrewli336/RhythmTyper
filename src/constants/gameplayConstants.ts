// How far ahead miss detection looks each frame, in seconds, and how old a miss must be to be stale
// There's no limit looking back, since a stalled frame would then skip notes and the server
// would refuse the play
export const MISS_DETECTION_WINDOW = 0.4;

// The max hold release offset (timing.releaseOffset, ms), which replays are clamped to as well
export const RELEASE_OFFSET_MAX_MS = 50;

// How close two note times must be to count as the same time, to absorb tiny rounding leftovers
export const NOTE_TIME_EPSILON = 0.001;

// Losing a combo only counts as a combo break once it had reached this, see comboBreak.ts
export const COMBO_BREAK_THRESHOLD = 20;
