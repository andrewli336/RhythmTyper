// The entry point for scripts/build-headless-replay.ts, so this is what the Node bundle exports
export { judgeReplay } from '../src/core/systems/replays/headlessReplay';
export { notesToSeconds, typingSectionsToSeconds } from '../src/core/systems/maps/rtmTiming';
// The difficulty that pp is calculated on for a play with unranked mods
// functions/src/score/unrankedPP.ts uses it
export { playedDifficulty } from '../src/core/systems/gameplay/playedDifficulty';
