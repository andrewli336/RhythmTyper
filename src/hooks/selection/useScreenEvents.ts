// How song select reacts to things outside the canvas
// Escape, settings and star rating changes need a redraw, and library changes need the
// list read again

import { useEffect, useRef } from 'react';
import { mapLoader } from '../../core/systems/maps/mapLoader';
import { attachBackgroundImages } from '../../core/systems/maps/mapImageLoader';
import { eventBus, EVENTS } from '../../lib/utils/eventBus';
import settingsManager from '../../core/managers/settingsManager';
import type { Dispatch, SetStateAction } from 'react';
import type { SelectionMap, SelectionScope } from './selectionScope';

// Escape clears the search first, and then goes back to the menu
export const useEscapeToMenu = ({ isVisible, showMods, showScoreOverlay, searchQuery, setSearchQuery, handleNavigation }: SelectionScope): void => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isVisible) return;

      if (event.key !== settingsManager.get('keybinds.escape')) return;
      if (showMods) return; // The ModsPanel handles closing itself
      if (showScoreOverlay) return; // And so does the score details overlay

      event.preventDefault();

      if (searchQuery && searchQuery.length > 0) {
        setSearchQuery('');
        return; // Don't navigate yet, just clear the search
      }

      // handleNavigation, so the view gets saved
      handleNavigation('menu');
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNavigation, showMods, showScoreOverlay, isVisible, searchQuery, setSearchQuery]);
};

// The settings the canvas is drawn with, by category, where null means every key
// Mods are listed because a cached star rating for mods sends no starRatingUpdated event
const REDRAW_ON: Record<string, readonly string[] | null> = {
  ui: ['scale', 'solidScoreBarColors'],
  background: ['color'],
  mods: null,
};
const redraws = (category: string, key: string): boolean =>
  category in REDRAW_ON && (key === '*' || REDRAW_ON[category] === null || REDRAW_ON[category]!.includes(key));

// A UI scale change also resets the leaderboard scroll and re-centres the list
export const useRedrawTriggers = ({ ctx, setForceRenderKey, setLeaderboardScrollOffset, setShouldRecenterScroll }: SelectionScope): void => {
  useEffect(() => {
    return settingsManager.subscribe('*', (category, key) => {
      if (!ctx || !redraws(category, key)) return;
      setForceRenderKey(prev => prev + 1);

      if (category === 'ui' && (key === 'scale' || key === '*')) {
        setLeaderboardScrollOffset(0);
        setShouldRecenterScroll(true);
      }
    });
  }, [ctx, setForceRenderKey, setLeaderboardScrollOffset, setShouldRecenterScroll]);

  useEffect(() => {
    const handleStarRatingUpdate = () => {
      if (ctx) setForceRenderKey(prev => prev + 1);
    };

    window.addEventListener('starRatingUpdated', handleStarRatingUpdate);
    return () => window.removeEventListener('starRatingUpdated', handleStarRatingUpdate);
  }, [ctx, setForceRenderKey]);
};

export const useLibraryRefresh = (maps: SelectionMap[], setMaps: Dispatch<SetStateAction<SelectionMap[]>>): void => {
  // A ref, since this effect registers once and a closure would keep the mount-time list
  const currentMapsRef = useRef(maps);
  currentMapsRef.current = maps;

  useEffect(() => {
    let cancelled = false;

    const refresh = async () => {
      // saveDownloadedMap() already cached it, so don't parse it again from IndexedDB
      const loadedMaps = await mapLoader.loadAllMaps();
      const mapsWithImages = await attachBackgroundImages(loadedMaps, currentMapsRef.current);
      if (!cancelled) setMaps(mapsWithImages);
    };
    // The list on screen stays as it was if the library can't be read again
    const refreshSafely = () => { refresh().catch(error => console.error(error)); };

    const offDownloaded = eventBus.on(EVENTS.MAP_DOWNLOADED, refreshSafely);
    // The launch status sync lands after the list is shown, so refresh the same way
    const offSynced = eventBus.on(EVENTS.MAP_STATUSES_SYNCED, refreshSafely);
    // A play found the map gone, and this screen stays mounted under the loading screen
    const offChanged = eventBus.on(EVENTS.MAP_LIBRARY_CHANGED, refreshSafely);

    return () => {
      cancelled = true;
      offDownloaded();
      offSynced();
      offChanged();
    };
  }, [setMaps]);
};
