import { drawRoundedRect, drawText } from './canvasDrawing';
import { getCanvasColors } from './themeColors';
import { getFont } from '../../constants/fonts';
import { isInsideElement } from './canvasUtility';
import type { Point, Rect } from '../../constants/ui/editorElements';

interface DropdownItem<V = unknown> {
  value: V;
  label: string;
}

interface DropdownListOptions<V = unknown> {
  x: number;
  y: number;
  width?: number;
  items?: readonly DropdownItem<V>[];
  selectedValue?: V | null;
  hoveredValue?: V | null;
  scrollOffset?: number;
  maxHeight?: number;
  title?: string | null;
}

export interface DropdownInfo {
  bounds: Rect;
  listBounds: Rect;
  itemHeight: number;
  scrollOffset: number;
  maxScrollOffset: number;
  needsScroll: boolean;
}

const ITEM_HEIGHT = 36;
const PADDING = 12;
const TITLE_HEIGHT = 40;
const DEFAULT_MAX_HEIGHT = 400;

// The scroll offset that puts item `index` in the middle of a list drawn the same way
export const centredScrollOffset = (itemCount: number, index: number, hasTitle: boolean, maxHeight = DEFAULT_MAX_HEIGHT): number => {
  const availableHeight = maxHeight - (hasTitle ? TITLE_HEIGHT : 0) - PADDING * 2;
  const maxScrollOffset = Math.max(0, itemCount * ITEM_HEIGHT - availableHeight);
  return Math.max(0, Math.min(maxScrollOffset, index * ITEM_HEIGHT - availableHeight / 2 + ITEM_HEIGHT / 2));
};

// Returns the bounds and scroll info getDropdownItemAt and isInsideDropdown need
export const drawDropdownList = <V>(ctx: CanvasRenderingContext2D, options: DropdownListOptions<V>): DropdownInfo => {
  const {
    x, y, width = 250, items = [], selectedValue = null, hoveredValue = null,
    scrollOffset = 0, maxHeight = DEFAULT_MAX_HEIGHT, title = null
  } = options;

  const colors = getCanvasColors();
  const itemHeight = ITEM_HEIGHT;
  const padding = PADDING;
  const headerHeight = title ? TITLE_HEIGHT : 0;

  const contentHeight = items.length * itemHeight;
  const availableHeight = maxHeight - headerHeight - padding * 2;
  const needsScroll = contentHeight > availableHeight;
  const visibleHeight = needsScroll ? availableHeight : contentHeight;
  const totalHeight = headerHeight + visibleHeight + padding * 2;

  drawRoundedRect(ctx, x, y, width, totalHeight, 8, colors.secondary, colors.primary);
  if (title) drawText(ctx, title, x + width / 2, y + headerHeight / 2, getFont(16, 'bold'), colors.text, 'center');

  const listY = y + headerHeight + padding;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + padding, listY, width - padding * 2, visibleHeight);
  ctx.clip();

  const startIndex = Math.max(0, Math.floor(scrollOffset / itemHeight));
  const endIndex = Math.min(items.length, Math.ceil((scrollOffset + visibleHeight) / itemHeight) + 1);

  for (let i = startIndex; i < endIndex; i++) {
    const item = items[i];
    const itemY = listY + (i * itemHeight) - scrollOffset;

    if (itemY + itemHeight < listY || itemY > listY + visibleHeight) {
      continue;
    }

    const isSelected = item.value === selectedValue;
    const highlight = isSelected ? colors.primary : item.value === hoveredValue ? colors.hover : null;
    if (highlight) drawRoundedRect(ctx, x + padding + 4, itemY + 2, width - padding * 2 - 8, itemHeight - 4, 4, highlight, null);
    drawText(ctx, item.label, x + padding + 12, itemY + itemHeight / 2, getFont(15), isSelected ? colors.text : colors.textSecondary, 'left');
  }

  ctx.restore();

  const maxScrollOffset = Math.max(0, contentHeight - visibleHeight);
  if (needsScroll) {
    const scrollbarWidth = 6;
    const scrollbarX = x + width - padding - scrollbarWidth;
    drawRoundedRect(ctx, scrollbarX, listY, scrollbarWidth, visibleHeight, 3, colors.tertiary, null);

    const thumbHeight = Math.max(30, (visibleHeight / contentHeight) * visibleHeight);
    const scrollProgress = maxScrollOffset > 0 ? scrollOffset / maxScrollOffset : 0;
    const thumbY = listY + scrollProgress * (visibleHeight - thumbHeight);
    drawRoundedRect(ctx, scrollbarX, thumbY, scrollbarWidth, thumbHeight, 3, colors.textMuted, null);
  }

  return {
    bounds: { x, y, width, height: totalHeight },
    listBounds: {
      x: x + padding,
      y: listY,
      width: width - padding * 2,
      height: visibleHeight
    },
    itemHeight,
    scrollOffset,
    maxScrollOffset,
    needsScroll,
  };
};

export const getDropdownItemAt = <T>(coords: Point, dropdownInfo: DropdownInfo, items: readonly T[]): T | null => {
  const { listBounds, itemHeight, scrollOffset } = dropdownInfo;
  if (!isInsideElement(coords, listBounds)) return null;
  const itemIndex = Math.floor((coords.y - listBounds.y + scrollOffset) / itemHeight);
  return items[itemIndex] ?? null;
};

export const isInsideDropdown = (coords: Point, dropdownInfo: DropdownInfo | null | undefined): boolean =>
  !!dropdownInfo && isInsideElement(coords, dropdownInfo.bounds);
