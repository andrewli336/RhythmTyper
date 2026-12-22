// Exposes song select on window: getSelectedMap() for extensions and overlays, and __sel
// for verification scripts
// Both read live values, never an old render's snapshot

import { useEffect, useRef } from 'react';
import { getMapId, resolveDifficulty } from '../../ui/features/selection/selectionHelpers';
import { modsManager } from '../../core/systems/mods/modsSystem';
import { liveRunMods, resolvePlaybackRate } from '../../core/play/liveMods';
import { getModdedStarRating } from '../../core/systems/maps/starRatingHelpers';
import { effectiveOD } from '../../core/systems/maps/moddedDifficulty';
import type { ModRef } from '../../../shared/types';
import type { HoverTarget } from '../../ui/features/selection/hitTest';
import type { SelectionScope } from './selectionScope';

// What getSelectedMap() returns
interface SelectedMapInfo {
  mapId: string | null | undefined;
  diffId: string | null;
  onlineDiffId: string | null;
  difficultyName: string | null;
  songName: string;
  artistName: string;
  mapper: string;
  mods: ModRef[];
  playbackRate: number;
  starRating: number | null;
  overallDifficulty: number | null;
}

declare global {
  interface Window {
    getSelectedMap?: (() => SelectedMapInfo | null) | null;
    __sel?: {
      readonly mapId: string | null;
      readonly difficultyName: string | null;
      readonly difficultyIndex: number;
      readonly ready: boolean;
      readonly libraryCount: number;
      readonly filteredCount: number;
      readonly filteredIds: (string | null | undefined)[];
      readonly searchQuery: string;
      readonly sortBy: string;
      readonly scrollOffset: number;
      readonly hoveredElement: HoverTarget | null;
      readonly leaderboardMode: string;
      readonly leaderboardSort: string;
      readonly boardModsOnly: boolean;
      readonly scoresLoading: boolean;
      readonly leaderboardCount: number;
      readonly initialized: boolean;
    };
  }
}

export const useSelectionObservability = (state: SelectionScope): void => {
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    window.getSelectedMap = (): SelectedMapInfo | null => {
      const { selectedMap: map, selectedRenderDifficulty: rendered, selectedDifficulty: index }
        = stateRef.current;
      if (!map) return null;
      const diff = resolveDifficulty(map, rendered, index);
      const activeMods = modsManager.getActiveMods();
      const run = liveRunMods(diff, { activeMods });
      return {
        mapId: getMapId(map),
        diffId: diff?.diffId ?? null, // the .rtm's id, which is the difficulty's key in IndexedDB
        onlineDiffId: diff?.onlineDiffId ?? null, // the server id, the same one getGameState / startMap use
        difficultyName: diff?.name ?? null,
        songName: map.songName,
        artistName: map.artistName,
        mapper: map.mapper,
        mods: [...run.mods],
        playbackRate: resolvePlaybackRate(activeMods).playbackRate,
        // Both the way the panel shows them, with mods, custom rate and OD included
        starRating: diff ? getModdedStarRating(diff, map, run) : null,
        overallDifficulty: diff ? effectiveOD(diff, run) : null
      };
    };
    return () => { window.getSelectedMap = null; };
  }, []);

  useEffect(() => {
    const current = () => stateRef.current;
    window.__sel = {
      get mapId() { return current().selectedMapId ?? null; },
      get difficultyName() { return current().selectedRenderDifficulty?.name ?? null; },
      get difficultyIndex() { return current().selectedDifficulty; },
      get ready() { return current().isDifficultyReadyToPlay; },
      get libraryCount() { return current().maps.length; },
      get filteredCount() { return current().filteredMaps.length; },
      // The list as it's drawn, in order
      get filteredIds() { return current().filteredMaps.map(b => getMapId(b)); },
      get searchQuery() { return current().searchQuery; },
      get sortBy() { return current().sortBy; },
      get scrollOffset() { return current().scrollOffset; },
      get hoveredElement() { return current().hoveredElement; },
      get leaderboardMode() { return current().leaderboardMode; },
      get leaderboardSort() { return current().leaderboardSort; },
      get boardModsOnly() { return current().boardModsOnly; },
      get scoresLoading() { return current().scoresLoading; },
      get leaderboardCount() { return current().leaderboardScores.length; },
      get initialized() { return current().init.selectionApplied; }
    };
    return () => { delete window.__sel; };
  }, []);
};
