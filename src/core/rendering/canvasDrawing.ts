import { getCanvasColors } from './themeColors';
import { getFont } from '../../constants/fonts';
import { audioManager } from '../managers/audioManager';
import { truncateText } from './textFit';
import { colorWithAlpha } from './colorUtils';
import type { TimingPoint } from '../../types/notes';

interface MetronomeBeat {
  beatProgress: number;
  beatNumber: number;
  timingPoint: Pick<TimingPoint, 'bpm'>;
}

// `radius` is a number, or a [tl, tr, br, bl] array we draw by hand (for square corners)
export const drawRoundedRect = (
  ctx: CanvasRenderingContext2D | null | undefined, x: number, y: number, width: number, height: number,
  radius: number | readonly number[], fillStyle?: string | CanvasGradient | null, strokeStyle?: string | CanvasGradient | null, lineWidth = 2
) => {
  if (!ctx) return;

  ctx.save();
  ctx.beginPath();
  if (Array.isArray(radius)) {
    const [tl, tr, br, bl] = radius;
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + width - tr, y);
    if (tr > 0) ctx.quadraticCurveTo(x + width, y, x + width, y + tr);
    ctx.lineTo(x + width, y + height - br);
    if (br > 0) ctx.quadraticCurveTo(x + width, y + height, x + width - br, y + height);
    ctx.lineTo(x + bl, y + height);
    if (bl > 0) ctx.quadraticCurveTo(x, y + height, x, y + height - bl);
    ctx.lineTo(x, y + tl);
    if (tl > 0) ctx.quadraticCurveTo(x, y, x + tl, y);
    ctx.closePath();
  } else {
    ctx.roundRect(x, y, width, height, radius);
  }

  if (fillStyle && fillStyle !== 'transparent') {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
};

export const drawText = (
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number, font = getFont(24),
  fillStyle: string | CanvasGradient = '#ffffff', align: CanvasTextAlign = 'left'
) => {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = fillStyle;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
};

// Returns the colour the label or icon should use, for drawIconButton too
export const drawButtonChrome = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, isActive = false, isHovered = false): string => {
  const colors = getCanvasColors();
  let fillStyle = colors.secondary;
  let borderStyle = colors.border;

  if (isActive && isHovered) {
    fillStyle = colors.accentPrimaryHover;
    borderStyle = colors.primary;
  } else if (isActive) {
    fillStyle = colors.primary;
    borderStyle = colors.accentPrimaryHover;
  } else if (isHovered) {
    fillStyle = colors.hover;
    borderStyle = colors.primary;
  }

  drawRoundedRect(ctx, x, y, width, height, 8, fillStyle, borderStyle);

  return isActive ? colors.text : colors.textSecondary;
};

export const drawButton = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, height: number, isActive = false, isHovered = false) => {
  const textColor = drawButtonChrome(ctx, x, y, width, height, isActive, isHovered);
  drawText(ctx, text, x + width/2, y + height/2, getFont(16), textColor, 'center');
};

export const drawInput = (
  ctx: CanvasRenderingContext2D, value: string | null | undefined, placeholder: string, x: number, y: number,
  width: number, height: number, isFocused = false
) => {
  const colors = getCanvasColors();
  const borderColor = isFocused ? colors.primary : colors.border;
  const backgroundColor = isFocused ? colors.secondary : colors.tertiary;

  drawRoundedRect(ctx, x, y, width, height, 6, backgroundColor, borderColor);

  const displayText = value || placeholder;
  const textColor = value ? colors.text : colors.textMuted;

  const textPadding = 15;
  const availableWidth = width - (textPadding * 2);

  // Cut short unless it's focused (the full text shows while you're editing)
  const font = getFont(16);
  const truncatedText = isFocused ? displayText : truncateText(ctx, displayText, availableWidth, font);

  ctx.save();
  ctx.font = font;
  ctx.fillStyle = textColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncatedText, x + textPadding, y + height/2);

  if (isFocused && value) {
    const textWidth = ctx.measureText(value).width;
    const cursorX = x + textPadding + textWidth;

    const time = Date.now();
    if (Math.floor(time / 500) % 2 === 0) {
      ctx.fillStyle = colors.text;
      ctx.fillRect(cursorX, y + 8, 2, height - 16);
    }
  }
  ctx.restore();
};

// The dial, plus the arm swung `angle` from upright with its bob
const drawPendulum = (ctx: CanvasRenderingContext2D, centerX: number, centerY: number, radius: number, angle: number, dialColor: string, armColor: string) => {
  ctx.strokeStyle = dialColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.stroke();

  const armLength = radius * 0.8;
  const armEndX = centerX + Math.sin(angle) * armLength;
  const armEndY = centerY - Math.cos(angle) * armLength;
  ctx.strokeStyle = armColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(centerX, centerY - radius * 0.1);
  ctx.lineTo(armEndX, armEndY);
  ctx.stroke();

  ctx.fillStyle = armColor;
  ctx.beginPath();
  ctx.arc(armEndX, armEndY, 8, 0, Math.PI * 2);
  ctx.fill();
};

// Swings with the beat while the audio's playing, else rests grey
export const drawSimpleMetronome = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, beatInfo: MetronomeBeat | null | undefined) => {
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  const radius = Math.min(width, height) / 2 - 10;

  ctx.save();
  ctx.font = getFont(16);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (!beatInfo || !audioManager.isPlaying) {
    drawPendulum(ctx, centerX, centerY, radius, 0, '#333', '#555');
    ctx.fillStyle = '#888';
    ctx.fillText('Metronome', centerX, centerY + radius + 25);
    ctx.restore();
    return;
  }

  const accent = getCanvasColors().primary;
  drawPendulum(ctx, centerX, centerY, radius, Math.sin(beatInfo.beatProgress * Math.PI * 2) * Math.PI / 3, '#444', accent);

  if (beatInfo.beatProgress < 0.1) {
    ctx.fillStyle = colorWithAlpha(accent, 1 - (beatInfo.beatProgress * 10));
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius + 5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${beatInfo.timingPoint.bpm} BPM`, centerX, centerY + radius + 25);

  ctx.fillStyle = '#d1d5db';
  ctx.font = getFont(14);
  ctx.fillText(`Beat: ${Math.floor(beatInfo.beatNumber) + 1}`, centerX, centerY + radius + 45);

  ctx.restore();
};
