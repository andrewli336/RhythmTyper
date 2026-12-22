// Draws song select's canvas

import { useEffect, useMemo } from 'react';
import { useSetting } from '../useSetting';
import { drawBackground } from '../../ui/features/selection/BackgroundRenderer';
import { drawLoadingScreen, drawErrorScreen, drawNoMapsScreen } from '../../ui/features/selection/ScreenRenderers';
import { createDrawLeftPanel } from '../../ui/features/selection/LeftPanelRenderer';
import { createDrawBottomBar } from '../../ui/features/selection/BottomBarRenderer';
import { createDrawRightPanel } from '../../ui/features/selection/RightPanelRenderer';
import { createDrawMapCard } from '../../ui/features/selection/MapCardRenderer';
import type { SelectionScope } from './selectionScope';

export const useSelectionRender = ({
  ctx, canvas, loading, error, isInitialRenderComplete, maps, mapsForRender, filteredMaps,
  selectedRenderMap, selectedMapId, selectedDifficulty, isDifficultyReadyToPlay,
  activeMods, hoveredElement, focusedInput, searchQuery, sortBy, showSortDropdown,
  selectedCollection, showCollectionDropdown, collections, showMods, scrollOffset,
  getListYPosition, leaderboardMode, leaderboardSort, showBoardSortDropdown,
  boardModsOnly, leaderboardScores, leaderboardScrollOffset, scoresLoading, scoresError,
  backgroundImage, forceRenderKey
}: SelectionScope): void => {
  const blurMapBackgrounds = useSetting('visual.blurMapBackgrounds') ?? 0;

  const drawLeftPanel = useMemo(() => createDrawLeftPanel({
    ctx, canvas, map: selectedRenderMap, selectedDifficulty, isDifficultyReadyToPlay,
    activeMods, leaderboardMode, leaderboardSort, showBoardSortDropdown, boardModsOnly,
    hoveredElement, leaderboardScores, leaderboardScrollOffset, scoresLoading,
    scoresError, backgroundImage, blurFactor: blurMapBackgrounds
  }), [ctx, canvas, selectedRenderMap, selectedDifficulty, isDifficultyReadyToPlay, activeMods, leaderboardMode, leaderboardSort, showBoardSortDropdown, boardModsOnly, hoveredElement, leaderboardScores, leaderboardScrollOffset, scoresLoading, scoresError, backgroundImage, blurMapBackgrounds]);

  const drawBottomBar = useMemo(() => createDrawBottomBar({
    ctx, canvas, activeMods, hoveredElement
  }), [ctx, canvas, activeMods, hoveredElement]);

  const drawMapCard = useMemo(() => createDrawMapCard({
    ctx, hoveredElement, selectedDifficulty, activeMods, blurFactor: blurMapBackgrounds
  }), [ctx, hoveredElement, selectedDifficulty, activeMods, blurMapBackgrounds]);

  const drawRightPanel = useMemo(() => createDrawRightPanel({
    ctx, canvas, searchQuery, hoveredElement, sortBy, showSortDropdown,
    filteredMaps, selectedDifficulty, scrollOffset, selectedMapId, drawMapCard,
    getListYPosition, selectedCollection, showCollectionDropdown, collections
  }), [ctx, canvas, searchQuery, hoveredElement, sortBy, showSortDropdown, filteredMaps, selectedMapId, selectedDifficulty, scrollOffset, drawMapCard, getListYPosition, selectedCollection, showCollectionDropdown, collections]);

  useEffect(() => {
    if (!ctx || !canvas) return;

    ctx.clearRect(0, 0, canvas.offsetWidth, canvas.offsetHeight);

    if (loading || !isInitialRenderComplete) {
      drawLoadingScreen(ctx, canvas);
      return;
    }

    if (error) {
      drawErrorScreen(ctx, canvas, error, hoveredElement);
      return;
    }

    if (maps.length === 0) {
      drawNoMapsScreen(ctx, canvas, hoveredElement);
      return;
    }

    drawBackground(ctx, canvas, backgroundImage, blurMapBackgrounds);
    drawLeftPanel();
    drawRightPanel();
    drawBottomBar();
  // Listed by the state the drawing depends on, not by the drawers built from that state
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, canvas, selectedMapId, selectedDifficulty, hoveredElement, scrollOffset, backgroundImage, mapsForRender, searchQuery, focusedInput, leaderboardScrollOffset, leaderboardScores, scoresLoading, scoresError, loading, error, sortBy, leaderboardMode, leaderboardSort, showBoardSortDropdown, boardModsOnly, showSortDropdown, showCollectionDropdown, collections, selectedCollection, showMods, activeMods, isInitialRenderComplete, isDifficultyReadyToPlay, forceRenderKey, blurMapBackgrounds]);
};
