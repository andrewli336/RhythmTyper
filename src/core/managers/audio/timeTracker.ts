// Time tracking for audioManager: the song clock (getCurrentTime(), songTimeAt()),
// getPlaybackState() and the callbacks

import { timingSystem } from '../../systems/timing/timingSystem';
import type { BeatInfo } from '../../systems/timing/timingSystem';
import type { AudioManager } from '../audioManager';
import { AudioClock } from './audioClock';

// What audioManager passes to its time update callback
export interface PlaybackState {
  isPlaying: boolean;
  isPaused: boolean;
  currentTime: number;
  duration: number;
  progress: number;
  metronomeEnabled: boolean;
  downbeatEnabled: boolean;
  playbackRate: number;
  preservePitch: boolean;
  beatInfo: BeatInfo | null;
}

export type TimeUpdateCallback = (state: PlaybackState) => void;

export class TimeTracker {
  manager: AudioManager;
  onTimeUpdate: TimeUpdateCallback | null;
  private clock = new AudioClock();

  constructor(audioManagerRef: AudioManager) {
    this.manager = audioManagerRef;
    this.onTimeUpdate = null;
  }

  // The song clock, read smoothly (audioClock.ts), also stored in manager.currentTime
  getCurrentTime(): number {
    return this.songTimeAtContext(this.contextTimeAt(performance.now()), true);
  }

  // The song time at `perfMs`, a performance.now() time at or before now (like a key's timeStamp)
  songTimeAt(perfMs: number): number {
    if (!this.manager.audioContext || !this.manager.isPlaying || this.manager.isPaused) return this.getCurrentTime();
    return this.songTimeAtContext(this.contextTimeAt(perfMs), false);
  }

  // The context and song times from one reading, since the raw currentTime can be a buffer behind
  readClock(): { contextTime: number; songTime: number } {
    const contextTime = this.contextTimeAt(performance.now());
    return { contextTime, songTime: this.songTimeAtContext(contextTime, true) };
  }

  // The context time now, on the same smoothed clock as getCurrentTime()
  contextTime(): number {
    return this.contextTimeAt(performance.now());
  }

  private contextTimeAt(perfMs: number): number {
    const ctx = this.manager.audioContext;
    return ctx ? this.clock.contextTimeAt(ctx, perfMs) : 0;
  }

  private songTimeAtContext(contextTime: number, store: boolean): number {
    if (!this.manager.audioContext) return 0;

    if (this.manager.isPlaying && !this.manager.isPaused) {
      // currentOffset is the song time at startTime
      // The scheduled starts set it, and the others build it into startTime and leave it 0
      const elapsed = contextTime - this.manager.startTime;
      const elapsedTime = elapsed * this.manager.playbackRate + this.manager.currentOffset;
      if (store) this.manager.currentTime = elapsedTime;

      // Negative is the countdown, always allowed (scheduledButNotStarted may lag after a retry)
      if (elapsed < 0) {
        // Scaled by the rate so approach circles move at the right speed under DT/HT
        return elapsed * this.manager.playbackRate;
      }

      // Once the audio starts, clamp to 0 (but it's allowed to go past the duration)
      return Math.max(0, elapsedTime);
    } else if (this.manager.isPaused) {
      // The saved pause time, so drawing while paused doesn't jump
      return this.manager.pauseTime || this.manager.currentTime || 0;
    }

    return this.manager.currentTime || 0;
  }

  getPlaybackState(): PlaybackState {
    const currentTime = this.getCurrentTime();

    let beatInfo: BeatInfo | null = null;
    if (this.manager.currentTimingPoints && this.manager.currentTimingPoints.length > 0) {
      beatInfo = timingSystem.calculateBeatInfo(this.manager.currentTimingPoints, currentTime, this.manager.playbackRate);
    }

    return this.stateAt(currentTime, beatInfo);
  }

  stateAt(currentTime: number, beatInfo: BeatInfo | null): PlaybackState {
    const m = this.manager;
    return {
      isPlaying: m.isPlaying, isPaused: m.isPaused, currentTime, duration: m.duration,
      progress: m.duration > 0 ? currentTime / m.duration : 0,
      metronomeEnabled: m.metronomeEnabled, downbeatEnabled: m.downbeatEnabled,
      playbackRate: m.playbackRate, preservePitch: m.preservePitch, beatInfo
    };
  }

  // GameLoop calls this every frame with the beatInfo it already worked out
  update(beatInfo: BeatInfo | null = null) {
    if (!this.manager.isPlaying || !this.onTimeUpdate) return;

    const currentTime = this.getCurrentTime();

    const state = this.stateAt(currentTime, beatInfo);

    try {
      this.onTimeUpdate(state);
    } catch (error) {
      console.error(error);
    }
  }

  setTimeUpdateCallback(callback: TimeUpdateCallback | null) {
    this.onTimeUpdate = callback;

    // Call it right away so the UI updates when the callback comes back after test mode
    if (callback) {
      this.validateAndTriggerCallback();
    }
  }

  getTimeUpdateCallback() {
    return this.onTimeUpdate;
  }

  validateAndTriggerCallback() {
    if (!this.onTimeUpdate) {
      // It's fine if no callback is registered, it's optional
      return false;
    }

    try {
      const state = this.getPlaybackState();
      this.onTimeUpdate(state);
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  }
}
