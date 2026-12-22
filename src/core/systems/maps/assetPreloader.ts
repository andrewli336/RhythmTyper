// Loads a map's audio, background, video, notes and hitsounds before gameplay starts
import { normalizeTimingPoints } from './timingUtils';
import { decodeSongAudio } from '../audio/audioUtils';
import { loadAudioBlob, loadDifficulty, loadVideoUrl, loadHitsounds, loadBackgroundImage } from './mapAssets';
import { audioFilenameFor, timingPointsFor } from './difficultyFiles';
import { getMimeType } from '../../../../shared/mimeTypes';
import type { TimingPoint } from '../../../types/notes';
import type { DifficultyMeta, LibraryMap, LoadedDifficulty } from './mapParts';
import type { HitsoundBuffers } from './rtmAssets';

// The map and difficulty a play starts with
export interface MapSelection {
  map: LibraryMap;
  difficulty: DifficultyMeta;
}

// The difficulty being played: its data row, with the timing of the song it plays
export type GameDifficultyData = LoadedDifficulty & { timingPoints: TimingPoint[] };

export interface GameAssets {
  map: LibraryMap;
  difficulty: LoadedDifficulty;
  audioBuffer: AudioBuffer | null;
  audioUrl: string | null;
  backgroundImage: HTMLImageElement | null;
  videoElement: HTMLVideoElement | null;
  // Seconds
  videoStartTime: number;
  difficultyData: GameDifficultyData | null;
  hitsoundsData: HitsoundBuffers | null;
}

// Safari before 14.1
type WindowWithWebkitAudio = Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };

// The map's note rows aren't in storage, so the library we have in memory is out of date
export class MissingMapError extends Error {
  mapsetId: string | undefined;

  constructor(mapsetId: string | undefined) {
    super('Map is no longer stored');
    this.name = 'MissingMapError';
    this.mapsetId = mapsetId;
  }
}

class AssetPreloader {
  loadedAssets: GameAssets | null = null;
  // From 0 to 1
  loadingProgress = 0;
  isLoading = false;
  audioContext: AudioContext | null = null;
  // The last preload's video blob URL, read all play long, so the next preload revokes it
  _previousVideoUrl: string | null = null;

  async preloadGameAssets(mapSelection: MapSelection): Promise<GameAssets | null> {
    // Wait out a load already running, then load this selection, since that one may be another map
    if (this.isLoading) {
      while (this.isLoading) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      return this.preloadGameAssets(mapSelection);
    }

    this.isLoading = true;
    this.loadingProgress = 0;
    // Each asset's share of the progress bar, which a failed one doesn't add
    const progress = (weight: number) => { this.loadingProgress += weight; };

    try {
      const map = mapSelection.map;

      // If there's no note row, the library is out of date (another tab replaced or deleted the map)
      const difficulty = await loadDifficulty(map, mapSelection.difficulty);
      if (!difficulty) throw new MissingMapError(map?.mapsetId);

      if (this._previousVideoUrl) {
        URL.revokeObjectURL(this._previousVideoUrl);
        this._previousVideoUrl = null;
      }

      const assets: GameAssets = {
        map,
        difficulty,
        audioBuffer: null,
        audioUrl: null,
        backgroundImage: null,
        videoElement: null,
        videoStartTime: 0,
        difficultyData: null,
        hitsoundsData: null
      };

      const storedAudio = await loadAudioBlob(map, difficulty);
      if (storedAudio) {
        try {
          await this.closeAudioContext();
          try {
            this.audioContext = new (window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext!)({
              sampleRate: 48000
            });
          } catch (e) {
            console.error(e);
            throw new Error('Failed to create audio context');
          }

          const audioArrayBuffer = await storedAudio.arrayBuffer();
          // decodeAudioData detaches the buffer, so keep a copy for the blob
          const audioArrayBufferForBlob = audioArrayBuffer.slice(0);
          assets.audioBuffer = await decodeSongAudio(this.audioContext, audioArrayBuffer);

          const mimeType = getMimeType(audioFilenameFor(map, difficulty) || '');
          const audioBlob = new Blob([audioArrayBufferForBlob], { type: mimeType.startsWith('audio/') ? mimeType : 'audio/mpeg' });
          assets.audioUrl = URL.createObjectURL(audioBlob);
          progress(0.35);
        } catch (error) {
          console.error(error);
        }
      }

      // loadBackgroundImage revokes its own object URL
      try {
        assets.backgroundImage = await loadBackgroundImage(map, difficulty);
        progress(0.2);
      } catch (error) {
        console.error(error);
      }

      const videoSource = await loadVideoUrl(map, difficulty);
      if (videoSource) {
        try {
          const video = document.createElement('video');
          video.muted = true; // Muted so autoplay is allowed
          video.loop = true;
          video.playsInline = true;
          // It's ours to revoke, and the next preload does that
          this._previousVideoUrl = videoSource.url;
          video.src = videoSource.url;

          await new Promise<void>((resolve, reject) => {
            const handleCanPlay = () => {
              clearTimeout(timeout);
              resolve();
            };
            const handleError = (e: Event) => {
              clearTimeout(timeout);
              console.error(e);
              reject(e);
            };
            video.addEventListener('canplaythrough', handleCanPlay, { once: true });
            video.addEventListener('error', handleError, { once: true });
            video.load();
            const timeout = setTimeout(() => {
              video.removeEventListener('canplaythrough', handleCanPlay);
              video.removeEventListener('error', handleError);
              reject(new Error('Video loading timeout'));
            }, 10000);
          });

          assets.videoElement = video;
          assets.videoStartTime = (videoSource.videoStartTime || 0) / 1000;
          progress(0.15);
        } catch (error) {
          console.error(error);
        }
      } else {
        progress(0.15);
      }

      if (!Array.isArray(difficulty.notes)) {
        throw new Error('Invalid difficulty data: missing or invalid notes array');
      }

      // The loader cache can hold objects the current parser never saw, so normalise them
      assets.difficultyData = { ...difficulty, timingPoints: normalizeTimingPoints(timingPointsFor(map, difficulty)) };
      progress(0.15);

      try {
        assets.hitsoundsData = map.hasCustomHitsounds ? await loadHitsounds(map) : null;
      } catch (error) {
        console.error(error);
        // The default hitsounds play instead
      }
      this.loadingProgress = 1.0;

      this.loadedAssets = assets;
      return assets;
    } catch (error) {
      console.error(error);
      throw error;
    } finally {
      this.isLoading = false;
    }
  }

  // Dropped straight away, so a preload that starts in the meantime keeps its own
  async closeAudioContext(): Promise<void> {
    const context = this.audioContext;
    this.audioContext = null;
    if (context && context.state !== 'closed') {
      try {
        await context.close();
      } catch {
        // It's already closing
      }
    }
  }

  getLoadingProgress(): number {
    return this.loadingProgress;
  }

  reset(): void {
    this.isLoading = false;
    void this.closeAudioContext();
    this.loadedAssets = null;
    this.loadingProgress = 0;
  }
}

export const assetPreloader = new AssetPreloader();