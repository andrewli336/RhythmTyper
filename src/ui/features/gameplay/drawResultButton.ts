// Draws one end-of-play button (ScoreScreen and FailMenu) from resultButtonsLayout.ts' geometry

import { getFont } from '../../../constants/fonts';
import { getThemeColor } from '../../../core/rendering/themeColors';
import { RESULT_BUTTON, drawnRect, type ButtonRect } from './resultButtonsLayout';

interface ResultButtonDraw {
  rect: ButtonRect;
  label: string;
  isHovered: boolean;
  textOffsetY?: number;
}

// FailMenu's label sits 9px low on an alphabetic baseline, and ScoreScreen centres it
// Both are kept so neither screen's buttons move
export function drawResultButton(ctx: CanvasRenderingContext2D, { rect, label, isHovered, textOffsetY = 0 }: ResultButtonDraw): void {
  const accent = getThemeColor('--accent-primary');
  const accentHover = getThemeColor('--accent-primary-hover') || accent;
  const r = drawnRect(rect, isHovered);

  ctx.save();
  if (isHovered) {
    ctx.shadowColor = accent;
    ctx.shadowBlur = 25;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 6;
  }
  ctx.fillStyle = getThemeColor('--bg-secondary');
  ctx.strokeStyle = isHovered ? accentHover : accent;
  ctx.lineWidth = isHovered ? 4 : 3;
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.width, r.height, RESULT_BUTTON.radius);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = getFont(28, 'bold');
  ctx.textAlign = 'center';
  if (textOffsetY === 0) ctx.textBaseline = 'middle';
  ctx.fillText(label, r.x + r.width / 2, r.y + r.height / 2 + textOffsetY);
}
