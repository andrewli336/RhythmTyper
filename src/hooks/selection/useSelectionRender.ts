// Draws song select's canvas

import { useEffect, useMemo, useState } from 'react';
import { useSetting } from '../useSetting';
import { createCanvasLayer } from '../../core/rendering/canvasLayer';
import { getCanvasColors } from '../../core/rendering/themeColors';
import { drawBackground } from '../../ui/features/selection/BackgroundRenderer';
import { drawLoadingScreen, drawErrorScreen, drawNoMapsScreen } from '../../ui/features/selection/ScreenRenderers';
import { createDrawLeftPanel } from '../../ui/features/selection/LeftPanelRenderer';
import { createDrawBottomBar } from '../../ui/features/selection/BottomBarRenderer';
import { createDrawRightPanel } from '../../ui/features/selection/RightPanelRenderer';
import { createDrawMapCard } from '../../ui/features/selection/MapCardRenderer';
import { isLeftPanelHover } from '../../ui/features/selection/hitTest';
import type { SelectionScope } from './selectionScope';

export const useSelectionRender = ({
  ctx, canvas, loading, error, isInitialRenderComplete, maps, mapsForRender, filteredMaps,
  selectedRenderMap, selectedMapId, selectedDifficulty, isDifficultyReadyToPlay,
  activeMods, hoveredElement, focusedInput, searchQuery, sortBy, showSortDropdown,
  selectedCollection, showCollectionDropdown, collections, showMods, scrollOffset,
  getListYPosition, leaderboardMode, leaderboardSort, showBoardSortDropdown,
  boardModsOnly, leaderboardScores, leaderboardScrollOffset, scoresLoading, scoresError,
  backgroundImage, forceRenderKey, isVisible
}: SelectionScope): void => {
  const blurMapBackgrounds = useSetting('visual.blurMapBackgrounds') ?? 0;

  // Scrolling the list only draws the list again, on top of these
  const [backdropLayer] = useState(createCanvasLayer);
  const [baseLayer] = useState(createCanvasLayer); // The backdrop and the left panel
  useEffect(() => () => { baseLayer.clear(); backdropLayer.clear(); }, [baseLayer, backdropLayer]);

  // So hovering the list doesn't count as a change to the left panel
  const leftPanelHover = isLeftPanelHover(hoveredElement) ? hoveredElement : null;
  const drawLeftPanel = useMemo(() => createDrawLeftPanel({
    canvas, map: selectedRenderMap, selectedDifficulty, isDifficultyReadyToPlay,
    activeMods, leaderboardMode, leaderboardSort, showBoardSortDropdown, boardModsOnly,
    hoveredElement: leftPanelHover, leaderboardScores, leaderboardScrollOffset, scoresLoading,
    scoresError, backgroundImage, blurFactor: blurMapBackgrounds
  }), [canvas, selectedRenderMap, selectedDifficulty, isDifficultyReadyToPlay, activeMods, leaderboardMode, leaderboardSort, showBoardSortDropdown, boardModsOnly, leftPanelHover, leaderboardScores, leaderboardScrollOffset, scoresLoading, scoresError, backgroundImage, blurMapBackgrounds]);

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

    // Loading a map hides this screen with display: none, so the canvas measures 0
    // Drawing then would replace the layers with empty ones, so it waits for isVisible
    const { offsetWidth: width, offsetHeight: height } = canvas;
    if (width === 0 || height === 0) return;

    ctx.clearRect(0, 0, width, height);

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

    // The minute is for the scores' "5m ago", and the time for the loading spinner
    const baseInputs = [
      width, height, drawLeftPanel, forceRenderKey, getCanvasColors(),
      Math.floor(Date.now() / 60_000), scoresLoading && Date.now()
    ];
    baseLayer.draw(ctx, baseInputs, (baseCtx) => {
      backdropLayer.draw(baseCtx, [width, height, backgroundImage, blurMapBackgrounds], (backdropCtx) => {
        drawBackground(backdropCtx, canvas, backgroundImage, blurMapBackgrounds);
      });
      drawLeftPanel(baseCtx);
    });
    drawRightPanel();
    drawBottomBar();
  // Listed by the state the drawing depends on, not by the drawers built from that state
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, canvas, selectedMapId, selectedDifficulty, hoveredElement, scrollOffset, backgroundImage, mapsForRender, searchQuery, focusedInput, leaderboardScrollOffset, leaderboardScores, scoresLoading, scoresError, loading, error, sortBy, leaderboardMode, leaderboardSort, showBoardSortDropdown, boardModsOnly, showSortDropdown, showCollectionDropdown, collections, selectedCollection, showMods, activeMods, isInitialRenderComplete, isDifficultyReadyToPlay, forceRenderKey, blurMapBackgrounds, isVisible]);
};
