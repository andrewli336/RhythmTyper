// Starts the menu's background music when the app starts

import { useState, useEffect, useRef } from 'react';
import { backgroundMusicManager } from '../../core/managers/backgroundMusicManager';
import { mapLoader } from '../../core/systems/maps/mapLoader';
import settingsManager from '../../core/managers/settingsManager';
import { mapsetIdFromPath } from '../../core/navigation/navigationStack';
import type { Dispatch, SetStateAction } from 'react';
import type { Screen } from '../../core/navigation/navigationStack';
import type { LibraryMap } from '../../core/systems/maps/mapParts';

interface UseBackgroundMusicResult {
  menuMap: LibraryMap | null;
  setMenuMap: Dispatch<SetStateAction<LibraryMap | null>>;
}

export function useBackgroundMusic(currentScreen: Screen): UseBackgroundMusicResult {
  const [menuMap, setMenuMap] = useState<LibraryMap | null>(null);
  // Read when the library finishes loading, which can be long after mount
  const currentScreenRef = useRef(currentScreen);
  currentScreenRef.current = currentScreen;

  // The app only mounts once, and there's no StrictMode
  useEffect(() => {
    mapLoader.loadAllMaps().then(maps => {
      if (maps.length > 0) {
        const randomIndex = Math.floor(Math.random() * maps.length);
        const randomMap = maps[randomIndex];

        setMenuMap(randomMap);

        // Only on the menu, AND only if we're not loading a different route
        const path = window.location.pathname;
        const shouldPlayMusic = currentScreenRef.current === 'menu' &&
                                path !== '/browse' &&
                                path !== '/leaderboards' &&
                                path !== '/editor' &&
                                !path.match(/^\/user\//) &&
                                !mapsetIdFromPath(path) &&
                                !path.match(/^\/score\//) &&
                                path !== '/profile';

        if (shouldPlayMusic && settingsManager.get('audio.autoplayMusic')) {
          void backgroundMusicManager.playMap(randomMap, {
            volume: 0.5,
            fadeIn: false
          });
        }
      }
    }).catch(err => {
      console.error(err);
    });

    // Only on unmount, not when the screen changes
    return () => {
      void backgroundMusicManager.stop(false);
    };
  }, []);

  return { menuMap, setMenuMap };
}
