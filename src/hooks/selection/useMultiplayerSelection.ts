// Song select opened from a multiplayer room
// A pick goes to the room, or to this player's own choice under freeplay or freemod
// Leaving goes back to the room

import { useCallback } from 'react';
import { getModdedStarRating } from '../../core/systems/maps/starRatingHelpers';
import { SPEED_MOD_IDS } from '../../core/systems/mods/modsSystem';
import { liveRunMods } from '../../core/play/liveMods';
import { modSettingsOf } from '../../core/systems/gameplay/gameplayConfig';
import { createGameplayConfig } from '../../core/play/liveGameplayConfig';
import type { ModId } from '../../core/systems/mods/modsSystem';
import type { Screen, NavigationParams } from '../../core/navigation/navigationStack';
import type { MapSelectionPayload } from './selectionActions';
import type { MapSelectionScreenProps } from './selectionScope';
import type { NavigateTo } from '../navigation/useNavigation';

interface MultiplayerSelection {
  onSelectMap: (selection: MapSelectionPayload) => void;
  onNavigate: NavigateTo;
  multiplayerMode: boolean;
  freeplayMapsetId: string | null;
  restrictedMods: ModId[] | null;
}

const loadMultiplayerService = () =>
  import('../../core/services/multiplayerService').then(({ multiplayerService }) => multiplayerService);

export const useMultiplayerSelection = (
  { navigationData, multiplayerRoomCode, onSelectMap, onNavigate }: MapSelectionScreenProps
): MultiplayerSelection => {
  const multiplayerMode = !!(navigationData?.multiplayerMode || multiplayerRoomCode);
  const effectiveRoomCode = navigationData?.multiplayerRoomCode || multiplayerRoomCode;
  const freeplayMapsetId = navigationData?.freeplayMapsetId || null;
  const freeplayEnabled = !!navigationData?.freeplayEnabled;
  const freemodEnabled = !!navigationData?.freemodEnabled;
  const allowSpeedMods = !!navigationData?.allowSpeedMods;
  // Not allowed under freemod: autoplay, and speed mods including Custom Rate unless the room
  // allows them
  const restrictedMods: ModId[] | null = freemodEnabled
    ? (allowSpeedMods ? ['autoplay'] : [...SPEED_MOD_IDS, 'custom-rate', 'autoplay'])
    : null;
  // The Custom Rate and Custom OD values go with the mod ids
  // The Random seed comes from the round, set in startCountdown
  const modValues = () => modSettingsOf(createGameplayConfig(), null);

  const selectMap = useCallback((selection: MapSelectionPayload) => {
    if ((freeplayEnabled || freemodEnabled) && effectiveRoomCode) {
      loadMultiplayerService().then((multiplayerService) => {
        const mods = selection.activeMods || [];
        return Promise.all([
          freeplayEnabled && multiplayerService.setFreeplayOverride({
            difficultyName: selection.difficulty?.name || '',
          }),
          freemodEnabled && multiplayerService.setFreemodOverride({
            mods: mods.map(m => m!.id),
            modNames: mods.map(m => m!.shortName),
            modSettings: modValues(),
          }),
        ]);
      }).catch(error => console.error(error));
      // Back to the room without starting a game
      onNavigate('multiplayerRoom', { roomCode: effectiveRoomCode });
      return;
    }

    onSelectMap(selection);

    if (multiplayerMode && effectiveRoomCode) {
      loadMultiplayerService().then((multiplayerService) => {
        const mods = selection.activeMods || [];
        return multiplayerService.selectMap({
          mapsetId: selection.map?.mapsetId || '',
          difficultyName: selection.difficulty?.name || '',
          songName: selection.map?.songName || '',
          artistName: selection.map?.artistName || '',
          starRating: getModdedStarRating(selection.difficulty, selection.map,
            liveRunMods(selection.difficulty, { activeMods: mods })),
          mods: mods.map(m => m!.id),
          modNames: mods.map(m => m!.shortName),
          modSettings: modValues(),
          rtmUrl: selection.map?.rtmUrl || '',
        });
      }).catch(error => console.error(error));
    }
  }, [onSelectMap, onNavigate, multiplayerMode, effectiveRoomCode, freeplayEnabled, freemodEnabled]);

  const navigate = useCallback((screen: Screen, data?: NavigationParams | null) => {
    if (multiplayerMode && (screen === 'loading' || screen === 'menu') && effectiveRoomCode) {
      onNavigate('multiplayerRoom', { roomCode: effectiveRoomCode });
      return;
    }
    onNavigate(screen, data);
  }, [onNavigate, multiplayerMode, effectiveRoomCode]);

  return {
    onSelectMap: selectMap, onNavigate: navigate, multiplayerMode, freeplayMapsetId,
    restrictedMods
  };
};
