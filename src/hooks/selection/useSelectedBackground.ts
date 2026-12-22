// Song select's background: the difficulty's own image, else the mapset's

import { useEffect, useLayoutEffect, useRef } from 'react';
import { loadBackgroundImage } from '../../core/systems/maps/mapAssets';
import { backgroundFilenameFor } from '../../core/systems/maps/difficultyFiles';
import type { Dispatch, SetStateAction } from 'react';
import type { DifficultyMeta } from '../../core/systems/maps/mapParts';
import type { SelectionMap } from './selectionScope';

type BackgroundKey = string | null | undefined;

// The last background shown, so coming back from gameplay doesn't open on a dark frame
let lastBackground: { key: BackgroundKey; image: HTMLImageElement | null } = { key: null, image: null };

export const lastBackgroundImage = (): HTMLImageElement | null => lastBackground.image;

export const useSelectedBackground = (
  selectedMap: SelectionMap | null, selectedDifficulty: DifficultyMeta | undefined,
  backgroundImage: HTMLImageElement | null, setBackgroundImage: Dispatch<SetStateAction<HTMLImageElement | null>>
): void => {
  const loadedBackgroundKey = useRef<BackgroundKey>(lastBackground.key);

  const selectedBackgroundName = backgroundFilenameFor(selectedMap, selectedDifficulty);
  useLayoutEffect(() => {
    // Keyed on map + image, so difficulties that share one don't reload it
    const key = selectedMap?.mapsetId && `${selectedMap.mapsetId}:${selectedBackgroundName}`;

    if (!selectedMap) {
      return;
    }

    if (key && loadedBackgroundKey.current === key) {
      return;
    }

    loadedBackgroundKey.current = key;

    // A preloaded image is the mapset's, so only use it when that's the one being shown
    const showsMapsetBackground = selectedBackgroundName === (selectedMap.backgroundFiles?.[0]?.filename ?? null);
    if (selectedMap.backgroundImage && showsMapsetBackground) {
      setBackgroundImage(selectedMap.backgroundImage);
      return;
    }

    // loadBackgroundImage owns the object URL and revokes it
    loadBackgroundImage(selectedMap, selectedDifficulty).then(img => {
      if (loadedBackgroundKey.current === key) {
        setBackgroundImage(img);
      }
    }).catch(() => {
      if (loadedBackgroundKey.current === key) {
        setBackgroundImage(null);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the difficulty only matters through its image
  }, [selectedMap, selectedBackgroundName]);

  // Every image set above is the one loadedBackgroundKey names
  useEffect(() => {
    if (backgroundImage) lastBackground = { key: loadedBackgroundKey.current, image: backgroundImage };
  }, [backgroundImage]);
};
