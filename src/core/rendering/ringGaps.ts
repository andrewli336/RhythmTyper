// Cuts a catch note's gaps out of a block's ring, leaving lines to stroke

import type { FlatRing } from './joinRuns';
import type { Point } from '../../constants/ui/editorElements';

// Wedges from a key's centre
export interface CatchGap {
  center: Point;
  reach: number;
}

const GAPS = 8;
const GAP_HALF = Math.PI / GAPS / 4;

// Opposite wedges share their sides' lines
const SIDES = Array.from({ length: GAPS }, (_, i) => {
  const a = (Math.floor(i / 2) * 2 * Math.PI) / GAPS + (i % 2 ? GAP_HALF : -GAP_HALF);
  return { x: Math.cos(a), y: Math.sin(a) };
});
const TAN = Math.tan(GAP_HALF);

function inGap(x: number, y: number, gaps: readonly CatchGap[]): boolean {
  for (const { center, reach } of gaps) {
    let dx = Math.abs(x - center.x), dy = Math.abs(y - center.y);
    if (dx * dx + dy * dy > reach * reach) continue;
    // The wedges repeat every 45 degrees and mirror, so one eighth covers them all
    if (dy > dx) [dx, dy] = [dy, dx];
    if (dy < dx * TAN || dx - dy < (dx + dy) * TAN) return true;
  }
  return false;
}

function addCuts(cuts: number[], ax: number, ay: number, dx: number, dy: number, { center, reach }: CatchGap) {
  const wx = ax - center.x, wy = ay - center.y;
  const len2 = dx * dx + dy * dy;
  const nearest = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(wx * dx + wy * dy) / len2));
  const nx = wx + dx * nearest, ny = wy + dy * nearest;
  if (nx * nx + ny * ny > reach * reach) return;
  for (const side of SIDES) {
    const from = side.x * wy - side.y * wx, by = side.x * dy - side.y * dx;
    const t = -from / by;
    if (t > 0 && t < 1) cuts.push(t);
  }
  const b = wx * dx + wy * dy, root = Math.sqrt(b * b - len2 * (wx * wx + wy * wy - reach * reach));
  for (const t of [(-b - root) / len2, (-b + root) / len2]) if (t > 0 && t < 1) cuts.push(t);
}

export function cutRings(rings: readonly FlatRing[], gaps: readonly CatchGap[]): FlatRing[] {
  const lines: FlatRing[] = [];
  const cuts: number[] = [];
  for (const ring of rings) {
    const firstLine = lines.length;
    const n = ring.length;
    let line: FlatRing | null = null;
    let whole = true;
    for (let i = 0; i < n; i += 2) {
      const ax = ring[i], ay = ring[i + 1];
      const dx = ring[(i + 2) % n] - ax, dy = ring[(i + 3) % n] - ay;
      cuts.length = 0;
      for (const gap of gaps) addCuts(cuts, ax, ay, dx, dy, gap);
      if (cuts.length > 1) cuts.sort((a, b) => a - b);
      cuts.push(1);
      let from = 0;
      for (const to of cuts) {
        const mid = (from + to) / 2;
        if (inGap(ax + dx * mid, ay + dy * mid, gaps)) {
          line = null;
          whole = false;
        } else {
          if (!line) lines.push(line = [ax + dx * from, ay + dy * from]);
          if (to === 1) line.push(ring[(i + 2) % n], ring[(i + 3) % n]);
          else line.push(ax + dx * to, ay + dy * to);
        }
        from = to;
      }
    }
    // Overlaps its start, so that corner is mitred too
    if (line && whole) line.push(ring[2], ring[3]);
    const first = lines[firstLine];
    if (line && !whole && line !== first && first[0] === ring[0] && first[1] === ring[1]) {
      for (let i = 2; i < first.length; i++) line.push(first[i]);
      lines.splice(firstLine, 1);
    }
  }
  return lines;
}
