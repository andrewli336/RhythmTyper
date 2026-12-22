// Preloads maps and background images so navigating feels smooth

import { useState, useEffect, useRef } from 'react';
import { mapLoader } from '../../core/systems/maps/mapLoader';
import { attachBackgroundImages } from '../../core/systems/maps/mapImageLoader';
import { eventBus, EVENTS } from '../../lib/utils/eventBus';
import type { Screen } from '../../core/navigation/navigationStack';
import type { LibraryMap } from '../../core/systems/maps/mapParts';

type PreloadedMap = LibraryMap & { backgroundImage?: HTMLImageElement };

interface UseMapPreloadingResult {
  preloadedMaps: PreloadedMap[] | null;
  clearPreloadedMaps: () => void;
  refreshPreloadedMaps: () => Promise<void>;
}

export function useMapPreloading(currentScreen: Screen, menuMap: LibraryMap | null): UseMapPreloadingResult {
  const [preloadedMaps, setPreloadedMaps] = useState<PreloadedMap[] | null>(null);
  // Both effects run on mount and see null, so the state on its own can't stop a second pass
  const preloadInFlightRef = useRef(false);

  const preloadMapData = async () => {
    // Outside the try, so an early return can't run the finally and clear the flag for the
    // call that's actually loading
    if (preloadedMaps !== null || preloadInFlightRef.current) {
      return;
    }
    preloadInFlightRef.current = true;
    try {
      const maps = await mapLoader.loadAllMaps();
      const mapsWithImages = await attachBackgroundImages(maps);
      setPreloadedMaps(mapsWithImages);
    } catch (error) {
      console.error(error);
    } finally {
      preloadInFlightRef.current = false;
    }
  };

  const clearPreloadedMaps = () => setPreloadedMaps(null);

  const refreshPreloadedMaps = async () => {
    try {
      // saveDownloadedMap() already added the new map, so this just reads the cached list
      const maps = await mapLoader.loadAllMaps();
      const mapsWithImages = await attachBackgroundImages(maps, preloadedMaps ?? []);
      setPreloadedMaps(mapsWithImages);
    } catch (error) {
      console.error(error);
    }
  };

  // The effects call the latest preload without re-running when it changes
  // A library change clears the list, but that shouldn't reload it here
  const preloadRef = useRef(preloadMapData);
  preloadRef.current = preloadMapData;

  useEffect(() => {
    if (currentScreen === 'menu' || menuMap) {
      void preloadRef.current();
    }
  }, [currentScreen, menuMap]);

  // Also on app start, since the effect above misses a deep link to another screen
  useEffect(() => {
    void preloadRef.current();
  }, []);

  // Drop the copy synchronously, so a screen opened right after the event never sees the old list
  useEffect(() => eventBus.on(EVENTS.MAP_LIBRARY_CHANGED, () => setPreloadedMaps(null)), []);

  return { preloadedMaps, clearPreloadedMaps, refreshPreloadedMaps };
}
