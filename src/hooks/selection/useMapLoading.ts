// Loads the song select library on mount and applies the initial selection

import { getSelectionView } from '../../ui/features/selection/selectionView';
import { useEffect } from 'react';
import { mapLoader } from "../../core/systems/maps/mapLoader";
import { attachBackgroundImages } from "../../core/systems/maps/mapImageLoader";
import { determineInitialSelection, difficultyFor } from '../../ui/features/selection/selectionHelpers';
import type { SelectionMap, SelectionScope } from './selectionScope';

const MENU_MAP_WAIT_MS = 1500;

export const useMapLoading = ({
  preloadedMaps,
  lastSelectedMap,
  navigationData,
  menuMap,

  init,

  setMaps,
  setLoading,
  setError,
  setIsInitialRenderComplete,

  selectAndPlayMap
}: SelectionScope): void => {
  useEffect(() => {
    if (init.selectionApplied) return;

    let menuWaitTimer: ReturnType<typeof setTimeout> | undefined;
    // Leaving before the library loads shouldn't select a map or start a song afterwards
    let disposed = false;

    const applySelection = (list: SelectionMap[]) => {
      const selection = determineInitialSelection(list, {
        navigationData, menuMap, lastSelectedMap, hasSelectedMenuMap: init.fromMenu,
        hasInitialized: init.selectionApplied
      });

      // A browse navigation does the selecting instead
      if (selection.deferToEffect) return;

      // Once it's initialized, never override it with a 'default' fallback
      if (selection.map &&
          (!init.selectionApplied || selection.source !== 'default')) {
        const difficultyToSelect = difficultyFor(selection.map, {
          saved: getSelectionView(),
          lastSelectedMap
        });

        // forceReplay: false, so a song that's already playing from the menu carries on
        selectAndPlayMap(selection.map, {
          forceReplay: false,
          difficultyIndex: difficultyToSelect
        });

        init.markSelectionApplied(selection.source);
      }
    };

    const loadMaps = async () => {
      try {
        setError('');

        // Preloaded maps have their images, and re-attaching would decode every background again
        let mapsWithImages: SelectionMap[];
        if (preloadedMaps && preloadedMaps.length > 0 && !navigationData?.freeplayMapsetId) {
          mapsWithImages = preloadedMaps;
          setLoading(false);
        } else {
          setLoading(true);
          mapsWithImages = await attachBackgroundImages(await mapLoader.loadAllMaps());
          if (disposed) return;
        }

        setMaps(mapsWithImages);
        setIsInitialRenderComplete(true);

        if (mapsWithImages.length > 0) {
          const isComingFromMenu = !getSelectionView() &&
                                   !navigationData?.selectedMapId;

          if (isComingFromMenu && !menuMap) {
            // Wait for the menu song, but not forever, or the screen sits unusable
            menuWaitTimer = setTimeout(() => {
              if (!init.selectionApplied) applySelection(mapsWithImages);
            }, MENU_MAP_WAIT_MS);
            return;
          }

          applySelection(mapsWithImages);
        } else {
          // There's nothing to select, but start-up is over, so don't sit waiting or retry
          init.markSelectionApplied();
        }
      } catch (error) {
        console.error(error);
        setError('Failed to load maps.');
        init.markSelectionApplied(); // Stops it retrying forever
      } finally {
        setLoading(false);
      }
    };

    void loadMaps();

    return () => {
      disposed = true;
      clearTimeout(menuWaitTimer);
    };
    // Runs once on mount, since later library changes have their own events
    // init's flags are only read, so they don't need to trigger a re-run
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const isBrowseNavigation = navigationData?.fromScreen === 'browse' ||
                               navigationData?.fromScreen === 'mapInfo';

    if (!init.selectionApplied && menuMap && !isBrowseNavigation) {
      mapLoader.loadAllMaps().then(maps => {
        if (init.selectionApplied) return;

        // A browse navigation might have started during the async load
        const stillInBrowseNav = navigationData?.fromScreen === 'browse' ||
                                 navigationData?.fromScreen === 'mapInfo';
        if (stillInBrowseNav) {
          return;
        }

        // Only by mapsetId, since a songName fallback can match the wrong version
        const fromMenu = maps.find(b => b.mapsetId === menuMap!.mapsetId);

        if (fromMenu) {
          selectAndPlayMap(fromMenu, { forceReplay: false });
          init.markSelectionApplied('menu');
        }
      }).catch(error => console.error(error));
    }
  // Triggered only by the menu song arriving
  // navigationData and init are read as they are, and selectAndPlayMap is rebuilt every render
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuMap]);
};
