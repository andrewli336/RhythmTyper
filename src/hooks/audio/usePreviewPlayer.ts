import { useCallback, useEffect, useRef, useState } from 'react';
import settingsManager from '../../core/managers/settingsManager';
import { PREVIEW_SECONDS, previewStartSeconds } from '../../core/systems/maps/timingUtils';

// The element has its own progress timer, so throwing the element away clears the timer too
type PreviewAudio = HTMLAudioElement & { progressInterval?: ReturnType<typeof setInterval> };

interface PreviewSource {
  url?: string | null;
  previewTime?: number | null;
}

// What a stop passes to onAfterStop
interface PreviewStopContext {
  skipMusicResume?: boolean;
}

interface UsePreviewPlayerOptions<Id> {
  onBeforeStart?: (id: Id) => void;
  onAfterStop?: (context: PreviewStopContext | undefined) => void;
}

interface UsePreviewPlayerResult<Id> {
  playingId: Id | null;
  progress: number;
  start: (id: Id, source?: PreviewSource) => Promise<boolean>;
  stop: (context?: PreviewStopContext) => void;
}

// pause() doesn't release the element's player, buffer and connection, which every tab
// shares, so clear src and call load() to give them back
function discardPreviewAudio(audio: PreviewAudio | null) {
  if (!audio) return;
  if (audio.progressInterval) {
    clearInterval(audio.progressInterval);
  }
  try {
    audio.pause();
    audio.src = '';
    audio.load();
  } catch {
    // The element was already detached
  }
}

// Plays one map preview at a time, and the latest click wins
// onBeforeStart and onAfterStop don't fire on unmount, so the caller cleans up then
export function usePreviewPlayer<Id = string>(
  { onBeforeStart, onAfterStop }: UsePreviewPlayerOptions<Id> = {},
): UsePreviewPlayerResult<Id> {
  // A ref, not state: state updates a render too late to stop an element that's been replaced
  const audioRef = useRef<PreviewAudio | null>(null);
  // Only ever goes up, and only the newest start gets to keep its element
  const requestRef = useRef(0);
  const [playingId, setPlayingId] = useState<Id | null>(null);
  const [progress, setProgress] = useState(0);

  const beforeStartRef = useRef(onBeforeStart);
  const afterStopRef = useRef(onAfterStop);
  beforeStartRef.current = onBeforeStart;
  afterStopRef.current = onAfterStop;

  const stop = useCallback((context?: PreviewStopContext) => {
    requestRef.current++; // replace any start that's still in flight
    discardPreviewAudio(audioRef.current);
    audioRef.current = null;
    setPlayingId(null);
    setProgress(0);
    afterStopRef.current?.(context);
  }, []);

  // Resolves to whether this start is the one that's playing now
  const start = useCallback(async (id: Id, { url, previewTime }: PreviewSource = {}) => {
    stop();
    const requestId = ++requestRef.current;
    if (!url) return false;

    beforeStartRef.current?.(id);

    let audio: PreviewAudio | null = null;
    // Drop our own element without touching whatever replaced us
    const release = () => {
      discardPreviewAudio(audio);
      if (audioRef.current === audio) {
        audioRef.current = null;
      }
      setPlayingId(prev => (prev === id ? null : prev));
    };

    try {
      audio = new Audio(url);
      audioRef.current = audio; // hold onto it right away, so it's never left orphaned
      audio.volume = settingsManager.getEffectiveMusicVolume() / 100;

      audio.addEventListener('loadedmetadata', () => {
        audio!.currentTime = previewStartSeconds(previewTime, audio!.duration);

        const startedAt = audio!.currentTime;
        audio!.progressInterval = setInterval(() => {
          if (audio!.paused) return;
          const elapsed = audio!.currentTime - startedAt;
          setProgress(Math.min((elapsed / PREVIEW_SECONDS) * 100, 100));
          if (elapsed >= PREVIEW_SECONDS) {
            stop();
          }
        }, 100);
      }, { once: true });
      // A song that ends before the preview's length would otherwise sit paused as if playing
      audio.addEventListener('ended', () => {
        if (audioRef.current === audio) stop();
      }, { once: true });

      setPlayingId(id);
      await audio.play();

      if (requestId !== requestRef.current) {
        release(); // a newer start (or a stop) took over while we were starting
        return false;
      }
      return true;
    } catch (error) {
      // A start that got replaced ends up here too (its play() was aborted)
      if (requestId !== requestRef.current) {
        release();
        return false;
      }
      // A failed start stops properly, so onAfterStop gives the music back
      console.error(error);
      stop();
      return false;
    }
  }, [stop]);

  useEffect(() => {
    const request = requestRef;
    const audio = audioRef;
    return () => {
      request.current++; // abort any start that's still in flight
      discardPreviewAudio(audio.current);
      audio.current = null;
    };
  }, []);

  return { playingId, progress, start, stop };
}
