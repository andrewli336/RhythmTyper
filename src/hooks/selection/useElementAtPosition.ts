import { useCallback } from 'react';
import { elementAt } from '../../ui/features/selection/hitTest';
import { measureMapperText } from '../../ui/features/selection/DrawingUtils';
import { s, getDifficultyHeight } from "../../ui/uiScaling";
import type { HoverTarget } from '../../ui/features/selection/hitTest';
import type { SelectionScope } from './selectionScope';

export type ElementAtPosition = (x: number, y: number) => HoverTarget | null;

// What the pointer is over on the selection canvas, named the way elementAt names it
export const useElementAtPosition = ({
  canvas, selectedMap, selectedMapId, selectedDifficulty, isDifficultyReadyToPlay,
  scrollOffset, maps, filteredMaps, loading, error, leaderboardScores,
  leaderboardScrollOffset, showSortDropdown, showBoardSortDropdown,
  showCollectionDropdown, collections, showMods, keyboardModalOpen,
  calculateLeaderboardPositions, getPanelYPosition, getListYPosition, getCardHeightValue
}: SelectionScope): ElementAtPosition => {
  // Shared by hover and click, so a click acts on whatever is drawn as hovered
  const getElementAtPosition = useCallback((x: number, y: number) => {
    if (!canvas) return null;

    const { toggleButtonsY, leaderboardY, leaderboardHeight } = calculateLeaderboardPositions();
    const hasDifficulty = !!selectedMap?.difficulties?.[selectedDifficulty];
    const ctx = canvas.getContext('2d');

    return elementAt(x, y, {
      s,
      canvasWidth: canvas.offsetWidth,
      canvasHeight: canvas.offsetHeight,
      loading,
      error,
      libraryEmpty: maps.length === 0,
      overlayOpen: keyboardModalOpen || showMods,
      panelY: getPanelYPosition(),
      listY: getListYPosition(),
      board: {
        toggleY: toggleButtonsY, leaderboardY, leaderboardHeight,
        count: leaderboardScores.length, scrollOffset: leaderboardScrollOffset,
        sortOpen: showBoardSortDropdown
      },
      mapper: {
        map: selectedMap,
        hasDifficulty,
        showDifficultyStats: hasDifficulty && isDifficultyReadyToPlay,
        measure: ctx ? (t: string) => measureMapperText(ctx, t) : null
      },
      sortOpen: showSortDropdown,
      collectionOpen: showCollectionDropdown,
      collectionCount: collections.length,
      list: {
        filteredMaps,
        selectedMapId,
        scrollOffset,
        cardHeight: getCardHeightValue(),
        difficultyHeight: getDifficultyHeight()
      }
    });
  }, [canvas, selectedMap, selectedMapId, selectedDifficulty, isDifficultyReadyToPlay, scrollOffset, maps, filteredMaps, loading, error, leaderboardScores.length, leaderboardScrollOffset, showSortDropdown, showBoardSortDropdown, showCollectionDropdown, collections, showMods, keyboardModalOpen, calculateLeaderboardPositions, getPanelYPosition, getListYPosition, getCardHeightValue]);

  return getElementAtPosition;
};
