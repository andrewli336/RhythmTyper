// Pause and resume handlers for gameplay

import { audioManager } from '../managers/audioManager';
import { holdLoopManager } from '../managers/holdLoopManager';
import { playSoundWithSkin, type SkinAudioSource } from '../managers/skinAudio';
import type { EngineRef } from '../systems/gameplay/engineState';
import type { SendRunEvent } from './runPhase';

// A React state setter, written out without importing React into core/
export type StateSetter<T> = (value: T | ((prev: T) => T)) => void;

export interface VideoRef {
  current: HTMLVideoElement | null;
}

// Real time, so DT and HT don't change it
const PAUSE_COOLDOWN_MS = 5000;

export function pauseGame({
  engineRef, send, videoRef, showPauseTooltip, setShowPauseTooltip, setPauseMenuIndex,
  setPauseTooltipTriggered, setVideoPlaying, getElapsedTime, hasCooldown
}: {
  engineRef: EngineRef;
  send: SendRunEvent;
  videoRef: VideoRef;
  showPauseTooltip: boolean;
  setShowPauseTooltip: (show: boolean) => void;
  setPauseMenuIndex: (index: number) => void;
  setPauseTooltipTriggered: (triggered: boolean) => void;
  setVideoPlaying: (playing: boolean) => void;
  getElapsedTime: () => number;
  // Only when the player is really playing, not for a replay, autoplay or test-play
  hasCooldown: boolean;
}): void {
  const { lastResumedAt } = engineRef.current.state;
  if (hasCooldown && lastResumedAt !== null && performance.now() - lastResumedAt < PAUSE_COOLDOWN_MS) return;

  if (!send('pause')) return;

  if (showPauseTooltip) {
    setShowPauseTooltip(false);
    try {
      localStorage.setItem('rhythmTyper_hasUsedPause', 'true');
    } catch {
      // Ignore localStorage errors
    }
  }

  if (engineRef.current.timers.pauseTooltipTimeoutId) {
    clearTimeout(engineRef.current.timers.pauseTooltipTimeoutId);
    engineRef.current.timers.pauseTooltipTimeoutId = null;
  }
  setPauseTooltipTriggered(false);

  holdLoopManager.stopAllLoops();

  // Pause whatever isPlaying says, since a pending SoundTouch start or seek restart isn't playing yet
  audioManager.pause();

  setPauseMenuIndex(0);

  // Freeze the elapsed time BEFORE marking the pause, since getElapsedTime returns the frozen value
  engineRef.current.state.elapsedTime = getElapsedTime();
  engineRef.current.state.time.pauseStartTime = Date.now();

  // Freeze the note fade cleanup timers so hit notes don't get removed during the pause
  engineRef.current.state.noteManager?.pause();

  if (videoRef.current) {
    videoRef.current.pause();
    setVideoPlaying(false);
  }
}

export async function handleResume({
  playSound = true, engineRef, videoRef, videoOpacity, videoStartTime = 0, skinContext, send,
  setVideoPlaying
}: {
  playSound?: boolean;
  engineRef: EngineRef;
  videoRef: VideoRef;
  videoOpacity: number;
  // Where the video starts in song seconds (negative is before the audio), as syncVideoPlayback has it
  videoStartTime?: number;
  skinContext: SkinAudioSource | null;
  send: SendRunEvent;
  setVideoPlaying: (playing: boolean) => void;
}): Promise<void> {
  if (engineRef.current.phase !== 'paused') return;

  // Keys let go in the menu are judged first, at the time of the pause
  engineRef.current.callbacks?.flushPausedReleases?.();

  holdLoopManager.stopAllLoops();

  if (engineRef.current.state.time.pauseStartTime) {
    const pauseDuration = Date.now() - engineRef.current.state.time.pauseStartTime;

    engineRef.current.state.judgmentPopups = engineRef.current.state.judgmentPopups.map(popup => ({
      ...popup,
      pausedDuration: popup.pausedDuration + pauseDuration
    }));

    engineRef.current.state.glowHitEffects = engineRef.current.state.glowHitEffects.map(effect => ({
      ...effect,
      pausedDuration: (effect.pausedDuration || 0) + pauseDuration
    }));

    engineRef.current.state.particles = engineRef.current.state.particles.map(particle => ({
      ...particle,
      pausedDuration: (particle.pausedDuration || 0) + pauseDuration
    }));

    engineRef.current.state.noteManager?.resume();

    engineRef.current.state.time.pauseStartTime = null;
  }

  // After the audio ended a restart would rewind to 0, so resume the virtual clock and let the
  // map end check fire
  audioManager.setMetronomeEnabled(false);
  if (engineRef.current.flags.audioScheduled) {
    if (audioManager.isPausedPastAudioEnd()) {
      audioManager.resumeVirtualClock();
    } else {
      await audioManager.play();
    }
  }

  // Only now, since until the song is back a released key is still held for it
  if (send('resume')) engineRef.current.state.lastResumedAt = performance.now();

  if (videoRef.current && videoOpacity > 0) {
    const videoTime = audioManager.getCurrentTime() - videoStartTime;

    if (videoTime >= 0 && videoTime < videoRef.current.duration) {
      videoRef.current.currentTime = videoTime;
      videoRef.current.play().then(() => {
        setVideoPlaying(true);
      }).catch((error) => {
        console.error(error);
      });
    }
  }

  if (playSound) {
    setTimeout(() => playSoundWithSkin('buttonsound', skinContext), 0);
  }
}
