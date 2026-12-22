import { drawRoundedRect, drawText, drawButton } from "../../../core/rendering/canvasDrawing";
import { truncateText } from "../../../core/rendering/textFit";
import { COLORS, UI_ELEMENTS, MANUAL_SETUP_LAYOUT } from '../../../constants/uiConstants';
import { getFont } from '../../../constants/fonts';
import { getCanvasColors } from "../../../core/rendering/themeColors";
import { canToggleOwnFiles, hasOwnFiles } from "../../../core/systems/editor/editorFiles";
import type { EditorMapData } from "../../../core/systems/editor/editorDocument";
import type { Rect } from "../../../constants/ui/editorElements";

// A button drawn on the canvas over a layout rect
export const drawRectButton = (ctx: CanvasRenderingContext2D, label: string, rect: Rect, isActive = false, isHovered = false) =>
  drawButton(ctx, label, rect.x, rect.y, rect.width, rect.height, isActive, isHovered);

interface EditorCheckbox {
  x: number;
  y: number;
  size: number;
  label: string;
  labelX: number;
  labelFont: string;
  checked: boolean | undefined;
  hovered: boolean;
}

// The OD slider uses this too, with showTicks drawing its 0-9 scale
export const drawVolumeSlider = (
  ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, value: number, isHovered = false, showTicks = false
) => {
  const colors = getCanvasColors();
  const trackColor = isHovered ? colors.hover : colors.secondary;
  drawRoundedRect(ctx, x, y, width, height, height/2, trackColor, colors.border);

  if (value > 0) {
    const fillWidth = width * value;
    const fillColor = colors.metronomeActive;
    drawRoundedRect(ctx, x, y, fillWidth, height, height/2, fillColor);
  }

  if (showTicks) {
    ctx.save();
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const tickX = x + (i * width / 4);
      ctx.beginPath();
      ctx.moveTo(tickX, y + height - 2);
      ctx.lineTo(tickX, y + height + 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  const handleX = x + (width * value);
  const handleSize = height + 4;

  ctx.save();
  ctx.fillStyle = isHovered ? colors.text : colors.textSecondary;
  ctx.beginPath();
  ctx.arc(handleX, y + height/2, handleSize/2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = colors.metronomeActive;
  ctx.beginPath();
  ctx.arc(handleX, y + height/2, (handleSize/2) - 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

export const drawDifficultyManagement = (ctx: CanvasRenderingContext2D, mapData: EditorMapData | null | undefined, hoveredElement: string | null | undefined) => {
  const { difficultySelector, difficultyCreateButton, difficultyRenameButton, difficultyDeleteButton, difficultyImportButton, difficultyInfo, difficultyOwnFilesToggle } = UI_ELEMENTS;

  if (!mapData || !mapData.difficulties) {
    drawText(ctx, 'Error: Invalid map data', difficultyInfo.x, difficultyInfo.y, getFont(14), COLORS.error);
    return;
  }

  const padding = 20;
  const topY = difficultySelector.y;
  const bottomY = UI_ELEMENTS.difficultySectionBottom;
  const leftX = difficultySelector.x;
  const rightX = difficultyImportButton.x + difficultyImportButton.width;

  const bgX = leftX - padding;
  const bgY = topY - padding;
  const bgWidth = (rightX - leftX) + (padding * 2);
  const bgHeight = (bottomY - topY) + padding;

  drawRoundedRect(ctx, bgX, bgY, bgWidth, bgHeight, 8, 'rgba(42, 42, 62, 0.5)', COLORS.border);

  const currentDifficulty = mapData.difficulties[mapData.currentDifficulty];
  const difficultyCount = Object.keys(mapData.difficulties).length;

  const dropdownArrow = ' ▼';
  const selectorBaseName = currentDifficulty ? currentDifficulty.name : 'Select difficulty';

  const buttonPadding = 30;
  const font = getFont(16);
  ctx.save();
  ctx.font = font;
  const arrowWidth = ctx.measureText(dropdownArrow).width;
  ctx.restore();
  const availableNameWidth = difficultySelector.width - buttonPadding - arrowWidth;

  const truncatedName = truncateText(ctx, selectorBaseName, availableNameWidth, font);
  const selectorText = truncatedName + dropdownArrow;

  drawRectButton(ctx, selectorText, difficultySelector, false, hoveredElement === 'difficulty-selector');

  drawRectButton(ctx, 'Add new', difficultyCreateButton, false, hoveredElement === 'difficulty-create');

  drawRectButton(ctx, 'Rename', difficultyRenameButton, false, hoveredElement === 'difficulty-rename');

  const canDelete = difficultyCount > 1;
  drawRectButton(ctx, 'Delete', difficultyDeleteButton, !canDelete, hoveredElement === 'difficulty-delete' && canDelete);

  if (!canDelete) {
    ctx.save();
    ctx.fillStyle = 'rgba(26, 26, 46, 0.7)';
    ctx.fillRect(difficultyDeleteButton.x, difficultyDeleteButton.y, difficultyDeleteButton.width, difficultyDeleteButton.height);
    ctx.restore();
  }

  drawRectButton(ctx, 'Import JSON', difficultyImportButton, false, hoveredElement === 'difficulty-import');

  const infoText = `Difficulties: ${difficultyCount}`;
  drawText(ctx, infoText, difficultyInfo.x, difficultyInfo.y, getFont(14), COLORS.textMuted);

  // Its own files: a difficulty can replace the mapset's song, background or video
  if (canToggleOwnFiles(mapData)) {
    const size = difficultyOwnFilesToggle.height;
    drawEditorCheckbox(ctx, {
      x: difficultyOwnFilesToggle.x, y: difficultyOwnFilesToggle.y, size,
      label: 'Own files', labelX: difficultyOwnFilesToggle.x + size + 10, labelFont: getFont(14),
      checked: hasOwnFiles(currentDifficulty), hovered: hoveredElement === 'difficulty-own-files',
    });
  }
};

export const drawChoiceCard = (
  ctx: CanvasRenderingContext2D, title: string, subtitle: string, icon: string | null | undefined,
  x: number, y: number, width: number, height: number, isHovered = false
) => {
  const bgColor = isHovered ? COLORS.choiceCardHover : COLORS.choiceCardBg;
  const borderColor = isHovered ? COLORS.primary : COLORS.choiceCardBorder;

  drawRoundedRect(ctx, x, y, width, height, 12, bgColor, borderColor);

  if (icon) {
    drawText(ctx, icon, x + width/2, y + 25, getFont(32), COLORS.primary, 'center');
  }

  const titleY = icon ? y + 50 : y + 40;
  drawText(ctx, title, x + width/2, titleY, getFont(20), COLORS.text, 'center');

  const subtitleY = icon ? y + 70 : y + 65;
  drawText(ctx, subtitle, x + width/2, subtitleY, getFont(14), COLORS.textMuted, 'center');
};

// labelX is passed in because the Explicit checkbox has its label on the LEFT
export const drawEditorCheckbox = (ctx: CanvasRenderingContext2D, { x, y, size, label, labelX, labelFont, checked, hovered }: EditorCheckbox) => {
  drawText(ctx, label, labelX, y + MANUAL_SETUP_LAYOUT.checkboxLabelYOffset,
           labelFont, COLORS.textSecondary);

  drawRoundedRect(ctx, x, y, size, size, 4,
                  hovered ? COLORS.hover : COLORS.secondary,
                  COLORS.border);

  if (!checked) return;

  ctx.save();
  ctx.strokeStyle = COLORS.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 5, y + 10);
  ctx.lineTo(x + 9, y + 14);
  ctx.lineTo(x + 15, y + 6);
  ctx.stroke();
  ctx.restore();
};
