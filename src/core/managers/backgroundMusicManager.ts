// Background music for the menu and map selection (a singleton)
import settingsManager from "../managers/settingsManager";
import { audioFilenameFor } from '../systems/maps/difficultyFiles';
import { claimVisibility } from './visibilityOwner';
import { loadAndPlay, discardAudio } from './backgroundMusic/songLoader';
import * as fade from './backgroundMusic/fade';
import * as muffle from './backgroundMusic/muffle';
import type { MapAssetsSource } from '../systems/maps/mapAssets';
import type { DifficultyFilesSource } from '../systems/maps/difficultyFiles';

// A map the way the menu player takes it: a library map, or an online one with its song's URL
export type MusicMap = MapAssetsSource & { id?: string; audioUrl?: string | null };

// A map and difficulty picked in song select (gameplay's selectedMap)
export interface MusicSelection {
  map: MusicMap;
  difficulty?: DifficultyFilesSource | null;
}

export interface PlayMapOptions {
  // Which difficulty's song, since a difficulty can have its own
  difficulty?: DifficultyFilesSource | null;
  forceReplay?: boolean;
  fadeIn?: boolean;
  fadeInDuration?: number;
  // A multiplier on top of the music volume setting
  volume?: number;
  startAtPreview?: boolean;
  // In seconds, overriding the preview point
  startTime?: number | null;
  playbackRate?: number;
  preservesPitch?: boolean;
  audioUrl?: string | null;
}

export interface PlayRequest {
  map: MusicMap | null | undefined;
  options: PlayMapOptions;
  requestId: number;
  // Came in while another load was running, so it waits out a burst first
  coalesced: boolean;
}

interface PlaybackRateRequest {
  playbackRate: number;
  preservesPitch: boolean;
}

interface LoadingSong {
  mapsetId: string | undefined;
  audioName: string | null;
  rate?: PlaybackRateRequest;
}

// The element this plays, with the blob: URL it made (and has to revoke), if there is one
export type MusicAudio = HTMLAudioElement & { _mintedUrl?: string };

class BackgroundMusicManager {
  currentAudio: MusicAudio | null;
  currentMap: MusicMap | null;
  currentAudioName: string | null;
  fadeInterval: ReturnType<typeof setInterval> | null;
  audioContext: AudioContext | null;
  source: MediaElementAudioSourceNode | null;
  sourceAudioElement: HTMLAudioElement | null;
  gainNode: GainNode | null;
  filterNode: BiquadFilterNode | null;
  userPaused: boolean;
  playRequestId: number;
  pendingRequest: PlayRequest | null;
  _isDraining: boolean;
  loadingSong: LoadingSong | null;
  autoPausedByVisibility: boolean;
  onResumeCallback: (() => void) | null;
  volumeMultiplier: number;

  constructor() {
    this.currentAudio = null;
    this.currentMap = null;
    // A difficulty can have its own song
    this.currentAudioName = null;
    this.fadeInterval = null;
    this.audioContext = null;
    this.source = null;
    this.sourceAudioElement = null;
    this.gainNode = null;
    this.filterNode = null;
    this.userPaused = false;
    // Bumped by every playMap() and stop(), so a running load knows it got replaced
    this.playRequestId = 0;
    // At most one queued request, overwritten so a map you scrolled past never loads
    this.pendingRequest = null;
    this._isDraining = false;
    // The song the drain loop is loading, { mapsetId, audioName }, or null
    this.loadingSong = null;
    this.autoPausedByVisibility = false;
    this.onResumeCallback = null;
    // The current song's multiplier on the music volume setting, kept so a volume change keeps it
    this.volumeMultiplier = 1.0;

    // Claimed on import, so this is the base visibility owner
    claimVisibility('backgroundMusic', hidden => this.handleVisibilityChange(hidden));
  }

  handleVisibilityChange(hidden: boolean) {
    const muteWhenInactive = settingsManager.get('audio.muteWhenInactive');

    if (hidden) {
      if (muteWhenInactive && this.currentAudio && !this.currentAudio.paused && !this.userPaused) {
        this.currentAudio.pause();
        this.autoPausedByVisibility = true;
      }
    } else {
      if (this.autoPausedByVisibility && this.currentAudio && this.currentAudio.paused) {
        this.currentAudio.play().catch(err => console.error(err));
        this.autoPausedByVisibility = false;
      }
    }
  }

  async playMap(map: MusicMap | null | undefined, options: PlayMapOptions = {}) {
    // A request for the song that's already loading joins that load
    // Otherwise song select would restart the song gameplay handed back, at the preview point
    // This only applies when nothing is queued, so picking A, then B, then A again ends on A
    if (!options.forceReplay && !this.pendingRequest && this._isLoadingSongOf(map, options.difficulty)) {
      // The requested rate still applies, since the handed-back song resumes at 1x
      // and this request brings the mods' rate
      if (options.playbackRate !== undefined) {
        this.updatePlaybackRate(options.playbackRate, options.preservesPitch ?? true);
      }
      return;
    }

    const requestId = ++this.playRequestId;

    if (this._isDraining) {
      // Queue it, never drop it, or an earlier map's song keeps playing
      this.pendingRequest = { map, options, requestId, coalesced: true };
      return;
    }

    this._isDraining = true;
    try {
      // A loop, not recursion, so only the newest queued job runs after each load finishes
      let job: PlayRequest | null = { map, options, requestId, coalesced: false };
      while (job) {
        this.loadingSong = {
          mapsetId: job.map?.mapsetId,
          audioName: audioFilenameFor(job.map, job.options.difficulty)
        };
        try {
          // Only this loop owns _isDraining
          await loadAndPlay(this, job);
        } catch (error) {
          // Keep the loop (and every caller that doesn't wait on it) going
          console.error(error);
        } finally {
          this.loadingSong = null;
        }
        job = this.pendingRequest;
        this.pendingRequest = null;
      }
    } finally {
      this._isDraining = false;
    }
  }

  _isLoadingSongOf(map: MusicMap | null | undefined, difficulty: DifficultyFilesSource | null | undefined): boolean {
    return !!this.loadingSong && !!map &&
      this.loadingSong.mapsetId === map.mapsetId &&
      this.loadingSong.audioName === audioFilenameFor(map, difficulty);
  }

  async stop(fadeOut = true, fadeOutDuration = 500) {
    // Invalidate before the currentAudio check, since a load nulls currentAudio while it works
    this.playRequestId++;
    this.pendingRequest = null;

    if (!this.currentAudio) return;

    this.clearFade();

    const release = () => {
      this._teardownCurrentAudio();
      this.currentMap = null;
      this.currentAudioName = null;
      this.userPaused = false;
      this.clearFade();
    };

    if (fadeOut && !this.currentAudio.paused) {
      await new Promise<void>(resolve => {
        this.fadeToVolume(0, fadeOutDuration, () => {
          release();
          resolve();
        });
      });
    } else {
      release();
    }
  }

  pause() {
    if (this.currentAudio && !this.currentAudio.paused) {
      this.currentAudio.pause();
      this.userPaused = true;
      this.autoPausedByVisibility = false;
    }
  }

  resume() {
    if (this.onResumeCallback) {
      this.onResumeCallback();
    }

    if (this.currentAudio && this.currentAudio.paused) {
      this.currentAudio.play().catch(err => {
        console.error(err);
      });
      this.userPaused = false;
    }
  }

  setOnResumeCallback(callback: (() => void) | null) {
    this.onResumeCallback = callback;
  }

  clearOnResumeCallback() {
    this.onResumeCallback = null;
  }

  setVolume(volumeMultiplier = 1.0) {
    this.volumeMultiplier = volumeMultiplier;
    if (this.currentAudio) {
      const targetVolume = (settingsManager.getEffectiveMusicVolume() / 100) * volumeMultiplier;
      this.currentAudio.volume = targetVolume;
    }
  }

  fadeToVolume(targetVolume: number, duration = 1000, onComplete: (() => void) | null = null) {
    fade.fadeToVolume(this, targetVolume, duration, onComplete);
  }

  clearFade() {
    fade.clearFade(this);
  }

  getCurrentMap(): MusicMap | null {
    return this.currentMap;
  }

  isPlayingSongOf(map: MusicMap | null | undefined, difficulty: DifficultyFilesSource | null | undefined = null): boolean {
    return !!this.currentMap &&
      this.currentMap.mapsetId === map?.mapsetId &&
      this.currentAudioName === audioFilenameFor(map, difficulty);
  }

  // The handoff from audioManager
  async playFromTime(map: MusicMap | null | undefined, timeInSeconds: number, options: PlayMapOptions = {}) {
    const playOptions: PlayMapOptions = {
      ...options,
      startTime: Math.max(0, timeInSeconds),
      startAtPreview: false
    };

    await this.playMap(map, playOptions);
  }

  // null if there's no element
  isPlaying(): boolean | null {
    return this.currentAudio && !this.currentAudio.paused;
  }

  isUserPaused(): boolean {
    return this.userPaused;
  }

  updateVolume() {
    this.setVolume(this.volumeMultiplier);
  }

  updatePlaybackRate(playbackRate: number, preservesPitch = true) {
    // A running load was asked for at the old rate, so it picks this one up when it starts
    if (this.loadingSong) this.loadingSong.rate = { playbackRate, preservesPitch };
    if (!this.currentAudio) return;

    // Pitch preservation BEFORE the playback rate
    if ('preservesPitch' in this.currentAudio) {
      this.currentAudio.preservesPitch = preservesPitch;
    }

    this.currentAudio.playbackRate = playbackRate;
  }

  async applyMuffle() {
    return muffle.applyMuffle(this);
  }

  removeMuffle() {
    muffle.removeMuffle(this);
  }

  // The one place currentAudio and its Web Audio nodes get torn down
  _teardownCurrentAudio() {
    if (this.currentAudio) {
      if (this.source) {
        try {
          this.source.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        this.source = null;
        this.sourceAudioElement = null;
      }

      discardAudio(this.currentAudio);
      this.currentAudio = null;
    }

    muffle.resetAudioNodes(this);
  }
}

export type { BackgroundMusicManager };
export const backgroundMusicManager = new BackgroundMusicManager();
