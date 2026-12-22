import { useCallback, useRef } from 'react';
import { leftPanelChrome, listRows, hitTestList, listTotalHeight, rightPanelRect, leaderboardRows } from '../../ui/features/selection/layout';
import { s, getDifficultyHeight } from "../../ui/uiScaling";
import { cancelScrollAnimation, rubberBand, scrollBounds } from '../../ui/features/selection/scrollAnimation';
import { canvasPoint } from './canvasPoint';
import { rememberMousePosition } from './lastMouse';
import type { ListEntry } from './useMapSorting';
import type { SelectionScope } from './selectionScope';

// The card menu a right click opens, with the list's offset then so it follows its card
export interface SelectionContextMenu {
  x: number;
  y: number;
  scrollOffset: number;
  map: ListEntry;
  diffId: string | null;
}

// What the touch drag feeds handleWheel: the fields of a wheel event that it reads
type WheelLike = Pick<WheelEvent, 'clientX' | 'clientY' | 'deltaY' | 'preventDefault'>;

export interface PointerHandlers {
  handleMouseMove: (e: MouseEvent) => void;
  handleWheel: (e: WheelLike) => void;
  handleMouseDown: (e: MouseEvent) => void;
  handleMouseUp: (e: MouseEvent) => void;
  handleContextMenu: (e: MouseEvent) => void;
}

// Pointer input on the selection canvas other than left clicks: hover, wheel and
// right-drag scrolling, and the right-click card menu when there was no drag
export const usePointerInput = ({
  canvas, getElementAtPosition, setHoveredElement, filteredMaps, selectedMapId,
  selectedDifficulty, scrollOffset, setScrollOffset, setIsAnimating, leaderboardScores,
  leaderboardScrollOffset, setLeaderboardScrollOffset, setContextMenu,
  calculateLeaderboardPositions, getPanelYPosition, getListYPosition, getCardHeightValue,
  getMapId
}: SelectionScope): PointerHandlers => {
  const isRightClickHeldRef = useRef(false);
  const didRightClickDragRef = useRef(false);

  const applyProportionalScroll = useCallback((mouseY: number) => {
    if (!canvas) return;

    const listY = getListYPosition();
    const effectiveY = Math.max(mouseY, listY);

    const scrollAreaHeight = canvas.offsetHeight - listY;

    const proportion = Math.max(0, Math.min(1, (effectiveY - listY) / scrollAreaHeight));

    const totalMapsHeight = listTotalHeight({
      filteredMaps,
      selectedMapId,
      cardHeight: getCardHeightValue(),
      difficultyHeight: getDifficultyHeight()
    });

    const { minScroll, maxScroll } = scrollBounds(totalMapsHeight, listY);
    const targetScroll = minScroll + proportion * (maxScroll - minScroll);

    cancelScrollAnimation();
    setScrollOffset(Math.max(minScroll, Math.min(targetScroll, maxScroll)));
    setIsAnimating(false);
  }, [canvas, filteredMaps, selectedMapId, getListYPosition, getCardHeightValue, setScrollOffset, setIsAnimating]);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!canvas) return;

    const { x, y } = canvasPoint(canvas, e);

    rememberMousePosition(e);

    if (isRightClickHeldRef.current) {
      didRightClickDragRef.current = true;
      applyProportionalScroll(y);
      return;
    }

    const newHoveredElement = getElementAtPosition(x, y);

    setHoveredElement(newHoveredElement);
  }, [canvas, getElementAtPosition, applyProportionalScroll, setHoveredElement]);

  const handleWheel = useCallback((e: WheelLike) => {
    if (!canvas) return;

    const { x, y } = canvasPoint(canvas, e);

    e.preventDefault();

    const { x: leftPanelX, width: leftPanelWidth } = leftPanelChrome({ toggleY: 0, s });
    const { leaderboardY, leaderboardHeight } = calculateLeaderboardPositions();

    if (x >= leftPanelX && x <= leftPanelX + leftPanelWidth &&
        y >= leaderboardY && y < leaderboardY + leaderboardHeight) {
      const { totalHeight } = leaderboardRows({
        count: leaderboardScores.length, panelX: leftPanelX, panelWidth: leftPanelWidth,
        leaderboardY, leaderboardHeight, s
      });

      setLeaderboardScrollOffset(rubberBand(
        leaderboardScrollOffset + e.deltaY,
        -s(50), // a little overscroll is allowed at the top
        // Far enough that the last score can reach the middle of the view
        Math.max(0, totalHeight - leaderboardHeight / 2),
        s(80)
      ));
      return;
    }

    // The player has the scroll now, so a scroll-to animation shouldn't keep pulling it back
    cancelScrollAnimation();
    setIsAnimating(false);

    const totalMapsHeight = listTotalHeight({
      filteredMaps,
      selectedMapId,
      cardHeight: getCardHeightValue(),
      difficultyHeight: getDifficultyHeight()
    });

    const { minScroll, maxScroll } = scrollBounds(totalMapsHeight, getListYPosition());
    setScrollOffset(rubberBand(scrollOffset + e.deltaY, minScroll, maxScroll, 80));
  }, [canvas, scrollOffset, leaderboardScrollOffset, leaderboardScores.length, filteredMaps, selectedMapId, calculateLeaderboardPositions, getListYPosition, getCardHeightValue, setLeaderboardScrollOffset, setIsAnimating, setScrollOffset]);

  const handleMouseDown = useCallback((e: MouseEvent) => {
    if (e.button !== 2) return;

    if (!canvas) return;

    const { x, y } = canvasPoint(canvas, e);
    const listY = getListYPosition();
    const panelY = getPanelYPosition();

    if (y >= panelY) {
      if (y >= listY) {
        const { x: panelX, width: panelWidth } = rightPanelRect({ canvasWidth: canvas.offsetWidth, s });
        if (x >= panelX && x <= panelX + panelWidth) {
          return;
        }
      }

      isRightClickHeldRef.current = true;
      didRightClickDragRef.current = false;
      applyProportionalScroll(y);
    }
  }, [canvas, getListYPosition, getPanelYPosition, applyProportionalScroll]);

  const handleMouseUp = useCallback((e: MouseEvent) => {
    if (e.button !== 2) return;

    isRightClickHeldRef.current = false;
  }, []);

  const handleContextMenu = useCallback((e: MouseEvent) => {
    e.preventDefault();

    if (didRightClickDragRef.current) {
      didRightClickDragRef.current = false;
      return;
    }

    if (!canvas) {
      return;
    }

    const { x, y } = canvasPoint(canvas, e);

    const { x: panelX, width: panelWidth } = rightPanelRect({ canvasWidth: canvas.offsetWidth, s });
    const listY = getListYPosition();
    const listHeight = canvas.offsetHeight - listY;

    const rows = listRows({
      filteredMaps,
      selectedMapId,
      listTop: listY,
      scrollOffset,
      cardHeight: getCardHeightValue(),
      difficultyHeight: getDifficultyHeight()
    });
    const hit = hitTestList(rows, { x, y, panelX, panelWidth, listTop: listY, listHeight });

    if (hit) {
      const map = filteredMaps[hit.filteredIndex];
      // Which difficulty "Open in Editor" opens: the clicked bar, the difficulty a
      // single-difficulty card stands for, or the selected one when the click is on the
      // selected card's header
      const diffId = hit.diffId
        || map._selectedDifficulty?.diffId
        || (getMapId(map) === selectedMapId ? map.difficulties?.[selectedDifficulty]?.diffId : null)
        || null;
      setContextMenu({
        x: e.clientX, y: e.clientY, scrollOffset: scrollOffset, map: map, diffId
      });
      return;
    }

    // Only reached if no context menu was shown
    applyProportionalScroll(y);
  }, [canvas, filteredMaps, scrollOffset, selectedMapId, selectedDifficulty, getMapId, getListYPosition, getCardHeightValue, setContextMenu, applyProportionalScroll]);

  return {
    handleMouseMove, handleWheel, handleMouseDown, handleMouseUp, handleContextMenu
  };
};
