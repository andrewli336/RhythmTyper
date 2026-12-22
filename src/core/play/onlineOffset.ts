// The judgment clock's offset: the player's audio offset, plus the map's online offset and
// the player's own offset for that map (see mapOffsets.ts)
// Both map offsets are in song time, so speed mods don't scale them
// Gameplay reads this instead of timing.audioOffset
//
// timing.releaseOffset is POSITIVE ONLY, since a negative one would shorten every hold

import settingsManager from '../managers/settingsManager';
import { audioManager } from '../managers/audioManager';
import { effectiveAudioOffsetMs } from '../systems/timing/timingOffset';
import { getMapOffset, setMapOffset } from './mapOffsets';
import { getLimits, clampToLimits } from '../../constants/settingLimits';

let activeOnlineOffsetMs = 0;
// The map being played, or null in replays and test-play, which leave the player's offset out
let activeMapsetId: string | null = null;

export const setActiveMapOffsets = (onlineMs: number | null | undefined, mapsetId: string | null): void => {
  activeOnlineOffsetMs = Number.isFinite(onlineMs) ? onlineMs! : 0;
  activeMapsetId = mapsetId;
};

export const clearActiveMapOffsets = (): void => setActiveMapOffsets(0, null);

export const getActiveMapOffset = (): number => getMapOffset(activeMapsetId);

// Nudges the player's offset for the map being played, straight away
export const nudgeActiveMapOffset = (deltaMs: number): void => {
  if (!activeMapsetId) return;
  const limits = getLimits('timing', 'audioOffset', settingsManager.get('game.extendedLimits'));
  setMapOffset(activeMapsetId, clampToLimits(getActiveMapOffset() + deltaMs, limits));
};

// The Online offsets setting only turns off the ranking team's part
const getMapOffsetMs = (): number =>
  (settingsManager.get('timing.onlineOffsets') ? activeOnlineOffsetMs : 0) + getActiveMapOffset();

export const getAudioOffsetMs = (): number => effectiveAudioOffsetMs(
  settingsManager.get('timing.audioOffset'),
  getMapOffsetMs(),
  // The rate every caller scales this result by
  audioManager.getPlaybackRate(),
);

// Clamped, since saved settings aren't validated on load
export const getReleaseLatencyMs = (): number =>
  clampToLimits(settingsManager.get('timing.releaseOffset'), getLimits('timing', 'releaseOffset', true));

// The map's offset in song seconds, for sounds placed on the music
// It leaves out the player's audio offset, which is about latency, not a position in the song
export const getMapOffsetSec = (): number => getMapOffsetMs() / 1000;
