import { useRef, useEffect, useCallback } from 'react';
import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../../constants/uiConstants';
import { drawMiniKeyboard, miniKeyStyle } from '../../core/rendering/drawMiniKey';
import { computeKeyboardLayout } from '../../core/systems/keyboard/customKeyboardLayout';
import type { RefObject } from 'react';
import type { Settings } from '../../core/managers/settingsSchema';
import type { ActiveSkin } from '../../core/rendering/skinParser';

interface UseKeyboardPreviewResult {
  previewCanvasRef: RefObject<HTMLCanvasElement | null>;
}

const drawURBarPreview = (ctx: CanvasRenderingContext2D, scale: number) => {
  // URBar.tsx uses fixed CSS pixels, 360x10 and 50px from the bottom, so scale by the
  // fraction of the window it covers
  const windowWidth = window.innerWidth;
  const windowHeight = window.innerHeight;

  const cssWidth = 360 * scale;
  const cssHeight = 10 * scale;
  const cssBorderWidth = 2 * scale;
  const cssBorderRadius = 3 * scale;
  const cssBottom = 50;  // not scaled

  const barWidth = (cssWidth / windowWidth) * CANVAS_WIDTH;
  const barHeight = (cssHeight / windowHeight) * CANVAS_HEIGHT;
  const borderWidth = (cssBorderWidth / windowHeight) * CANVAS_HEIGHT;
  const borderRadius = (cssBorderRadius / windowHeight) * CANVAS_HEIGHT;
  const bottomOffset = (cssBottom / windowHeight) * CANVAS_HEIGHT;

  const barX = CANVAS_WIDTH / 2 - barWidth / 2;
  const barY = CANVAS_HEIGHT - bottomOffset - barHeight;

  ctx.fillStyle = '#333333';
  ctx.strokeStyle = '#666666';
  ctx.lineWidth = borderWidth;

  ctx.beginPath();
  ctx.roundRect(barX, barY, barWidth, barHeight, borderRadius);
  ctx.fill();
  ctx.stroke();

  // The default windows (perfect 60, good 120, ok 180 ms), with OK the full width of the bar
  const perfectPercent = 60 / 180;
  const goodPercent = 120 / 180;

  ctx.fillStyle = 'rgba(255, 136, 0, 0.7)';
  ctx.fillRect(barX, barY, barWidth * (1 - goodPercent) / 2, barHeight);
  ctx.fillRect(barX + barWidth * (1 + goodPercent) / 2, barY, barWidth * (1 - goodPercent) / 2, barHeight);

  ctx.fillStyle = 'rgba(255, 255, 0, 0.7)';
  ctx.fillRect(barX + barWidth * (1 - goodPercent) / 2, barY, barWidth * (goodPercent - perfectPercent) / 2, barHeight);
  ctx.fillRect(barX + barWidth * (1 + perfectPercent) / 2, barY, barWidth * (goodPercent - perfectPercent) / 2, barHeight);

  ctx.fillStyle = 'rgba(0, 255, 0, 0.7)';
  ctx.fillRect(barX + barWidth * (1 - perfectPercent) / 2, barY, barWidth * perfectPercent, barHeight);

  const cssTickWidth = 2 * scale;
  const cssTickExtension = 6 * scale; // 6px above and below the bar
  const tickWidth = (cssTickWidth / windowWidth) * CANVAS_WIDTH;
  const tickExtension = (cssTickExtension / windowHeight) * CANVAS_HEIGHT;
  const tickHeight = barHeight + tickExtension * 2;
  const tickX = CANVAS_WIDTH / 2 - tickWidth / 2;
  const tickY = barY - tickExtension;

  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
  ctx.shadowBlur = 4;
  ctx.fillRect(tickX, tickY, tickWidth, tickHeight);
  ctx.shadowBlur = 0;
};

// Draws the settings panel's keyboard + UR bar preview in game coordinates
export const useKeyboardPreview = (
  isOpen: boolean,
  settings: Pick<Settings, 'keyboard' | 'ui' | 'layouts' | 'visual'>,
  activeSkin: ActiveSkin,
): UseKeyboardPreviewResult => {
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const {
    size: keyboardSize, spacing: keyboardSpacing, rowSpacing: keyboardRowSpacing,
    offsetX: keyboardOffsetX, offsetY: keyboardOffsetY, rowOffsets: keyboardRowOffsets,
    split: keyboardSplit, layout: keyboardLayout
  } = settings.keyboard;
  const { urBarScale } = settings.ui;
  // An edited custom layout keeps its id, so the layouts themselves need to be a dependency too
  const { customLayouts } = settings.layouts;

  const drawKeyboardPreview = useCallback(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d')!;

    // Makes sure the lettering isn't blurry/pixelated
    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.offsetWidth * pixelRatio);
    canvas.height = Math.round(canvas.offsetHeight * pixelRatio);

    ctx.save();
    ctx.scale(canvas.width / CANVAS_WIDTH, canvas.height / CANVAS_HEIGHT);

    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    ctx.strokeStyle = '#444';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, CANVAS_WIDTH - 4, CANVAS_HEIGHT - 4);

    // The same code gameplay uses, so it matches exactly
    const kb = computeKeyboardLayout({
      settings: {
        size: keyboardSize, spacing: keyboardSpacing, rowSpacing: keyboardRowSpacing,
        offsetX: keyboardOffsetX, offsetY: keyboardOffsetY,
        rowOffsets: keyboardRowOffsets, split: keyboardSplit, layout: keyboardLayout
      },
      customKeysConfig: null,  // the settings preview only shows the standard layout
      context: 'gameplay'
    });

    drawMiniKeyboard(ctx, kb, {
      style: miniKeyStyle(activeSkin),
      shapeType: settings.visual.shapeType,
      cornerRadius: settings.visual.cornerRadius
    });

    drawURBarPreview(ctx, urBarScale);

    ctx.restore();
  }, [keyboardSize, keyboardSpacing, keyboardRowSpacing, keyboardOffsetX, keyboardOffsetY, keyboardRowOffsets, keyboardSplit, keyboardLayout, urBarScale, activeSkin, settings.visual.shapeType, settings.visual.cornerRadius]);

  useEffect(() => {
    if (!isOpen) return;
    // A short delay so the canvas is ready
    const timer = setTimeout(drawKeyboardPreview, 10);
    // The UR bar's size depends on the window size
    window.addEventListener('resize', drawKeyboardPreview);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', drawKeyboardPreview);
    };
  }, [isOpen, drawKeyboardPreview, customLayouts]);

  return { previewCanvasRef };
};
