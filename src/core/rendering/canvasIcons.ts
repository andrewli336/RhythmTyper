// Draws Heroicons (solid, 24×24) on a canvas, the same set as the DOM <Icon>
import { ICONS } from '../../lib/icons/iconMap';
import { drawButtonChrome } from './canvasDrawing';
import type { IconName } from '../../lib/icons/iconMap';

interface IconOptions {
  alpha?: number | null;
  size?: number;
}

// opts.alpha multiplies globalAlpha, which is how disabled buttons dim
export function drawIcon(ctx: CanvasRenderingContext2D, name: IconName, cx: number, cy: number, size: number, color: string | CanvasGradient, opts: IconOptions = {}) {
  const icon = ICONS[name];
  if (!icon) return;
  const { alpha } = opts;

  ctx.save();
  if (alpha != null) ctx.globalAlpha *= alpha;
  ctx.translate(cx, cy);
  const s = size / 24;
  ctx.scale(s, s);
  ctx.translate(-12, -12); // Centre the 24×24 viewBox
  ctx.fillStyle = color;

  for (const { d, fillRule } of icon.paths) {
    ctx.fill(new Path2D(d), fillRule === 'evenodd' ? 'evenodd' : 'nonzero');
  }
  ctx.restore();
}

// drawButton's chrome, with a centred icon instead of text
export function drawIconButton(
  ctx: CanvasRenderingContext2D, iconName: IconName, x: number, y: number, width: number, height: number,
  isActive = false, isHovered = false, opts: IconOptions = {}
) {
  const iconColor = drawButtonChrome(ctx, x, y, width, height, isActive, isHovered);
  const size = opts.size || Math.min(width, height) * 0.55;
  drawIcon(ctx, iconName, x + width / 2, y + height / 2, size, iconColor, opts);
}
