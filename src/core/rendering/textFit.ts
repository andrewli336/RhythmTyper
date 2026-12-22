// Fitting text into a width, apart from canvasDrawing, whose audioManager import breaks node tests

import { getFont } from '../../constants/fonts';

// `text` shortened with an ellipsis to fit, measured in `font`, so pass the one you draw with
export function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, font?: string, ellipsis?: string): string;
export function truncateText(
  ctx: CanvasRenderingContext2D, text: string | null | undefined, maxWidth: number, font?: string, ellipsis?: string
): string | null | undefined;
export function truncateText(
  ctx: CanvasRenderingContext2D, text: string | null | undefined, maxWidth: number, font = getFont(16), ellipsis = '...'
): string | null | undefined {
  if (!text) return text;

  ctx.save();
  ctx.font = font;

  if (ctx.measureText(text).width <= maxWidth) {
    ctx.restore();
    return text;
  }

  const availableWidth = maxWidth - ctx.measureText(ellipsis).width;

  let left = 0;
  let right = text.length;
  // Empty, not `text`, when not even one character fits
  let result = '';

  while (left < right) {
    const mid = Math.floor((left + right + 1) / 2);
    const candidate = text.substring(0, mid);

    if (ctx.measureText(candidate).width <= availableWidth) {
      result = candidate;
      left = mid;
    } else {
      right = mid - 1;
    }
  }

  ctx.restore();
  return result + ellipsis;
}
