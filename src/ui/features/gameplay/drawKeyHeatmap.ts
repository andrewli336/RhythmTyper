// Draws the results screen's key heatmap
// The layout and colours are in keyHeatmap.ts, and the stats are in keyAccuracy.ts

import { getFont } from '../../../constants/fonts';
import { COLORS } from '../../../constants/uiConstants';
import { drawMiniKeyboard } from '../../../core/rendering/drawMiniKey';
import { drawShapeWithType } from '../../../core/rendering/skinShapes';
import { keyRelativeScore, keyHeatmapColor, type KeyHeatmapLayout } from './keyHeatmap';
import type { MiniKeyStyle } from '../../../core/rendering/drawMiniKey';
import type { KeyAccuracy } from '../../../core/systems/gameplay/keyAccuracy';
import type { Rect } from '../../../constants/ui/editorElements';

interface KeyHeatmapDraw {
  layout: KeyHeatmapLayout;
  stats: Map<string, KeyAccuracy>;
  overallAccuracy: number;
  keyStyle: MiniKeyStyle;
  shapeType: string;
  cornerRadius: number | null;
  hoveredKey: string | null;
}

// A played key's label sits on a bright fill, where the skin's light label would get lost
const PLAYED_TEXT = '#111111';

// overallAccuracy is keyedAccuracy(stats), which each key's colour is compared against
export function drawKeyHeatmap(ctx: CanvasRenderingContext2D, { layout, stats, overallAccuracy, keyStyle, shapeType, cornerRadius, hoveredKey }: KeyHeatmapDraw): void {
  const { scale, dx, dy } = layout.transform;
  const fills = new Map<string, Partial<MiniKeyStyle>>();
  for (const { row, index, key } of layout.keys) {
    const stat = stats.get(key);
    if (stat) {
      fills.set(`${row}:${index}`, {
        fillColor: keyHeatmapColor(keyRelativeScore(stat, overallAccuracy), overallAccuracy),
        textColor: PLAYED_TEXT
      });
    }
  }

  // Keys are drawn in the keyboard's own coordinates, like gameplay and the preview
  ctx.save();
  ctx.translate(dx, dy);
  ctx.scale(scale, scale);

  drawMiniKeyboard(ctx, layout.kb, {
    style: keyStyle,
    shapeType,
    cornerRadius,
    styleFor: (row, index) => fills.get(`${row}:${index}`) || null
  });

  const hovered = hoveredKey !== null && layout.keys.find(k => k.key === hoveredKey);
  if (hovered) {
    // A ring a few pixels out, in the same shape as the key
    const { kbRect } = hovered;
    const gap = 4 / scale;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5 / scale;
    if (hovered.isSpacebar) {
      ctx.beginPath();
      ctx.roundRect(kbRect.x - gap, kbRect.y - gap, kbRect.width + gap * 2, kbRect.height + gap * 2, kbRect.height / 2 + gap);
      ctx.stroke();
    } else {
      drawShapeWithType(ctx, kbRect.x + kbRect.width / 2, kbRect.y + kbRect.height / 2, kbRect.width / 2 + gap, shapeType, true, false, cornerRadius);
    }
  }

  ctx.restore();

  const hoveredStat = hovered && stats.get(hoveredKey!);
  if (hovered && hoveredStat) {
    drawTooltip(ctx, hovered.rect, hovered.isSpacebar ? 'Space' : hovered.label, hoveredStat);
  }
}

function drawTooltip(ctx: CanvasRenderingContext2D, rect: Rect, label: string, stat: KeyAccuracy): void {
  const lines = [
    `${label}: ${stat.accuracy.toFixed(2)}%`,
    `${stat.judgments} judgment${stat.judgments === 1 ? '' : 's'}, ${stat.misses} miss${stat.misses === 1 ? '' : 'es'}`
  ];

  ctx.save();
  ctx.font = getFont(14);
  const padding = 8;
  const lineHeight = 18;
  const width = Math.max(...lines.map(l => ctx.measureText(l).width)) + padding * 2;
  const height = lines.length * lineHeight + padding * 2 - 4;
  // Centred over the key, but kept on screen for keys at the left edge
  const x = Math.max(10, rect.x + rect.width / 2 - width / 2);
  const y = rect.y - height - 8;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 6);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => {
    ctx.fillStyle = i === 0 ? COLORS.text : COLORS.textSecondary;
    ctx.fillText(line, x + padding, y + padding + lineHeight * i + lineHeight / 2 - 2);
  });
  ctx.restore();
}
