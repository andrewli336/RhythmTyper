import { s, sf } from "../../uiScaling";
import { UI_FONT } from '../../../constants/fonts';
import { drawText } from './DrawingUtils';
import { drawRoundedRect } from '../../../core/rendering/canvasDrawing';
import { formatRelativeTimeShort } from '../../../lib/utils/ui/relativeTime';
import { getGradeColor } from '../../../constants/uiConstants';
import settingsManager from '../../../core/managers/settingsManager';
import { isImageReady } from '../../../core/rendering/simpleCanvasSetup';
import { getModColor, modLabel, sortMods } from '../../../core/systems/mods/modUtils';
import { colorWithAlpha } from '../../../core/rendering/colorUtils';
import { getThemeColor } from '../../../core/rendering/themeColors';
import type { HoverTarget } from './hitTest';
import type { SelectionBoardRow } from '../../../hooks/selection/useScoreManagement';

// Give canvasWidth and canvasHeight when ctx draws offscreen, since a hidden canvas measures 0
export const drawLeaderboardEntry = (ctx: CanvasRenderingContext2D | null, {
  x, y, width, height, score, index, hoveredElement, backgroundImage = null,
  blurFactor = 0, canvasWidth: givenWidth, canvasHeight: givenHeight
}: {
  x: number; y: number; width: number; height: number; score: SelectionBoardRow; index: number;
  hoveredElement: HoverTarget | null; backgroundImage?: HTMLImageElement | null; blurFactor?: number;
  canvasWidth?: number; canvasHeight?: number;
}): void => {
  if (!ctx) return;

  const isHovered = hoveredElement === `leaderboard-${index}`;
  const isCurrentUser = score.isCurrentUser;

  let bgColor: string, borderColor: string;
  if (score.rank === 1) {
    bgColor = isHovered ? 'rgba(255, 215, 0, 0.3)' : 'rgba(255, 215, 0, 0.2)';
    borderColor = 'rgba(255, 215, 0, 0.6)';
  } else if (score.rank === 2) {
    bgColor = isHovered ? 'rgba(192, 192, 192, 0.3)' : 'rgba(192, 192, 192, 0.2)';
    borderColor = 'rgba(192, 192, 192, 0.6)';
  } else if (score.rank === 3) {
    bgColor = isHovered ? 'rgba(205, 127, 50, 0.3)' : 'rgba(205, 127, 50, 0.2)';
    borderColor = 'rgba(205, 127, 50, 0.6)';
  } else if (isCurrentUser) {
    const accent = getThemeColor('--accent-primary');
    bgColor = colorWithAlpha(accent, isHovered ? 0.3 : 0.2);
    borderColor = colorWithAlpha(accent, 0.6);
  } else {
    bgColor = isHovered ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.08)';
    borderColor = 'rgba(255, 255, 255, 0.2)';
  }

  const radius = s(6);

  const useSolidColors = settingsManager.get('ui.solidScoreBarColors');

  if (useSolidColors) {
    let solidBgColor: string;
    if (score.rank === 1) {
      solidBgColor = isHovered ? 'rgba(184, 134, 11, 0.95)' : 'rgba(184, 134, 11, 0.9)';
    } else if (score.rank === 2) {
      solidBgColor = isHovered ? 'rgba(128, 128, 128, 0.95)' : 'rgba(128, 128, 128, 0.9)';
    } else if (score.rank === 3) {
      solidBgColor = isHovered ? 'rgba(139, 90, 43, 0.95)' : 'rgba(139, 90, 43, 0.9)';
    } else if (isCurrentUser) {
      solidBgColor = isHovered ? 'rgba(79, 82, 193, 0.95)' : 'rgba(79, 82, 193, 0.9)';
    } else {
      solidBgColor = isHovered ? 'rgba(50, 50, 50, 0.95)' : 'rgba(40, 40, 40, 0.95)';
    }

    drawRoundedRect(ctx, x, y, width, height, s(6), solidBgColor, 'transparent');
  } else if (isImageReady(backgroundImage) && blurFactor > 0) {
    ctx.save();

    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.clip();

    const canvas = ctx.canvas;
    const canvasWidth = givenWidth ?? canvas.offsetWidth;
    const canvasHeight = givenHeight ?? canvas.offsetHeight;

    const imgAspect = backgroundImage!.width / backgroundImage!.height;
    const canvasAspect = canvasWidth / canvasHeight;

    let drawWidth: number, drawHeight: number, drawX: number, drawY: number;
    if (imgAspect > canvasAspect) {
      drawHeight = canvasHeight;
      drawWidth = canvasHeight * imgAspect;
      drawX = (canvasWidth - drawWidth) / 2;
      drawY = 0;
    } else {
      drawWidth = canvasWidth;
      drawHeight = canvasWidth / imgAspect;
      drawX = 0;
      drawY = (canvasHeight - drawHeight) / 2;
    }

    const sourceX = ((x - drawX) / drawWidth) * backgroundImage!.width;
    const sourceY = ((y - drawY) / drawHeight) * backgroundImage!.height;
    const sourceWidth = (width / drawWidth) * backgroundImage!.width;
    const sourceHeight = (height / drawHeight) * backgroundImage!.height;

    const blurPx = blurFactor * 15;
    ctx.filter = `blur(${blurPx}px) brightness(0.7)`;
    ctx.drawImage(
      backgroundImage!,
      Math.max(0, sourceX),
      Math.max(0, sourceY),
      Math.min(sourceWidth, backgroundImage!.width - sourceX),
      Math.min(sourceHeight, backgroundImage!.height - sourceY),
      x,
      y,
      width,
      height
    );
    ctx.filter = 'none';

    ctx.restore();

    drawRoundedRect(ctx, x, y, width, height, s(6), bgColor, 'transparent');

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
    ctx.restore();
  } else {
    drawRoundedRect(ctx, x, y, width, height, s(6), bgColor, 'transparent');

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.stroke();
  ctx.restore();

  let rankColor = '#ffffff';
  if (score.rank === 1) rankColor = '#FFD700';
  else if (score.rank === 2) rankColor = '#C0C0C0';
  else if (score.rank === 3) rankColor = '#CD7F32';

  drawText(ctx, `#${score.rank}`, x + s(15), y + height / 2, sf(16, UI_FONT, 'bold'), rankColor, 'left', 'middle');

  drawText(ctx, score.player, x + s(55), y + height / 2, sf(14), '#ffffff', 'left', 'middle');

  const timeAgo = formatRelativeTimeShort(score.date);
  ctx.font = sf(14);
  const nameWidth = ctx.measureText(score.player).width;
  drawText(ctx, timeAgo, x + s(60) + nameWidth, y + height / 2, sf(12), '#ffffff', 'left', 'middle');

  const rightStartX = x + width - s(320);
  const centerY = y + height / 2;

  if (score.maxCombo) {
    const comboX = rightStartX + s(30);
    drawText(ctx, 'MAX COMBO', comboX, centerY - s(15), sf(10), '#ffffff', 'center');
    drawText(ctx, `${score.maxCombo}x`, comboX, centerY + s(3), sf(14), '#ffffff', 'center');
  }

  const accuracyX = rightStartX + s(100);
  drawText(ctx, 'ACCURACY', accuracyX, centerY - s(15), sf(10), '#ffffff', 'center');
  const accuracyText = typeof score.accuracy === 'number'
    ? `${score.accuracy.toFixed(2)}%`
    : '0.00%';
  drawText(ctx, accuracyText, accuracyX, centerY + s(3), sf(14), '#ffffff', 'center');

  // A null pp (a play with an unranked mod) shows as a dash instead of 0pp
  if (score.pp !== undefined) {
    const ppX = rightStartX + s(170);
    drawText(ctx, 'PP', ppX, centerY - s(15), sf(10), '#ffffff', 'center');
    const ppText = typeof score.pp === 'number' ? `${Math.round(score.pp)}pp` : '-';
    drawText(ctx, ppText, ppX, centerY + s(3), sf(14), '#ffffff', 'center');
  }

  drawText(ctx, score.score, x + width - s(50), y + s(20), sf(14, UI_FONT, 'bold'), '#ffffff', 'right');

  const gradeColor = getGradeColor(score.grade);
  drawText(ctx, score.grade, x + width - s(20), y + s(20), sf(18, UI_FONT, 'bold'), gradeColor, 'right');

  if (score.mods && score.mods.length > 0) {
    // A stored list is in whatever order the play happened to be saved in
    const mods = sortMods(score.mods as string[]);
    const modsY = y + s(38);
    const modGap = s(2);
    const labels = mods.map(mod => modLabel(mod, score.modSettings));
    ctx.font = sf(9);
    const widths = labels.map(label => Math.max(s(22), ctx.measureText(label).width + s(6)));
    const totalModsWidth = widths.reduce((sum, w) => sum + w, 0) + ((mods.length - 1) * modGap);

    ctx.font = sf(14, UI_FONT, 'bold');
    const scoreWidth = ctx.measureText(score.score).width;
    const scoreCenter = (x + width - s(50)) - (scoreWidth / 2);
    let modX = scoreCenter - (totalModsWidth / 2);

    for (let i = 0; i < mods.length; i++) {
      const mod = mods[i];
      const modWidth = widths[i];

      const { bg: modBgColor, border: modColor } = getModColor(mod);

      ctx.fillStyle = modBgColor;
      ctx.fillRect(modX, modsY, modWidth, s(14));
      ctx.strokeStyle = modColor;
      ctx.lineWidth = s(1);
      ctx.strokeRect(modX, modsY, modWidth, s(14));

      drawText(ctx, labels[i], modX + modWidth/2, modsY + s(7), sf(9), modColor, 'center', 'middle');

      modX += modWidth + modGap;
    }
  }
};
