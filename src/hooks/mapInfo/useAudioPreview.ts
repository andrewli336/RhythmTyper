import { backgroundMusicManager } from '../../core/managers/backgroundMusicManager';
import { usePreviewPlayer } from '../audio/usePreviewPlayer';
import type { MapInfoMap } from './useMapInfoData';

interface UseAudioPreviewResult {
  isPlayingPreview: boolean;
  previewProgress: number;
  togglePreview: () => Promise<void>;
  stopPreview: () => void;
}

// Unlike on the browse grid, a preview here replaces the background music completely
// instead of turning it down
export const useAudioPreview = (map: MapInfoMap | null | undefined): UseAudioPreviewResult => {
  const { playingId, progress: previewProgress, start, stop } = usePreviewPlayer<string>({
    onBeforeStart: () => {
      if (backgroundMusicManager.isPlaying()) void backgroundMusicManager.stop(false);
    }
  });

  const isPlayingPreview = playingId !== null;

  const togglePreview = async () => {
    if (isPlayingPreview) {
      stop();
      return;
    }
    await start(map?.mapsetId ?? 'preview', {
      url: map?.audioPreviewUrl,
      previewTime: map?.previewTime
    });
  };

  // Called with no arguments, because an event handler's argument shouldn't reach stop's context
  const stopPreview = () => stop();

  return { isPlayingPreview, previewProgress, togglePreview, stopPreview };
};
