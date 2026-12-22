// The judgment clock's offset: the player's audio offset plus the map's online offset
// The online offset is in song time, so speed mods don't scale it
// Gameplay reads this instead of timing.audioOffset
//
// timing.releaseOffset is POSITIVE ONLY, since a negative one would shorten every hold

import settingsManager from '../managers/settingsManager';
import { audioManager } from '../managers/audioManager';
import { effectiveAudioOffsetMs } from '../systems/timing/timingOffset';
import { getLimits, clampToLimits } from '../../constants/settingLimits';

let activeOnlineOffsetMs = 0;

export const setActiveOnlineOffset = (ms: number | null | undefined): void => {
  activeOnlineOffsetMs = Number.isFinite(ms) ? ms! : 0;
};

export const clearActiveOnlineOffset = (): void => {
  activeOnlineOffsetMs = 0;
};

export const getAudioOffsetMs = (): number => effectiveAudioOffsetMs(
  settingsManager.get('timing.audioOffset'),
  settingsManager.get('timing.onlineOffsets'),
  activeOnlineOffsetMs,
  // The rate every caller scales this result by
  audioManager.getPlaybackRate(),
);

// Clamped, since saved settings aren't validated on load
export const getReleaseLatencyMs = (): number =>
  clampToLimits(settingsManager.get('timing.releaseOffset'), getLimits('timing', 'releaseOffset', true));

// The map's online offset in song seconds, for sounds placed on the music
// It leaves out the player's offset, which is about latency, not a position in the song
export const getMapOffsetSec = (): number =>
  settingsManager.get('timing.onlineOffsets') ? activeOnlineOffsetMs / 1000 : 0;
