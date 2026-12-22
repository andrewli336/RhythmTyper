import { useEffect } from 'react';
import { backgroundMusicManager } from "../../core/managers/backgroundMusicManager";
import { usePreviewPlayer } from '../audio/usePreviewPlayer';
import type { MouseEvent } from 'react';

interface PreviewableMap {
  mapsetId: string;
  audioPreviewUrl?: string | null;
  previewTime?: number | null;
}

// Audio previews on the browse grid: one at a time, with the background music turned down meanwhile
export const useBrowseAudioPreview = () => {
  const {
    playingId: previewingMapId, progress: previewProgress, start, stop
  } = usePreviewPlayer({
    onBeforeStart: () => backgroundMusicManager.pause(),
    onAfterStop: (context) => {
      backgroundMusicManager.clearOnResumeCallback();
      // Don't fight the music button, or undo a pause the player chose before the preview
      if (!context?.skipMusicResume && !backgroundMusicManager.isUserPaused()) {
        backgroundMusicManager.resume();
      }
    }
  });

  // skipMusicResume: this is called from the resume callback, so don't resume again
  const stopAudioPreview = (skipMusicResume = false) => stop({ skipMusicResume });

  const toggleAudioPreview = async (e: MouseEvent, map: PreviewableMap) => {
    e.stopPropagation(); // Don't also click the map

    if (previewingMapId === map.mapsetId) {
      stopAudioPreview();
      return;
    }

    const started = await start(map.mapsetId, {
      url: map.audioPreviewUrl,
      previewTime: map.previewTime
    });

    if (started) {
      backgroundMusicManager.setOnResumeCallback(() => stopAudioPreview(true));
    }
  };

  // Otherwise the manager would keep a callback into a screen that's unmounted
  useEffect(() => () => backgroundMusicManager.clearOnResumeCallback(), []);

  return {
    previewingMapId, previewProgress, toggleAudioPreview, stopAudioPreview
  };
};
