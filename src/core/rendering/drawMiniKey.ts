// The keyboard as the settings preview and results heatmap draw it, in the player's shape and skin

import { getKeyStyle } from './colorSkinManager';
import { UI_FONT } from '../../constants/fonts';
import { drawShapeWithType } from './skinShapes';
import type { KeyStyle } from './colorSkinManager';
import type { ActiveSkin } from './skinParser';
import type { ComputedKeyboard } from '../systems/keyboard/customKeyboardLayout';

// A null borderWidth means a hairline scaled to the key
export type MiniKeyStyle = Omit<KeyStyle, 'borderWidth'> & { borderWidth: number | null };

interface MiniKeyOptions {
  style: MiniKeyStyle;
  shapeType: string;
  cornerRadius: number | null;
}

interface MiniKeyboardOptions extends MiniKeyOptions {
  styleFor?: (row: number, index: number) => Partial<MiniKeyStyle> | null;
}

// An .rts skin's own colours, otherwise the colour skin's
export function miniKeyStyle(activeSkin: ActiveSkin | null | undefined): MiniKeyStyle {
  return (activeSkin?.type === 'rts' && (activeSkin.colors.border || activeSkin.colors.label)) ? {
    fillColor: '#2a2a3e',
    borderColor: activeSkin.colors.border || '#444444',
    borderWidth: null,
    textColor: activeSkin.colors.label || '#FFFFFF',
    fontSize: (activeSkin.colors.labelSize && activeSkin.colors.labelSize > 0) ? activeSkin.colors.labelSize : 18
  } : getKeyStyle('normal');
}

// x/y are the key's top-left corner, and shapeType and cornerRadius come from settings.visual
function drawMiniKey(ctx: CanvasRenderingContext2D, keyLabel: string, x: number, y: number, size: number, { style, shapeType, cornerRadius }: MiniKeyOptions) {
  const radius = size / 2;
  const centerX = x + radius;
  const centerY = y + radius;

  ctx.save();

  ctx.fillStyle = style.fillColor;
  ctx.strokeStyle = style.borderColor;
  ctx.lineWidth = style.borderWidth || Math.max(0.5, size * 0.01);
  drawShapeWithType(ctx, centerX, centerY, radius - ctx.lineWidth / 2, shapeType, true, true, cornerRadius);

  if (size > 8 && style.fontSize > 0) {
    ctx.fillStyle = style.textColor;
    ctx.font = `${style.fontSize}px ${UI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(keyLabel, centerX, centerY);
  }

  ctx.restore();
}

function drawMiniSpacebar(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, style: MiniKeyStyle) {
  ctx.save();
  ctx.fillStyle = style.fillColor;
  ctx.strokeStyle = style.borderColor;
  ctx.lineWidth = style.borderWidth || Math.max(0.5, height * 0.01);
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, height / 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// Draws every key of a keyboard from computeKeyboardLayout, in that keyboard's own coordinates
// styleFor can change the look of any single key
export function drawMiniKeyboard(
  ctx: CanvasRenderingContext2D, kb: Pick<ComputedKeyboard, 'displayKeys' | 'getKeyPosition' | 'spaceWidth' | 'spaceHeight' | 'keySize'>,
  { style, shapeType, cornerRadius, styleFor = () => null }: MiniKeyboardOptions
) {
  kb.displayKeys.forEach((rowKeys, rowIndex) => {
    rowKeys.forEach((label, keyIndex) => {
      const pos = kb.getKeyPosition(keyIndex, rowIndex);
      const keyStyle = { ...style, ...styleFor(rowIndex, keyIndex) };
      if (pos.isSpacebar) {
        drawMiniSpacebar(ctx, pos.x, pos.y, kb.spaceWidth, kb.spaceHeight, keyStyle);
      } else {
        drawMiniKey(ctx, label, pos.x, pos.y, kb.keySize, { style: keyStyle, shapeType, cornerRadius });
      }
    });
  });
}
