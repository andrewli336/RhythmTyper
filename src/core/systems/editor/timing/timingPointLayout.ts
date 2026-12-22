// The timing-point list's geometry, shared by the renderer and the row/delete hit-tests so the
// hitboxes can't drift from what's drawn

import { UI_ELEMENTS, CANVAS_WIDTH } from '../../../../constants/uiConstants';
import type { Rect } from '../../../../constants/ui/editorElements';

interface TimingPointRowPosition {
  x: number;
  y: number;
  columnIndex: number;
  rowIndex: number;
}

interface TimingPointsListMetrics {
  columnWidth: number;
  startX: number;
  maxVisibleWidth: number;
  listHeight: number;
  totalWidth: number;
  needsScroll: boolean;
  canScrollLeft: boolean;
  canScrollRight: boolean;
  leftButton: Rect;
  rightButton: Rect;
}

export const POINTS_PER_COLUMN = 8;

// A row rect's inset from its anchor, centred on y because text uses baseline 'middle'
const ROW_RECT_INSET_X = 15;
const ROW_RECT_INSET_Y = 12;
const ROW_RECT_WIDTH_INSET = 50;
const ROW_RECT_HEIGHT = 24;

// The top-left anchor (x, y) of a row in canvas-logical space, plus its grid indices
export function getTimingPointRowPosition(index: number, scrollOffset = 0): TimingPointRowPosition {
  const columnIndex = Math.floor(index / POINTS_PER_COLUMN);
  const rowIndex = index % POINTS_PER_COLUMN;
  const x = UI_ELEMENTS.timingPointsStartX + (columnIndex * UI_ELEMENTS.timingPointsColumnWidth) - scrollOffset;
  const y = UI_ELEMENTS.timingPointsStartY + (rowIndex * UI_ELEMENTS.timingPointsRowHeight);
  return { x, y, columnIndex, rowIndex };
}

// The row rectangle you see and click (the selection highlight and the click hitbox)
export function getTimingPointRowRect(x: number, y: number): Rect {
  return {
    x: x + ROW_RECT_INSET_X,
    y: y - ROW_RECT_INSET_Y,
    width: UI_ELEMENTS.timingPointsColumnWidth - ROW_RECT_WIDTH_INSET,
    height: ROW_RECT_HEIGHT
  };
}

// The rectangle for a row's delete (×) button
export function getTimingPointDeleteRect(x: number, y: number): Rect {
  return {
    x: x + UI_ELEMENTS.timingPointDeleteOffset.x,
    y: y + UI_ELEMENTS.timingPointDeleteOffset.y,
    width: UI_ELEMENTS.timingPointDeleteButton.width,
    height: UI_ELEMENTS.timingPointDeleteButton.height
  };
}

// The width, scrolling and the two arrow rects, used by the renderer, the scroll
// hit-test and the hover pass alike
export function getTimingPointsListMetrics(count: number, scrollOffset = 0): TimingPointsListMetrics {
  const columnWidth = UI_ELEMENTS.timingPointsColumnWidth;
  const startX = UI_ELEMENTS.timingPointsStartX;
  const maxVisibleWidth = CANVAS_WIDTH - startX - 60; // Leaves room for the scroll buttons
  const listHeight = POINTS_PER_COLUMN * UI_ELEMENTS.timingPointsRowHeight + 20;

  const totalWidth = Math.ceil(count / POINTS_PER_COLUMN) * columnWidth;
  const needsScroll = totalWidth > maxVisibleWidth;
  const arrowY = UI_ELEMENTS.timingPointsStartY + listHeight / 2 - 15;

  return {
    columnWidth, startX, maxVisibleWidth, listHeight, totalWidth, needsScroll,
    canScrollLeft: needsScroll && scrollOffset > 0,
    canScrollRight: needsScroll && scrollOffset < totalWidth - maxVisibleWidth,
    leftButton: { x: startX - 35, y: arrowY, width: 30, height: 30 },
    rightButton: { x: startX + maxVisibleWidth + 5, y: arrowY, width: 30, height: 30 }
  };
}
