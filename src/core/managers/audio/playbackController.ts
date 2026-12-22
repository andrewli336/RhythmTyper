// Playback controls (play/pause/stop/seek/rate) for audioManager

import { timingSystem } from '../../systems/timing/timingSystem';
import { holdLoopManager } from '../holdLoopManager';
import { scheduleSoundTouchPlay, scheduleStandardPlay } from './schedulePlay';
import type { AudioManager } from '../audioManager';

export class PlaybackController {
  manager: AudioManager;

  constructor(audioManagerRef: AudioManager) {
    this.manager = audioManagerRef;
  }

  async play(startOffset = 0): Promise<boolean> {
    // Cancel a seek's pending restart first, even on an early return, or it restarts the song from 0
    this.clearSeekResume();

    if (!this.manager.audioBuffer || !this.manager.audioContext) {
      return false;
    }

    if (this.manager.audioContext.state === 'suspended') {
      try {
        const resumePromise = this.manager.audioContext.resume();
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Audio context resume timeout')), 3000)
        );

        await Promise.race([resumePromise, timeoutPromise]);

        await new Promise(resolve => setTimeout(resolve, 50));
      } catch (error) {
        console.error(error);
        return false;
      }
    }

    if (this.manager.audioContext.state !== 'running') {
      return false;
    }

    try {
      const m = this.manager;
      const resuming = m.isPaused && m.pauseTime != null;
      m.isPaused = false;

      if (resuming) {
        const resumeOffset = m.pauseTime;

        // Paused in the countdown: its clock is in song seconds but schedulePlay takes real ones
        if (resumeOffset < 0) {
          m.pauseTime = 0;
          return this.schedulePlay(-resumeOffset / (m.playbackRate || 1));
        }
        return await this.startSource(resumeOffset);
      }

      this.stop();

      await new Promise(resolve => setTimeout(resolve, 10));

      return await this.startSource(startOffset);
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  async startSource(offset: number): Promise<boolean> {
    if (this.usesSoundTouch(this.manager.playbackRate)) {
      return await this.manager.playSoundTouch(offset);
    }
    return this.manager.playStandard(offset);
  }

  // Whether the current pause happened after the audio finished
  isPausedPastAudioEnd(): boolean {
    const m = this.manager;
    return m.isPaused && m.duration > 0 &&
      typeof m.pauseTime === 'number' && m.pauseTime >= m.duration;
  }

  // Resumes the clock without a source, so after the audio ends later notes and the end check still run
  resumeVirtualClock(): boolean {
    const m = this.manager;
    if (!m.audioContext) return false;

    if (m.audioContext.state === 'suspended') {
      m.audioContext.resume().catch(() => {});
    }

    const resumeOffset = m.pauseTime ?? m.currentTime ?? 0;
    m.isPaused = false;
    m.isPlaying = true;
    m.audioEndedNaturally = true;
    m.scheduledButNotStarted = false;
    // getCurrentTime() = (ctx.currentTime - startTime) * playbackRate
    m.startTime = m.audioContext.currentTime - (resumeOffset / m.playbackRate);
    m.currentOffset = 0;
    m.startTimeTracking();
    return true;
  }

  schedulePlay(delayInSeconds: number): boolean {
    if (!this.manager.audioBuffer || !this.manager.audioContext) {
      return false;
    }

    // A countdown that was paused or retried leaves the previous schedule's timers behind
    this.clearScheduleTimers();

    const schedule = this.usesSoundTouch(this.manager.playbackRate) ? scheduleSoundTouchPlay : scheduleStandardPlay;
    return schedule(this.manager, delayInSeconds);
  }

  // Cancels schedulePlay's timers, which across a paused or retried countdown would mark the
  // next audio as started too early and break rate changes
  clearScheduleTimers() {
    const m = this.manager;
    if (m.audioStartTimer) {
      clearTimeout(m.audioStartTimer);
      m.audioStartTimer = null;
    }
    if (m.metronomeStartTimer) {
      clearTimeout(m.metronomeStartTimer);
      m.metronomeStartTimer = null;
    }
  }

  clearSeekResume(): boolean {
    if (this.manager.seekResumeTimer) {
      clearTimeout(this.manager.seekResumeTimer);
      this.manager.seekResumeTimer = null;
      return true;
    }
    return false;
  }

  pause(): boolean {
    // Pausing between a seek and its 10ms restart cancels the restart
    if (this.clearSeekResume()) {
      timingSystem.stopMetronome();
      return true;
    }

    this.clearScheduleTimers();

    // A SoundTouch start still waiting for its node isn't isPlaying yet, so drop the node or
    // the song starts behind the pause menu
    const pendingNode = this.manager.soundTouchNode;
    if (!this.manager.isPlaying && !this.manager.isPaused && pendingNode && !pendingNode.playing) {
      this.releaseSoundTouchNode();
      this.manager.pauseTime = this.manager.currentTime || 0;
      this.manager.isPaused = true;
      timingSystem.stopMetronome();
      return true;
    }

    const m = this.manager;
    if (!m.isPlaying || m.isPaused) return false;

    // Grab this first, since a real natural end has to survive the pause
    const hadEndedNaturally = m.audioEndedNaturally;

    try {
      const currentPauseTime = m.getCurrentTime();

      if (m.scheduledButNotStarted) {
        this.releaseSource();
        this.releaseSoundTouchNode();
        m.pauseTime = currentPauseTime;
        m.isPlaying = false;
        m.isPaused = true;
        m.scheduledButNotStarted = false;
        // Stopping a SoundTouch node fires onended, which sets this when it shouldn't
        m.audioEndedNaturally = false;
        m.stopTimeTracking();
        timingSystem.stopMetronome();
        return true;
      }

      m.pauseTime = currentPauseTime;
      m.currentTime = currentPauseTime;
      this.releaseSource();
      this.releaseSoundTouchNode();

      // source.stop() fires onended, which sets audioEndedNaturally when it shouldn't
      if (!hadEndedNaturally) {
        m.audioEndedNaturally = false;
      }

      m.isPlaying = false;
      m.isPaused = true;
      m.stopTimeTracking();
      timingSystem.stopMetronome();

      // Stop the hold loops right away instead of waiting for React state updates
      holdLoopManager.stopAllLoops();

      this.notifyTimeUpdate();

      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  stop() {
    this.clearSeekResume();
    this.clearScheduleTimers();

    this.manager.scheduledButNotStarted = false;
    this.releaseSource();
    this.releaseSoundTouchNode();
    this.manager.isPlaying = false;
    this.manager.audioEndedNaturally = false;
    this.manager.stopTimeTracking();
    timingSystem.stopMetronome();

    // Stop the hold loops right away instead of waiting for React state updates
    holdLoopManager.stopAllLoops();
  }

  // Keeps playbackRate and preservePitch, and stop() already cleared the flags
  reset() {
    const m = this.manager;
    this.stop();
    m.isPaused = false;
    m.currentTime = 0;
    m.pauseTime = 0;
    m.startTime = 0;
    m.currentOffset = 0;

    if (m.gainNode) {
      const now = m.audioContext!.currentTime;
      m.gainNode.gain.cancelScheduledValues(now);
      m.gainNode.gain.setValueAtTime(m.getPlaybackMusicGain(), now);
    }
  }

  seekTo(time: number) {
    const m = this.manager;
    // A seek still waiting to restart counts as playing, so a second seek within its 10ms
    // schedules its own (wheel scrolling seeks about 8ms apart)
    const wasPlaying = m.isPlaying || m.seekResumeTimer != null;

    this.stop();
    m.pauseTime = Math.max(0, Math.min(time, m.duration));
    m.isPaused = true;
    m.currentTime = m.pauseTime;
    this.notifyTimeUpdate();

    if (wasPlaying) {
      m.seekResumeTimer = setTimeout(() => {
        m.seekResumeTimer = null;
        void this.play();
      }, 10);
    }
  }

  setPlaybackRate(rate: number) {
    const m = this.manager;
    const validRate = Math.max(0.1, Math.min(4.0, rate));
    const currentTime = m.isPlaying && !m.isPaused && m.audioContext ? m.getCurrentTime() : null;

    m.playbackRate = validRate;

    if (currentTime !== null) {
      // During the countdown, update the rate on the scheduled source instead of
      // restarting (restarting with a negative getCurrentTime() throws)
      if (m.scheduledButNotStarted) {
        m.source?.playbackRate?.setValueAtTime(validRate, m.audioContext!.currentTime);
        if (m.soundTouchNode) {
          m.soundTouchNode.tempo = validRate;
        }
      } else if (this.canChangeRateLive(validRate)) {
        // Change the rate live and rebase the clock, since a restart would freeze it
        m.source?.playbackRate.setValueAtTime(validRate, m.audioContext!.currentTime);
        // The smoothed clock, or the song jumps by up to a buffer
        m.startTime = m.contextTime() - (currentTime - m.currentOffset) / validRate;
      } else {
        // SoundTouch playback, or switching between it and standard, needs a restart
        this.stop();
        void this.play(currentTime);
      }
    }

    this.notifyTimeUpdate();
  }

  usesSoundTouch(rate: number): boolean {
    const m = this.manager;
    return m.preservePitch && rate !== 1.0 && m.workletReady;
  }

  releaseSource() {
    const source = this.manager.source;
    if (!source) return;
    try {
      source.stop();
      source.disconnect();
    } catch {
      // Already stopped, or hasn't started yet
    }
    this.manager.source = null;
  }

  notifyTimeUpdate() {
    if (this.manager.onTimeUpdate) {
      this.manager.onTimeUpdate(this.manager.getPlaybackState());
    }
  }

  releaseSoundTouchNode() {
    const node = this.manager.soundTouchNode;
    if (!node) return;
    try {
      node.stop?.();
      node.disconnect();
    } catch {
      // Already stopped or disconnected
    }
    this.manager.soundTouchNode = null;
  }

  // Whether this rate can change without restarting the song
  // Never with SoundTouch, which has already rendered about 230ms at the old tempo
  // and would put the song up to about 110ms off the clock
  canChangeRateLive(rate: number): boolean {
    const m = this.manager;
    if (m.audioEndedNaturally) return true;
    return !m.soundTouchNode && !!m.source && !this.usesSoundTouch(rate);
  }

  setPreservePitch(preserve: boolean) {
    this.manager.preservePitch = preserve;

    if (this.manager.isPlaying && !this.manager.isPaused) {
      const currentTime = this.manager.getCurrentTime();
      this.stop();
      void this.play(currentTime);
    }

    this.notifyTimeUpdate();
  }
}
