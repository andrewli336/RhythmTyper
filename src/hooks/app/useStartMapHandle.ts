import { useEffect } from 'react';
import { mapLoader } from '../../core/systems/maps/mapLoader';
import { modsManager } from '../../core/systems/mods/modsSystem';
import { getSpeedMultiplier } from '../../../shared/scoring/odCalculations';
import type { DifficultyMeta, LibraryMap } from '../../core/systems/maps/mapParts';
import type { Screen } from '../../core/navigation/navigationStack';

declare global {
  interface Window {
    startMap?: (mapsetId: string, difficultyId: string, mods?: string[]) => void;
  }
}

interface LibrarySelection {
  map: LibraryMap;
  difficulty: DifficultyMeta;
}

// The mods window.startMap accepts, by their short names
const STARTABLE_MODS = ['NC', 'DT', 'HT', 'DC', 'NF', 'AT'];

// Installs window.startMap(mapsetId, difficultyId, mods) for a downloaded map
export function useStartMapHandle(
  navigateTo: (screen: Screen) => void,
  handleSelectMap: (selection: LibrarySelection) => void,
): void {
  useEffect(() => {
    // difficultyId is the server's id, which getGameState() / getSelectedMap() report as onlineDiffId
    window.startMap = (mapsetId: string, difficultyId: string, mods: string[] = []) => {
      const map = mapLoader.getMap(mapsetId);
      if (!map) return;
      const difficulty = mapLoader.getDifficultyByOnlineId(mapsetId, difficultyId);
      if (!difficulty) return;

      // You can't play two speed mods together
      if (mods.filter(m => getSpeedMultiplier([m]) !== 1.0).length > 1)
        return;

      modsManager.clearAllMods();
      modsManager.getAllMods()
        .filter(def => STARTABLE_MODS.includes(def.shortName) && mods.includes(def.shortName))
        .forEach(def => modsManager.toggleMod(def.id));

      handleSelectMap({ map, difficulty });
      navigateTo('loading');
    };
    // Only navigateTo, or it would use a stale "from" screen (handleSelectMap only sets state)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigateTo]);
}
