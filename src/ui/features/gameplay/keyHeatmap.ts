// Key heatmap layout and colours
// Drawing and hover both use keyHeatmapLayout, so the key under the cursor is the one drawn

import { hexToRgb } from '../../../core/rendering/colorUtils';
import { isInsideElement } from '../../../core/rendering/canvasUtility';
import type { Rect } from '../../../constants/ui/editorElements';
import type { ComputedKeyboard } from '../../../core/systems/keyboard/customKeyboardLayout';
import type { KeyAccuracy } from '../../../core/systems/gameplay/keyAccuracy';

type HeatmapKeyboard = Pick<ComputedKeyboard,
  'allKeys' | 'displayKeys' | 'getKeyPosition' | 'getPhysicalKey' | 'spaceWidth' | 'spaceHeight' | 'keySize'>;

interface HeatmapKey {
  row: number;
  index: number;
  key: string;
  label: string;
  isSpacebar: boolean;
  kbRect: Rect;
  rect: Rect;
}

export interface KeyHeatmapLayout {
  kb: HeatmapKeyboard;
  keys: HeatmapKey[];
  transform: { scale: number; dx: number; dy: number };
}

// `key` is the physical key, named the way notes name it
// `kbRect` is in keyboard coordinates, and `rect` is on screen
export function keyHeatmapLayout({ kb, x, y, width, height }: { kb: HeatmapKeyboard } & Rect): KeyHeatmapLayout {
  const keys: (Omit<HeatmapKey, 'rect'> & { rect?: Rect })[] = [];
  kb.allKeys.forEach((row, r) => {
    row.forEach((_, i) => {
      const pos = kb.getKeyPosition(i, r);
      keys.push({
        row: r,
        index: i,
        key: kb.getPhysicalKey(i, r),
        label: kb.displayKeys[r][i],
        isSpacebar: pos.isSpacebar,
        kbRect: pos.isSpacebar
          ? { x: pos.x, y: pos.y, width: kb.spaceWidth, height: kb.spaceHeight }
          : { x: pos.x, y: pos.y, width: kb.keySize, height: kb.keySize }
      });
    });
  });

  const left = Math.min(...keys.map(k => k.kbRect.x));
  const top = Math.min(...keys.map(k => k.kbRect.y));
  const right = Math.max(...keys.map(k => k.kbRect.x + k.kbRect.width));
  const bottom = Math.max(...keys.map(k => k.kbRect.y + k.kbRect.height));
  const scale = Math.min(width / (right - left), height / (bottom - top));
  const transform = {
    scale,
    dx: x + (width - (right - left) * scale) / 2 - left * scale,
    dy: y + (height - (bottom - top) * scale) / 2 - top * scale
  };

  for (const k of keys) {
    k.rect = {
      x: k.kbRect.x * scale + transform.dx,
      y: k.kbRect.y * scale + transform.dy,
      width: k.kbRect.width * scale,
      height: k.kbRect.height * scale
    };
  }

  return { kb, keys: keys as HeatmapKey[], transform };
}

export function keyHeatmapKeyAt(layout: KeyHeatmapLayout, px: number, py: number): string | null {
  const hit = layout.keys.find(({ rect }) => isInsideElement({ x: px, y: py }, rect));
  return hit ? hit.key : null;
}

// Overall accuracy places the board on the judgment colours, then each key shifts
// by how it did against the rest, so a 99% play still shows its weakest keys
const RELATIVE_SPAN = 3;

// Most plays are in the high 90s, so most of the ramp's range goes there
const RAMP = [
  { accuracy: 80, color: '#ef4444' },  // Miss red
  { accuracy: 90, color: '#fb923c' },  // Ok orange
  { accuracy: 95, color: '#facc15' },  // Good yellow
  { accuracy: 100, color: '#4ade80' }  // Perfect green
];

// How many RAMP steps a key moves at its full relative swing
const RELATIVE_REACH = 1.5;

// From -1 (worst) to +1 (best), compared to the whole play
export function keyRelativeScore(stat: Pick<KeyAccuracy, 'accuracy'>, overallAccuracy: number): number {
  if (overallAccuracy === 100) return 1;
  return Math.min(Math.max((stat.accuracy - overallAccuracy) / RELATIVE_SPAN, -1), 1);
}

function rampPosition(accuracy: number): number {
  if (accuracy <= RAMP[0].accuracy) return 0;
  const i = RAMP.findIndex(stop => accuracy <= stop.accuracy);
  if (i === -1) return RAMP.length - 1;
  return i - 1 + (accuracy - RAMP[i - 1].accuracy) / (RAMP[i].accuracy - RAMP[i - 1].accuracy);
}

export function keyHeatmapColor(score: number, overallAccuracy: number): string {
  const last = RAMP.length - 1;
  const position = Math.min(Math.max(rampPosition(overallAccuracy) + score * RELATIVE_REACH, 0), last);
  const i = Math.min(Math.floor(position), last - 1);
  const lo = hexToRgb(RAMP[i].color)!;
  const hi = hexToRgb(RAMP[i + 1].color)!;
  const t = position - i;
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `rgb(${mix(lo.r, hi.r)}, ${mix(lo.g, hi.g)}, ${mix(lo.b, hi.b)})`;
}

