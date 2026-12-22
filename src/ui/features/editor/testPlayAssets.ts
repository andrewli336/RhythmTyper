// Turns the map open in the editor into the loadedAssets GameplayRenderer plays (for editor test-play)

import { audioManager } from '../../../core/managers/audioManager';
import type { GameAssets, GameDifficultyData } from '../../../core/systems/maps/assetPreloader';
import type { LibraryMap, LoadedDifficulty } from '../../../core/systems/maps/mapParts';
import type { HitsoundBuffers } from '../../../core/systems/maps/rtmAssets';
import type { EditorDifficulty, EditorFile, EditorMapData } from '../../../core/systems/editor/editorDocument';

// Only the parts test-play reads
// Notes and sections are passed to gameplay unchanged
export type TestPlayMapData = Pick<EditorMapData, 'metadata'>;
export type TestPlayDifficultyData = Pick<EditorDifficulty, 'name' | 'composedNotes' | 'typingSections'>;

// Anything but a File or an AudioBuffer is refused
export type TestPlayAudio = AudioBuffer | EditorFile;
export type ImageSource = HTMLImageElement | string | Blob | { url?: string };
export type VideoSource = Blob | { file?: Blob; url?: string };

interface TestPlayInput {
  mapData: TestPlayMapData;
  difficultyData: TestPlayDifficultyData;
  audioFile: TestPlayAudio | null | undefined;
  backgroundImage: ImageSource | null;
  startTime: number;
  hitsoundsData: HitsoundBuffers | null;
}

// The GameAssets fields GameplayRenderer reads in test-play
// The image and video are filled in as they load, and there's no audioUrl because the
// audio is already decoded
export interface TestPlayAssets extends Omit<GameAssets, 'audioUrl' | 'videoStartTime' | 'backgroundImage' | 'videoElement'> {
  backgroundImage: ImageSource | HTMLImageElement | null;
  startTime: number;
  testMode: true;
  videoElement?: HTMLVideoElement | null;
  videoUrl?: string | null;
  videoStartTime?: number;
}

// The audio buffer, background and video get filled in afterwards
export function buildTestPlayAssets({ mapData, difficultyData, audioFile, backgroundImage, startTime, hitsoundsData }: TestPlayInput): TestPlayAssets {
  // GameplayRenderer reads notes from difficultyData, and `difficulty` has the same shape
  const withNotes = () => ({
    ...difficultyData,
    name: difficultyData.name || 'Test Difficulty',
    notes: difficultyData.composedNotes || [],
    composedNotes: difficultyData.composedNotes || [],
    typingSections: difficultyData.typingSections || []
  });

  return {
    // The editor's map stands in for a map from the library
    map: {
      ...mapData,
      songName: mapData.metadata.title || 'Test Map',
      artistName: mapData.metadata.artist || 'Unknown Artist',
      metadata: {
        ...mapData.metadata,
        title: mapData.metadata.title || 'Test Map',
        artist: mapData.metadata.artist || 'Unknown Artist',
        audioFile
      }
    } as unknown as LibraryMap,
    difficulty: withNotes() as unknown as LoadedDifficulty,
    difficultyData: withNotes() as unknown as GameDifficultyData,
    audioBuffer: null,
    backgroundImage,
    startTime,
    testMode: true,
    hitsoundsData
  };
}

// audioManager.loadAudioFile() already used up the File, so we reuse its buffer
export function testPlayAudioBuffer(audioFile: TestPlayAudio): AudioBuffer {
  if (audioManager.audioBuffer) return audioManager.audioBuffer;
  if (audioFile instanceof AudioBuffer) return audioFile;
  throw new Error(audioFile instanceof File
    ? 'Audio file was consumed but audioManager has no buffer'
    : 'Unsupported audio file type');
}

// Works from an HTMLImageElement, a URL string, a File/Blob, or {url}
export function loadImageFromSource(source: ImageSource): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (source instanceof HTMLImageElement) {
      if (source.complete && source.src) {
        resolve(source);
      } else if (source.src) {
        source.onload = () => resolve(source);
        source.onerror = () => reject(new Error('Failed to load HTMLImageElement'));
      } else {
        reject(new Error('HTMLImageElement has no src'));
      }
      return;
    }

    const img = new Image();

    img.onload = () => {
      resolve(img);
    };

    img.onerror = () => {
      reject(new Error(`Failed to load image from source: ${typeof source === 'string' ? source : 'File object'}`));
    };

    if (typeof source === 'string') {
      img.crossOrigin = 'anonymous';
      img.src = source;
    } else if (source instanceof File || source instanceof Blob) {
      const url = URL.createObjectURL(source);
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Failed to load image from File object'));
      };
      img.src = url;
    } else if (source && source.url) {
      img.crossOrigin = 'anonymous';
      img.src = source.url;
    } else {
      reject(new Error('Unsupported image source type'));
    }
  });
}

const MEDIA_ERRORS: Record<number, string> = {
  1: 'MEDIA_ERR_ABORTED',
  2: 'MEDIA_ERR_NETWORK',
  3: 'MEDIA_ERR_DECODE',
  4: 'MEDIA_ERR_SRC_NOT_SUPPORTED'
};

// Only URLs created here come back as `ownedUrl` to revoke,
// since a source's own `url` stays in use by the editor
function resolveVideoSource(
  videoFile: VideoSource, createUrl: (blob: Blob) => string = (blob) => URL.createObjectURL(blob),
): { url: string; ownedUrl: string | null } {
  let actualVideoFile: Blob;
  if (videoFile instanceof Blob) {
    actualVideoFile = videoFile;
  } else if (videoFile?.file) {
    actualVideoFile = videoFile.file;
  } else {
    throw new Error('Video file is not a File, Blob, or has file property');
  }

  const ownUrl = (videoFile as { url?: string }).url;
  if (ownUrl) return { url: ownUrl, ownedUrl: null };
  const url = createUrl(actualVideoFile);
  return { url, ownedUrl: url };
}

// A muted looping video, ready once its first frame has loaded
// `videoUrl` is ours to revoke, or null if the source already had its own URL
export async function loadVideoElement(videoFile: VideoSource): Promise<{ video: HTMLVideoElement; videoUrl: string | null }> {
  const { url, ownedUrl } = resolveVideoSource(videoFile);

  const video = document.createElement('video');
  video.muted = true;
  video.loop = true;
  video.playsInline = true;

  video.src = url;

  try {
    await waitForVideo(video);
  } catch (error) {
    if (ownedUrl) URL.revokeObjectURL(ownedUrl);
    throw error;
  }

  return { video, videoUrl: ownedUrl };
}

function waitForVideo(video: HTMLVideoElement): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let resolved = false;

    const handleLoadedData = () => {
      if (!resolved) {
        video.currentTime = 0;
        resolved = true;
        resolve();
      }
    };

    const handleCanPlayThrough = () => {
      if (!resolved) {
        resolved = true;
        resolve();
      }
    };

    video.addEventListener('loadeddata', handleLoadedData, { once: true });
    video.addEventListener('canplaythrough', handleCanPlayThrough, { once: true });
    video.addEventListener('error', () => {
      const errorCode = video.error?.code;
      reject(new Error(`Video loading failed: ${MEDIA_ERRORS[errorCode!] || 'Unknown error'} (Code: ${errorCode})`));
    }, { once: true });
    video.load();
  });
}
