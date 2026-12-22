// Burst notes: highlighted keys under the approaches, and a counter on top whose rim fills
// as time runs out
// Gameplay uses it to count down, and the compose tab shows the full count

import { getFont } from '../../../constants/fonts';
import { COLORS } from '../../../constants/uiConstants';
import { burstTimeProgress } from '../../../core/systems/notes/burstTiming';
import { visibleBursts, type BurstView } from '../../../core/systems/notes/burstLayout';
import type { ComputedKeyboard } from '../../../core/systems/keyboard/customKeyboardLayout';
import type { Point } from '../../../core/systems/notes/burstTiming';
import { addShapePath } from '../../../core/rendering/skinShapes';
import { hexToRgba } from '../../../core/rendering/colorUtils';
import { SELECTION_DASH } from '../../../core/rendering/skinApproach';

const HIGHLIGHT_ALPHA = 0.7;
// Selected in the editor, it gets a dashed outline like a selected note
const SELECTED = '#ff4444';
const SELECTED_WIDTH = 4;

// remaining is how many presses gameplay still needs
interface BurstDrawView extends BurstView {
  selected?: boolean;
  remaining?: number;
}

interface BurstDrawOptions {
  views: readonly BurstDrawView[];
  kb: ComputedKeyboard;
  layoutId: string;
  currentTime: number;
  fade: number;
}

// Without `remaining` it shows the full count
// fade is how long the fade-in takes, in seconds
export function drawBurstHighlights(ctx: CanvasRenderingContext2D, { views, kb, layoutId, currentTime, fade }: BurstDrawOptions) {
  const radius = kb.keySize / 2;
  ctx.save();
  for (const view of visibleBursts(views, kb, layoutId, currentTime, fade)) {
    ctx.fillStyle = hexToRgba(COLORS.primary, HIGHLIGHT_ALPHA * view.opacity) ?? COLORS.primary;
    ctx.strokeStyle = SELECTED;
    ctx.lineWidth = SELECTED_WIDTH;
    ctx.setLineDash(SELECTION_DASH);
    // The key's shape, pushed `grow` px out from it
    const keyPath = (key: string, { x, y }: Point, grow: number) => {
      ctx.beginPath();
      if (key === ' ') ctx.roundRect(x - kb.spaceWidth / 2 - grow, y - kb.spaceHeight / 2 - grow, kb.spaceWidth + grow * 2, kb.spaceHeight + grow * 2, kb.spaceHeight * 0.4 + grow);
      else addShapePath(ctx, x, y, radius + grow);
    };
    view.keys.forEach((key, i) => {
      keyPath(key, view.centers[i]!, 0);
      ctx.fill();
      if (view.selected) {
        keyPath(key, view.centers[i]!, SELECTED_WIDTH / 2 + 2);
        ctx.globalAlpha = view.opacity;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    });
  }
  ctx.restore();
}

export function drawBurstCounters(ctx: CanvasRenderingContext2D, { views, kb, layoutId, currentTime, fade }: BurstDrawOptions) {
  const rim = Math.max(3, kb.keySize * 0.07);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const view of visibleBursts(views, kb, layoutId, currentTime, fade)) {
    const { radius, ...center } = view.counter;
    const accent = COLORS.primary;
    ctx.globalAlpha = view.opacity;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.fill();

    // The rim: a faint track, filled clockwise from the top as the time goes by
    ctx.lineWidth = rim;
    ctx.strokeStyle = hexToRgba(accent, 0.3) ?? accent;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius - rim / 2, 0, Math.PI * 2);
    ctx.stroke();
    const progress = burstTimeProgress(view.burst, currentTime);
    if (progress > 0) {
      ctx.strokeStyle = accent;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius - rim / 2, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }

    if (view.selected) {
      ctx.strokeStyle = SELECTED;
      ctx.lineWidth = SELECTED_WIDTH;
      ctx.setLineDash(SELECTION_DASH);
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius + SELECTED_WIDTH / 2 + 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const text = String(view.remaining ?? view.burst.count);
    ctx.font = getFont(Math.round(radius * (text.length > 2 ? 0.75 : 0.95)), 'bold');
    ctx.fillStyle = COLORS.text;
    ctx.fillText(text, center.x, center.y + 1);
  }
  ctx.restore();
}
