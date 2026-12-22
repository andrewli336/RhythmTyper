// Song select's full-screen states: loading, error, and an empty library

import { UI_FONT } from '../../../constants/fonts';
import { getThemeColor } from "../../../core/rendering/themeColors";
import { s, sf } from "../../uiScaling";
import { emptyLibraryBrowseButton, errorRetryButton } from './layout';
import { drawRoundedRect } from '../../../core/rendering/canvasDrawing';
import { drawButton } from './DrawingUtils';
import type { HoverTarget } from './hitTest';

type Ctx = CanvasRenderingContext2D | null;
type Canvas = HTMLCanvasElement | null;

const fillScreen = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => {
  const width = canvas.offsetWidth;
  const height = canvas.offsetHeight;
  ctx.fillStyle = getThemeColor('--bg-primary');
  ctx.fillRect(0, 0, width, height);
  return { width, height };
};

export const drawLoadingScreen = (ctx: Ctx, canvas: Canvas): void => {
  if (!ctx || !canvas) return;

  const { width, height } = fillScreen(ctx, canvas);

  ctx.font = '32px ' + UI_FONT;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Loading maps...', width / 2, height / 2);
};

export const drawErrorScreen = (ctx: Ctx, canvas: Canvas, error: string, hoveredElement: HoverTarget | null): void => {
  if (!ctx || !canvas) return;

  const { width, height } = fillScreen(ctx, canvas);

  ctx.font = '24px ' + UI_FONT;
  ctx.fillStyle = '#ff6b6b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('❌ ' + error, width / 2, height / 2 - 50);

  const retryButton = errorRetryButton({ canvasWidth: width, canvasHeight: height });
  drawButton(ctx, retryButton.x, retryButton.y, retryButton.width, retryButton.height, 'Try Again', hoveredElement === 'retry-button');
};

export const drawNoMapsScreen = (ctx: Ctx, canvas: Canvas, hoveredElement: HoverTarget | null): void => {
  if (!ctx || !canvas) return;

  const { width, height } = fillScreen(ctx, canvas);

  ctx.font = sf(32);
  ctx.fillStyle = getThemeColor('--text-muted');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('No maps', width / 2, height / 2 - s(30));

  // The rect the hit-tester uses
  const { x: buttonX, y: buttonY, width: buttonWidth, height: buttonHeight } =
    emptyLibraryBrowseButton({ canvasWidth: width, canvasHeight: height, s });

  const isHovering = typeof hoveredElement === 'object' && hoveredElement?.type === 'no-maps-browse-button';

  // Fill only, since drawRoundedRect skips the stroke if strokeStyle is left out
  drawRoundedRect(ctx, buttonX, buttonY, buttonWidth, buttonHeight, s(8),
    isHovering ? getThemeColor('--accent-primary-hover') : getThemeColor('--accent-primary'));

  ctx.font = sf(18);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Browse community maps', width / 2, buttonY + buttonHeight / 2);
};
