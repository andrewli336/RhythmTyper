// Loads one requested song into a fresh <audio> element for backgroundMusicManager
import { audioManager } from '../audioManager';
import settingsManager from "../settingsManager";
import { previewStartSeconds } from '../../systems/maps/timingUtils';
import { loadAudioUrl } from '../../systems/maps/mapAssets';
import { audioFilenameFor, previewTimeFor } from '../../systems/maps/difficultyFiles';
import type {
  BackgroundMusicManager, MusicAudio, MusicMap, PlayMapOptions, PlayRequest,
} from '../backgroundMusicManager';

// Only a request made during another load waits this long, so held arrow keys cost one or two loads
const COALESCE_DELAY_MS = 80;

// The multiplier on the music volume setting when a request doesn't give one
const DEFAULT_VOLUME = 0.5;

// Only playMap's drain loop calls this, and only that loop owns _isDraining
export async function loadAndPlay(m: BackgroundMusicManager, { map, options, requestId, coalesced }: PlayRequest) {
  const isCurrent = () => requestId === m.playRequestId;

  try {
    if (coalesced && COALESCE_DELAY_MS > 0) {
      // Let a burst that's still coming in replace this before we pay for an element and a decode
      await new Promise(resolve => setTimeout(resolve, COALESCE_DELAY_MS));
      if (!isCurrent()) return;
    }

    // Two difficulties in the same mapset are different songs if one has its own audio
    const audioName = audioFilenameFor(map, options.difficulty);
    const isDifferentMap = !m.currentMap ||
                               m.currentMap.mapsetId !== map?.mapsetId ||
                               m.currentMap.id !== map?.id ||
                               m.currentAudioName !== audioName;

    if (audioManager.isPlaying || audioManager.scheduledButNotStarted) {
      audioManager.stop();
      await new Promise(resolve => setTimeout(resolve, 50));
      if (!isCurrent()) return;
    }

    const { forceReplay = false, fadeIn = false, fadeInDuration = 100 } = options;

    if (!forceReplay && !isDifferentMap && m.currentAudio && !m.currentAudio.paused) {
      return;
    }

    // A running stop() fade would fade the NEW element down, since it rereads currentAudio
    m.clearFade();
    m._teardownCurrentAudio();

    // The URL is made after the coalesce wait, so a burst of key presses costs one lookup
    let audioUrl = map?.audioUrl || null;
    if (!audioUrl && map?.mapsetId) {
      const resolved = await loadAudioUrl(map, options.difficulty);
      if (!isCurrent()) {
        if (resolved) URL.revokeObjectURL(resolved.url);
        return;
      }
      audioUrl = resolved?.url ?? null;
    }

    if (!audioUrl) return;

    const { audio, targetVolume } = createAudioElement(m, map!, { ...options, audioUrl });

    if (!isCurrent()) {
      discardAudio(audio);
      return;
    }

    m.currentAudio = audio;
    m.currentMap = map!;
    m.currentAudioName = audioName;
    m.volumeMultiplier = options.volume ?? DEFAULT_VOLUME;
    const rate = m.loadingSong?.rate;
    if (rate) m.updatePlaybackRate(rate.playbackRate, rate.preservesPitch);
    m.userPaused = false;
    m.autoPausedByVisibility = false;

    await audio.play();

    if (!isCurrent()) {
      if (m.currentAudio !== audio) {
        discardAudio(audio);
      }
      // Otherwise the queued job's cleanup handles ours
      return;
    }

    if (fadeIn) {
      m.fadeToVolume(targetVolume, fadeInDuration);
    }
  } catch (error) {
    console.error(error);
  }
}

// Never touches currentAudio, so a replaced request can throw the result away
function createAudioElement(m: BackgroundMusicManager, map: MusicMap, options: PlayMapOptions): { audio: MusicAudio; targetVolume: number } {
  const {
    volume = DEFAULT_VOLUME,
    fadeIn = false,
    startAtPreview = true,
    startTime = null,
    playbackRate = 1.0,
    preservesPitch = true,
    audioUrl = map.audioUrl
  } = options;

  const audio: MusicAudio = new Audio(audioUrl as string);
  // We only revoke a blob: URL if we made it ourselves
  if (audioUrl && audioUrl !== map.audioUrl) {
    audio._mintedUrl = audioUrl;
  }
  const targetVolume = (settingsManager.getEffectiveMusicVolume() / 100) * volume;
  audio.volume = fadeIn ? 0 : targetVolume;

  // Loop it ourselves so there's a 1s break between plays
  audio.loop = false;
  audio.onended = () => {
    setTimeout(() => {
      if (m.currentAudio === audio && !m.userPaused) {
        audio.currentTime = 0;
        audio.play().catch(() => {
        });
      }
    }, 1000);
  };

  if (playbackRate !== 1.0) {
    // Pitch preservation has to be set BEFORE the playback rate
    if ('preservesPitch' in audio) {
      audio.preservesPitch = preservesPitch;
    }
    audio.playbackRate = playbackRate;
  }

  if (startTime !== null) {
    seekWhenReady(audio, () => startTime);
  } else if (startAtPreview) {
    // The fallback (halfway through) needs the duration, so it waits for the metadata
    const previewTime = previewTimeFor(map, options.difficulty);
    seekWhenReady(audio, () => previewStartSeconds(previewTime as number, audio.duration));
  }

  return { audio, targetVolume };
}

function seekWhenReady(audio: HTMLAudioElement, getTime: () => number) {
  const seek = () => { audio.currentTime = getTime(); };
  if (audio.readyState >= 1) {
    seek();
  } else {
    audio.addEventListener('loadedmetadata', seek, { once: true });
  }
}

// For an element we made but no longer own, so it never touches currentAudio/currentMap
export function discardAudio(audio: MusicAudio | null | undefined) {
  if (!audio) return;
  try {
    audio.onended = null;
    audio.pause();
    const minted = audio._mintedUrl;
    audio.src = '';
    audio.load();
    // Revoking here stops song switching from filling up the browser's blob store
    if (minted) URL.revokeObjectURL(minted);
  } catch {
    // The element's already detached
  }
}
