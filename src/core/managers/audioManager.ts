// The Web Audio manager for playback and timing (a singleton), working through ./audio/

import { timingSystem } from '../systems/timing/timingSystem';
import { getBeatDuration } from '../systems/editor/timing/timingHelpers';
import { soundManager } from './soundManager';
import settingsManager from "../managers/settingsManager";

import { TimeTracker } from './audio/timeTracker';
import { SoundTouchPlayer } from './audio/soundTouchPlayer';
import { StandardPlayer } from './audio/standardPlayer';
import { PlaybackController } from './audio/playbackController';
import { AudioInitializer } from './audio/audioInitializer';
import { gameLoop } from './gameLoop';
import { holdLoopManager } from './holdLoopManager';
import { PLAYBACK_SPEED } from '../../constants/ui/editorOptions';
import type { TimeUpdateCallback } from './audio/timeTracker';
import type { TimingPoint } from '../../types/notes';
import type { ScheduledSoundTouchNode } from '../../../vendor/soundtouch/scheduled-soundtouch-audio-node';

type Timer = ReturnType<typeof setTimeout>;

class AudioManager {
  audioContext: AudioContext | null;
  audioBuffer: AudioBuffer | null;
  source: AudioBufferSourceNode | null;
  isPlaying: boolean;
  isPaused: boolean;
  startTime: number;
  pauseTime: number;
  currentTime: number;
  currentOffset: number;
  duration: number;
  audioEndedNaturally: boolean;
  preservePitch: boolean;
  musicVolumeOverride: number | null;
  audioUrl: string | null;
  audioStartTimer: Timer | null;
  metronomeStartTimer: Timer | null;
  seekResumeTimer: Timer | null;
  metronomeEnabled: boolean;
  downbeatEnabled: boolean;
  currentTimingPoints: TimingPoint[];
  beatTolerance: number;
  playbackRate: number;
  gainNode: GainNode | null;
  soundTouchNode: ScheduledSoundTouchNode | null;
  workletReady: boolean;
  workletContext: AudioContext | null;
  timeTracker: TimeTracker;
  soundTouchPlayer: SoundTouchPlayer;
  standardPlayer: StandardPlayer;
  playbackController: PlaybackController;
  audioInitializer: AudioInitializer;

  // The playback paths set this, not this file
  declare scheduledButNotStarted?: boolean;
  // The song file that's loaded, so the editor can tell whether a difficulty needs a different one
  declare loadedFile?: Blob | null;
  declare waveformPeaks?: Float32Array | null;
  declare waveformBucketSize?: number;
  declare waveformSampleRate?: number;
  declare waveformDuration?: number;
  declare waveformPending?: boolean;
  declare _waveformToken?: number;

  constructor() {
    this.audioContext = null;
    this.audioBuffer = null;
    this.source = null;
    this.isPlaying = false;
    this.isPaused = false;
    this.startTime = 0;
    this.pauseTime = 0;
    this.currentTime = 0;
    this.currentOffset = 0;
    this.duration = 0;
    this.audioEndedNaturally = false;

    this.preservePitch = false;
    // The editor's music volume (0-1), which skips the music volume setting but not master
    this.musicVolumeOverride = null;
    this.audioUrl = null; // The song's blob URL that gameplay hands over, which gets revoked here
    this.audioStartTimer = null; // schedulePlay's "the audio has started" switch
    this.metronomeStartTimer = null; // schedulePlay's metronome start
    this.seekResumeTimer = null; // seekTo's delayed play() while it's playing

    this.metronomeEnabled = false;
    this.downbeatEnabled = true;
    this.currentTimingPoints = [];
    this.beatTolerance = 0.05;

    this.playbackRate = 1.0;

    this.gainNode = null;

    this.soundTouchNode = null;
    this.workletReady = false;
    this.workletContext = null; // the context the worklet module was added to

    settingsManager.init();

    this.timeTracker = new TimeTracker(this);
    this.soundTouchPlayer = new SoundTouchPlayer(this);
    this.standardPlayer = new StandardPlayer(this);
    this.playbackController = new PlaybackController(this);
    this.audioInitializer = new AudioInitializer(this);
  }

  async init(): Promise<boolean> {
    return this.audioInitializer.init();
  }

  async loadAudioFile(file: Blob) {
    return this.audioInitializer.loadAudioFile(file);
  }

  setTimingPoints(timingPoints: TimingPoint[] | null | undefined) {
    this.currentTimingPoints = timingPoints || [];
  }

  setMetronomeEnabled(enabled: boolean) {
    this.metronomeEnabled = enabled;
    timingSystem.setMetronomeEnabled(enabled);

    if (enabled && this.isPlaying) {
      this.startMetronome();
    } else if (!enabled) {
      timingSystem.stopMetronome();
    }
  }

  setDownbeatEnabled(enabled: boolean) {
    this.downbeatEnabled = enabled;
    timingSystem.setDownbeatEnabled(enabled);
  }

  setMetronomeVolume(volume: number) {
    // timingSystem takes 0-1, not 0-100
    timingSystem.setTickVolume(volume / 100);
  }

  // The editor's snap preview tick, straight to the output and not the metronome
  playMetronomeTick(volume = 0.6) {
    const ctx = this.audioContext;
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const duration = 0.05;
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      oscillator.frequency.value = 800;
      oscillator.type = 'sine';
      gainNode.gain.setValueAtTime(volume * 0.5, now);
      gainNode.gain.exponentialRampToValueAtTime(0.01, now + duration);
      oscillator.start(now);
      oscillator.stop(now + duration);
    } catch (error) {
      console.error(error);
    }
  }

  startMetronome() {
    if (!this.metronomeEnabled) return;

    timingSystem.setBeatCallback((beatInfo) => {
      const currentAudioTime = this.getCurrentTime();
      const timeDiff = Math.abs(currentAudioTime - (beatInfo.nextBeatTime - getBeatDuration(beatInfo.timingPoint)));

      if (timeDiff < this.beatTolerance && this.onTimeUpdate) {
        this.onTimeUpdate({ ...this.getPlaybackState(), beatInfo });
      }
    });

    timingSystem.startMetronome();
  }

  async play(startOffset = 0): Promise<boolean> {
    return this.playbackController.play(startOffset);
  }

  schedulePlay(delayInSeconds: number) {
    return this.playbackController.schedulePlay(delayInSeconds);
  }

  playStandard(startOffset = 0) {
    return this.standardPlayer.playStandard(startOffset);
  }

  async playSoundTouch(startOffset = 0) {
    return this.soundTouchPlayer.playSoundTouch(startOffset);
  }

  pause() {
    return this.playbackController.pause();
  }

  isPausedPastAudioEnd() {
    return this.playbackController.isPausedPastAudioEnd();
  }

  resumeVirtualClock() {
    return this.playbackController.resumeVirtualClock();
  }

  stop() {
    return this.playbackController.stop();
  }

  reset() {
    return this.playbackController.reset();
  }

  seekTo(time: number) {
    return this.playbackController.seekTo(time);
  }

  setPlaybackRate(rate: number) {
    return this.playbackController.setPlaybackRate(rate);
  }

  setPreservePitch(preserve: boolean) {
    return this.playbackController.setPreservePitch(preserve);
  }

  getCurrentTime() {
    return this.timeTracker.getCurrentTime();
  }

  songTimeAt(perfMs: number) {
    return this.timeTracker.songTimeAt(perfMs);
  }

  contextTime() {
    return this.timeTracker.contextTime();
  }

  readClock() {
    return this.timeTracker.readClock();
  }

  getPlaybackState() {
    return this.timeTracker.getPlaybackState();
  }

  // The GameLoop subscription drives timeTracker.update()
  startTimeTracking() {
    this.subscribeToGameLoop();
  }

  stopTimeTracking() {
    gameLoop.unsubscribe('audio');
  }

  setTimeUpdateCallback(callback: TimeUpdateCallback | null) {
    return this.timeTracker.setTimeUpdateCallback(callback);
  }

  getTimeUpdateCallback() {
    return this.timeTracker.getTimeUpdateCallback();
  }

  // The callback lives on timeTracker, and the pause/seek notifications read it from here
  get onTimeUpdate(): TimeUpdateCallback | null {
    return this.timeTracker.onTimeUpdate;
  }

  subscribeToGameLoop() {
    if (gameLoop.hasSubscriber('audio')) return;

    gameLoop.subscribe('audio', (frameData) => {
      if (this.metronomeEnabled && this.isPlaying) {
        timingSystem.update(frameData.beatInfo);
      }

      if (this.isPlaying) {
        this.timeTracker.update(frameData.beatInfo);
      }
    }, 10);  // priority 10 runs before drawing

    gameLoop.start();
  }

  updateTiming(bpm: number, offset = 0) {
    this.setTimingPoints([{
      id: 'main',
      time: offset / 1000,
      bpm,
      offset,
      timeSignature: [4, 4],
    }]);
  }

  getPlaybackRate() {
    return this.playbackRate;
  }

  // This playback's gain (0-1), not getEffectiveMusicVolume() (0-100, menu music)
  getPlaybackMusicGain(): number {
    if (this.musicVolumeOverride !== null) {
      const master01 = settingsManager.get('audio', 'masterVolume') / 100;
      return master01 * this.musicVolumeOverride;
    }
    return settingsManager.getEffectiveMusicVolume() / 100;
  }

  // The editor's own music volume (0-1), applied to whatever's playing
  setMusicVolumeOverride(volume01: number) {
    this.musicVolumeOverride = Math.max(0, Math.min(1, volume01));
    this.applyMusicVolume();
  }

  clearMusicVolumeOverride() {
    this.musicVolumeOverride = null;
    this.applyMusicVolume();
  }

  applyMusicVolume() {
    if (this.gainNode && this.audioContext) {
      this.gainNode.gain.setValueAtTime(this.getPlaybackMusicGain(), this.audioContext.currentTime);
    }
  }

  isSoundTouchAvailable() {
    return this.workletReady;
  }

  snapToCommonRate(targetRate: number): number {
    return PLAYBACK_SPEED.commonRates.reduce((closest, rate) =>
      Math.abs(targetRate - rate) < Math.abs(targetRate - closest) ? rate : closest);
  }

  playButtonsound() {
    return soundManager.playButtonsound();
  }

  stopHoldLoop() {
    holdLoopManager.stopAllLoops();
  }

  dispose() {
    // stop() also stops time tracking and the metronome
    this.stop();
    soundManager.dispose();

    if (this.gainNode) {
      this.gainNode.disconnect();
      this.gainNode = null;
    }

    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close().catch((error) => console.error(error));
    }

    if (this.audioUrl) {
      URL.revokeObjectURL(this.audioUrl);
      this.audioUrl = null;
    }

    this.workletReady = false;
    this.workletContext = null;
    this.audioContext = null;
    this.audioBuffer = null;
    this.source = null;
    this.currentTimingPoints = [];
  }

  updateVolumes() {
    this.setMetronomeVolume(settingsManager.getEffectiveMetronomeVolume());
  }
}

export type { AudioManager };
export const audioManager = new AudioManager();
