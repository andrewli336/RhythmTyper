// Where the end-of-play buttons sit, shared by the drawing code and both screens' click
// handling, so clicks land on what's drawn

import { isInsideElement } from '../../../core/rendering/canvasUtility';
import type { Rect } from '../../../constants/ui/editorElements';

export type ButtonRect = Rect;
export type ResultAction = 'retry' | 'menu';
export type ResultButtonRects = Partial<Record<ResultAction, ButtonRect>>;

export const RESULT_BUTTON = {
  width: 320,
  height: 90,
  spacing: 40,
  radius: 12,
  hoverLift: 3,
};

// `{menu}` in multiplayer, otherwise `{retry, menu}`
// buttonY already includes the slide offset
export function resultButtons({ centerX, buttonY, multiplayer = false }: { centerX: number; buttonY: number; multiplayer?: boolean }): ResultButtonRects {
  const { width, height, spacing } = RESULT_BUTTON;

  if (multiplayer) {
    return { menu: { x: centerX - width / 2, y: buttonY, width, height } };
  }

  const startX = centerX - (width * 2 + spacing) / 2;
  return {
    retry: { x: startX, y: buttonY, width, height },
    menu: { x: startX + width + spacing, y: buttonY, width, height },
  };
}

export const drawnRect = (rect: ButtonRect, isHovered: boolean): ButtonRect =>
  isHovered ? { ...rect, y: rect.y - RESULT_BUTTON.hoverLift } : rect;

// Hit-tests the button's resting and risen rects together
// Using only drawnRect makes the hover flicker along the bottom edge as the button rises
const hitRect = (rect: ButtonRect): ButtonRect => ({
  ...rect,
  y: rect.y - RESULT_BUTTON.hoverLift,
  height: rect.height + RESULT_BUTTON.hoverLift,
});

export function buttonAt(rects: ResultButtonRects, x: number, y: number): ResultAction | null {
  const point = { x, y };
  for (const [action, rect] of Object.entries(rects) as [ResultAction, ButtonRect][]) {
    if (isInsideElement(point, hitRect(rect))) return action;
  }
  return null;
}
