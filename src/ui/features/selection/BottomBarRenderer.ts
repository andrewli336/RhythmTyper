// Song select's bottom-left buttons (Home, Mods, Random) and the active mods label

import { bottomBarButtons } from './layout';
import { drawText } from './DrawingUtils';
import { s, sf } from '../../uiScaling';
import { drawRoundedRect } from '../../../core/rendering/canvasDrawing';
import { getThemeColor } from '../../../core/rendering/themeColors';
import type { ModDefinition } from '../../../core/systems/mods/modsSystem';
import type { HoverTarget } from './hitTest';

interface BottomBarDeps {
  ctx: CanvasRenderingContext2D | null;
  canvas: HTMLCanvasElement | null;
  activeMods: readonly (ModDefinition | undefined)[];
  hoveredElement: HoverTarget | null;
}

export const createDrawBottomBar = (deps: BottomBarDeps): (() => void) => {
  const {
    ctx, canvas, activeMods, hoveredElement
  } = deps;

  return () => {
    if (!ctx || !canvas) return;

    // The same rects the hit-tester uses (layout.bottomBarButtons)
    const barButtons = bottomBarButtons({ canvasHeight: canvas.offsetHeight, s });
    // The active mods label sits above the Mods button, so it uses that rect
    const modsButton = barButtons[1];

    if (activeMods.length > 0) {
      const modsText = activeMods.map(mod => mod!.shortName).join(', ');
      drawText(ctx, `Active: ${modsText}`, modsButton.x, modsButton.y - s(20), sf(12), '#4ecdc4', 'left', 'middle');
    }

    barButtons.forEach(btn => {
      const isHovered = hoveredElement === btn.id;
      const bg = isHovered ? 'rgba(255, 255, 255, 0.15)' : getThemeColor('--bg-secondary');
      const border = isHovered ? 'rgba(255, 255, 255, 0.4)' : getThemeColor('--border-subtle');
      drawRoundedRect(ctx, btn.x, btn.y, btn.width, btn.height, s(10), bg, border);
      drawText(ctx, btn.label, btn.x + btn.width / 2, btn.y + btn.height / 2, sf(16), '#ffffff', 'center', 'middle');
    });
  };
};
