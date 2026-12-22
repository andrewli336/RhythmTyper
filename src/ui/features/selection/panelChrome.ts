// Shared panel controls: button colours, dropdown options and star pills

import { s, sf } from '../../uiScaling';
import { drawRoundedRect } from '../../../core/rendering/canvasDrawing';
import { getThemeColor } from '../../../core/rendering/themeColors';
import { drawText } from './DrawingUtils';
import { colorWithAlpha } from '../../../core/rendering/colorUtils';
import type { Rect } from '../../../constants/ui/editorElements';
import type { StarRatingPillOptions } from '../../../core/rendering/canvasStars';
import type { HoverTarget } from './hitTest';

// Dropdown and Upload get brighter while hovered
export const controlColors = (hovered: boolean): { bg: string; border: string } => ({
  bg: hovered ? 'rgba(255, 255, 255, 0.2)' : 'rgba(255, 255, 255, 0.1)',
  border: hovered ? 'rgba(255, 255, 255, 0.4)' : 'rgba(255, 255, 255, 0.2)',
});

// The accent colour while it's on, otherwise brighter on hover
const toggleColors = (selected: boolean, hovered: boolean) => ({
  bg: selected ? colorWithAlpha(getThemeColor('--accent-primary'), 0.8) : (hovered ? 'rgba(255, 255, 255, 0.2)' : 'rgba(255, 255, 255, 0.1)'),
  border: selected ? getThemeColor('--accent-primary') : 'rgba(255, 255, 255, 0.2)',
});

export const drawToggle = (ctx: CanvasRenderingContext2D, rect: Rect, label: string, selected: boolean, hovered: boolean): void => {
  const { bg, border } = toggleColors(selected, hovered);
  drawRoundedRect(ctx, rect.x, rect.y, rect.width, rect.height, s(6), bg, border);
  drawText(ctx, label, rect.x + rect.width / 2, rect.y + rect.height / 2, sf(12), '#ffffff', 'center', 'middle');
};

// Drawn over everything, using the box's x and width
// Option i is hovered when hoveredElement is `${hoverPrefix}${i}`
interface DropdownOptionsArgs {
  box: Rect;
  optionsY: number;
  optionHeight: number;
  options: readonly { label: string; selected: boolean }[];
  hoverPrefix: string;
  hoveredElement: HoverTarget | null;
  font: string;
}

export const drawDropdownOptions = (
  ctx: CanvasRenderingContext2D, { box, optionsY, optionHeight, options, hoverPrefix, hoveredElement, font }: DropdownOptionsArgs
): void => {
  drawRoundedRect(ctx, box.x, optionsY, box.width, options.length * optionHeight, s(6),
    getThemeColor('--bg-secondary'), getThemeColor('--border-subtle'));

  options.forEach((option, index) => {
    const optionY = optionsY + index * optionHeight;
    if (hoveredElement === `${hoverPrefix}${index}`) {
      drawRoundedRect(ctx, box.x + s(2), optionY + s(2), box.width - s(4), optionHeight - s(4), s(4), 'rgba(255, 255, 255, 0.1)', 'transparent');
    }
    const textColor = option.selected ? getThemeColor('--accent-primary') : '#ffffff';
    drawText(ctx, option.label, box.x + s(10), optionY + optionHeight / 2, font, textColor, 'left', 'middle');
  });
};

export const starPillOptions = (isModified: boolean): StarRatingPillOptions & { isModified: boolean } => ({
  fontSize: 11,
  padding: { x: 7, y: 3 },
  isModified,
});

