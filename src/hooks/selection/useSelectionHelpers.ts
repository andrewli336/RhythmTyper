// Helpers for song select's position, scroll and navigation

import { saveSelectionView } from '../../ui/features/selection/selectionView';
import { useCallback } from 'react';
import { s, getPanelYPosition, getCardHeight, getDifficultyHeight } from "../../ui/uiScaling";
import { getMapId } from '../../ui/features/selection/selectionHelpers';
import { leaderboardArea, rowCentreY, leftPanelFlow, rightPanelChrome } from '../../ui/features/selection/layout';
import { animateScrollTo, offsetFromListTop } from '../../ui/features/selection/scrollAnimation';
import { replayLastMouseMove } from './lastMouse';
import type { Screen, NavigationParams } from '../../core/navigation/navigationStack';
import type { SelectionScope } from './selectionScope';

interface LeaderboardPositions {
  toggleButtonsY: number;
  leaderboardY: number;
  leaderboardHeight: number;
}

export interface SelectionHelpers {
  getListYPosition: () => number;
  calculateLeaderboardPositions: () => LeaderboardPositions;
  calculateScrollForIndex: (targetIndex: number, difficultyIndex?: number | null) => number;
  scrollToMap: (mapId: string | null | undefined, difficultyIndex?: number | null) => void;
  handleNavigation: (screen: Screen, data?: NavigationParams) => void;
  saveCurrentView: () => void;
}

export const useSelectionHelpers = ({
  filteredMaps, selectedMap, selectedMapId, selectedDifficulty, selectedRenderDifficulty, isDifficultyReadyToPlay,
  canvas, scrollOffsetRef, setScrollOffset, canvasRef, searchQuery, sortBy, onNavigate
}: SelectionScope): SelectionHelpers => {
  const getListYPosition = useCallback(() => {
    const panelY = getPanelYPosition();
    return panelY + rightPanelChrome({ panelX: 0, panelY, s }).panelHeight;
  }, []);

  // From the same walk over the panels that the renderer draws with
  const calculateLeaderboardPositions = useCallback(() => {
    const panelY = getPanelYPosition();
    const currentDiff = selectedMap?.difficulties?.[selectedDifficulty];
    const { toggleY, leaderboardY } = leftPanelFlow({
      panelY,
      hasDifficulty: !!currentDiff,
      showDifficultyStats: !!currentDiff && isDifficultyReadyToPlay,
      s
    });

    const { height: fullPanelHeight } = leaderboardArea({
      canvasHeight: canvas?.offsetHeight || window.innerHeight, panelY, s,
    });

    return {
      toggleButtonsY: toggleY,
      leaderboardY,
      leaderboardHeight: fullPanelHeight - (leaderboardY - panelY)
    };
  }, [selectedMap, selectedDifficulty, isDifficultyReadyToPlay, canvas]);

  // The scroll offset that centres row `targetIndex`, from the same walk the renderer draws with
  const calculateScrollForIndex = useCallback((targetIndex: number, difficultyIndex: number | null = null) => {
    const y = rowCentreY({
      filteredMaps,
      targetIndex,
      difficultyIndex,
      cardHeight: getCardHeight(),
      difficultyHeight: getDifficultyHeight()
    });
    return y === null ? 0 : y - offsetFromListTop(getListYPosition());
  }, [getListYPosition, filteredMaps]);

  const scrollToMap = useCallback((mapId: string | null | undefined, difficultyIndex: number | null = null) => {
    if (!mapId || !filteredMaps.length) return;

    // With difficulty cards, match BOTH the mapset and the difficulty
    const targetIndex = filteredMaps.findIndex(b => {
      if (getMapId(b) !== mapId) return false;
      if (b._isDifficultyEntry && difficultyIndex !== null) {
        return b._difficultyIndex === difficultyIndex;
      }
      return true;
    });

    if (targetIndex !== -1) {
      // From the ref, so this callback doesn't get rebuilt on every wheel tick
      animateScrollTo(scrollOffsetRef.current, calculateScrollForIndex(targetIndex, difficultyIndex), setScrollOffset, () => {
        // Rows moved under a cursor that's standing still, so hover is out of date
        replayLastMouseMove(canvasRef.current);
      });
    }
  // scrollOffset is read from a ref, so it isn't listed
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredMaps, calculateScrollForIndex]);

  const saveCurrentView = useCallback(() => {
    saveSelectionView({
      selectedMapId: selectedMapId ?? null,
      // Identity, not position, since a star rating recalc reorders the list
      selectedDiffId: selectedRenderDifficulty?.diffId ?? null,
      scrollOffset: scrollOffsetRef.current,
      searchQuery,
      sortBy
    });
  // scrollOffset is read from a ref, so it isn't listed
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMapId, selectedRenderDifficulty, searchQuery, sortBy]);

  const handleNavigation = useCallback((screen: Screen, data?: NavigationParams) => {
    if (screen !== 'mapSelection') saveCurrentView();
    onNavigate(screen, data);
  }, [onNavigate, saveCurrentView]);

  return {
    getListYPosition, calculateLeaderboardPositions, calculateScrollForIndex, scrollToMap,
    handleNavigation, saveCurrentView
  };
};
