// Canvas drawing helpers for song select

import { s, sf } from "../../uiScaling";
import { drawRoundedRect } from "../../../core/rendering/canvasDrawing";
import { UI_FONT } from "../../../constants/fonts";
import { getStatusDisplay } from "../../../constants/mapStatus";
import { drawStarRatingPill as drawStarRatingPillBase } from '../../../core/rendering/canvasStars';
import { keyModeColor, KEY_MODE_TEXT_COLOR } from "../../../constants/keyModeDisplay";
import { keyModeLabel } from "../../../core/systems/maps/keyMode";
import type { StarRatingPillOptions } from '../../../core/rendering/canvasStars';

export const drawText = (
  ctx: CanvasRenderingContext2D | null | undefined, text: string, x: number, y: number, font: string, color: string,
  align: CanvasTextAlign = 'left', baseline: CanvasTextBaseline = 'top'
): void => {
  if (!ctx) return;

  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(text, x, y);
};

export const drawButton = (
  ctx: CanvasRenderingContext2D | null | undefined, x: number, y: number, width: number, height: number, text: string,
  hovered = false, bgColor: string | null = null
): void => {
  if (!ctx) return;

  const bg = bgColor || (hovered ? 'rgba(255, 255, 255, 0.2)' : 'rgba(255, 255, 255, 0.1)');
  const stroke = hovered ? 'rgba(255, 255, 255, 0.4)' : 'rgba(255, 255, 255, 0.2)';

  drawRoundedRect(ctx, x, y, width, height, s(8), bg, stroke);
  drawText(ctx, text, x + width / 2, y + height / 2, sf(14), '#ffffff', 'center', 'middle');
};

export const drawStarRatingPill = (
  ctx: CanvasRenderingContext2D, x: number, y: number, starRating: number, options: StarRatingPillOptions = {}
): { width: number; height: number } =>
  drawStarRatingPillBase(ctx, x, y, starRating, { ...options, scale: s });

// The status pill's height, shared by the key-mode capsules beside it
export const statusPillHeight = (): number => s(22);

// The status pill (info panel and every list card), returning its width
export const drawStatusPill = (ctx: CanvasRenderingContext2D, x: number, y: number, status: string | null | undefined): number => {
  const { label, color } = getStatusDisplay(status);
  const font = sf(13, UI_FONT, 'bold');

  ctx.save();
  ctx.font = font;
  const width = ctx.measureText(label).width + s(20);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, width, statusPillHeight(), statusPillHeight() / 2);
  ctx.fill();
  ctx.restore();

  drawText(ctx, label, x + width / 2, y + statusPillHeight() / 2, font, '#ffffff', 'center', 'middle');
  return width;
};

export const drawVideoPill = (ctx: CanvasRenderingContext2D, x: number, y: number): void => {
  const width = s(55);
  const height = s(14);

  ctx.save();
  ctx.fillStyle = '#9333ea';
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, s(7));
  ctx.fill();
  ctx.restore();

  drawText(ctx, 'VIDEO', x + width / 2, y + height / 2, sf(10, UI_FONT, 'bold'), '#ffffff', 'center', 'middle');
};

// Draws a "40K" capsule with its top at y, and returns its width
// Sizes are unscaled, except heightPx, which is already scaled to match the height
// measured for the pill beside it
export const drawKeyModePill = (
  ctx: CanvasRenderingContext2D, x: number, y: number, keyCount: number,
  { height = 18, heightPx, fontSize = 11 }: { height?: number; heightPx?: number; fontSize?: number } = {}
): number => {
  const label = keyModeLabel(keyCount);
  const font = sf(fontSize, UI_FONT, 'bold');
  const h = heightPx ?? s(height);

  ctx.save();
  ctx.font = font;
  // Set before measuring, because the ascent is measured from the current baseline,
  // and the last drawText left it at 'top'
  ctx.textBaseline = 'alphabetic';
  const metrics = ctx.measureText(label);
  const width = metrics.width + h * 0.9;
  ctx.fillStyle = keyModeColor(keyCount);
  ctx.beginPath();
  ctx.roundRect(x, y, width, h, h / 2);
  ctx.fill();

  // Centred on the glyphs' own box, since "40K" has no descenders and 'middle' would sit off-centre
  const inkHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
  ctx.fillStyle = KEY_MODE_TEXT_COLOR;
  ctx.textAlign = 'center';
  ctx.fillText(label, x + width / 2, y + (h - inkHeight) / 2 + metrics.actualBoundingBoxAscent);
  ctx.restore();
  return width;
};

export function measureTextWidth(ctx: CanvasRenderingContext2D, text: string, font: string): number {
  ctx.save();
  ctx.font = font;
  const width = ctx.measureText(text).width;
  ctx.restore();
  return width;
}

export const measureMapperText = (ctx: CanvasRenderingContext2D, text: string): number => measureTextWidth(ctx, text, sf(14));
