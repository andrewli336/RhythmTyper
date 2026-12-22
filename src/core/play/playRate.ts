// How a play's audio is set up, the same on start and on retry

import { audioManager } from '../managers/audioManager';
import { noteAttemptProgress } from '../systems/gameplay/attemptTracking';
import type { EngineRef } from '../systems/gameplay/engineState';
import type { GameplayConfig } from '../systems/gameplay/gameplayConfig';
import type { TimeUpdateCallback } from '../managers/audio/timeTracker';

export interface PlayRate {
  playbackRate: number;
  preservesPitch: boolean;
}

// What the speed mods set in modsManager.applyModEffects's output
interface ModifiedSettings {
  playbackRate?: unknown;
  preservesPitch?: unknown;
}

// Marks the audio as started, and pauses it if the player paused while startup waited
// Otherwise the song would play behind the pause menu
// handleResume waits on `audioScheduled` for the same reason
export const markAudioStarted = (engineRef: EngineRef): void => {
  engineRef.current.flags.audioScheduled = true;
  if (engineRef.current.state.time.pauseStartTime) audioManager.pause();
};

// Schedules the play's audio after `delay` seconds, or returns false
export const scheduleStartAudio = (engineRef: EngineRef, delay: number): boolean => {
  if (!audioManager.schedulePlay(delay)) return false;
  markAudioStarted(engineRef);
  return true;
};

// The audio time callback that runs every frame, without React state
// It merges into the time state, since replacing it would lose pauseStartTime
// and restart the elapsed clock
export const makeTimeUpdateCallback = (engineRef: EngineRef): TimeUpdateCallback => (playbackState) => {
  if (playbackState && typeof playbackState.currentTime === 'number') {
    engineRef.current.state.time = {
      ...engineRef.current.state.time,
      isPlaying: playbackState.isPlaying || false,
      isPaused: playbackState.isPaused || false,
      currentTime: playbackState.currentTime,
    };
    // How far the attempt got, for playtime (attemptTracking.ts)
    noteAttemptProgress(engineRef.current.state.attempt, playbackState.currentTime);
  }
};

// The custom rate if rate change is on, otherwise the speed mod's (DT/HT keep the pitch, NC/DC don't)
const resolvePlayRate = (
  config: Pick<GameplayConfig, 'rateChangeEnabled' | 'customPlaybackRate' | 'preservePitch'>, modifiedSettings: ModifiedSettings,
): PlayRate => ({
  playbackRate: config.rateChangeEnabled
    ? config.customPlaybackRate
    : ((modifiedSettings.playbackRate as number) || 1.0),
  preservesPitch: config.rateChangeEnabled
    ? config.preservePitch
    : ((modifiedSettings.preservesPitch as boolean) || false),
});

// Sets the rate and records it as the play's own rate, which the replay watch speed shouldn't change
// The pitch mode is set FIRST, so the rate change picks the right playback path
export const applyPlayRate = (
  engineRef: EngineRef, config: Pick<GameplayConfig, 'rateChangeEnabled' | 'customPlaybackRate' | 'preservePitch'>,
  modifiedSettings: ModifiedSettings,
): PlayRate => {
  const rate = resolvePlayRate(config, modifiedSettings);
  audioManager.setPreservePitch(rate.preservesPitch);
  audioManager.setPlaybackRate(rate.playbackRate);
  engineRef.current.state.nativePlaybackRate = rate.playbackRate;
  return rate;
};

// Waits up to 3s for a needed SoundTouch worklet, or returns false (the pitch will change)
export const waitForSoundTouch = async ({ playbackRate, preservesPitch }: PlayRate): Promise<boolean> => {
  if (!preservesPitch || playbackRate === 1.0) return true;
  const maxWaitTime = 3000;
  const startWait = Date.now();
  while (!audioManager.isSoundTouchAvailable() && (Date.now() - startWait) < maxWaitTime) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return audioManager.isSoundTouchAvailable();
};
