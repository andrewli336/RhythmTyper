import { useEffect, useRef } from 'react';
import { resolveDifficulty } from '../../ui/features/selection/selectionHelpers';
import { ownAudioFile } from '../../core/systems/maps/difficultyFiles';
import type { DifficultyMeta } from '../../core/systems/maps/mapParts';
import type { SelectionScope } from './selectionScope';

// Returns the selected difficulty whose song (and background) the screen uses, and plays
// the music again when that difficulty's own song changes
export const useOwnAudioReplay = (
  { selectedMap, selectedRenderDifficulty, selectedDifficulty, playMapAudio }: SelectionScope
): DifficultyMeta | undefined => {
  // Plays the music again when the difficulty's own song changes
  // Moving between maps is handled by selectAndPlayMap, and mount is skipped because the
  // song is already picked then
  const selectedSongDifficulty = resolveDifficulty(selectedMap, selectedRenderDifficulty, selectedDifficulty);
  const selectedOwnAudio = ownAudioFile(selectedMap, selectedSongDifficulty);
  const ownAudioMountedRef = useRef(false);
  useEffect(() => {
    if (!ownAudioMountedRef.current) {
      ownAudioMountedRef.current = true;
      return;
    }
    if (selectedMap) playMapAudio(selectedMap, false, selectedSongDifficulty);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a song change should replay it
  }, [selectedOwnAudio]);

  return selectedSongDifficulty;
};
