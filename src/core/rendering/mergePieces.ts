// Merges overlapping pieces into one outline

import { joinRuns } from './joinRuns';
import type { FlatRing, Run } from './joinRuns';
import type { Point } from '../../constants/ui/editorElements';

// Breaks the tie when two pieces share an edge
const NUDGE = 0.01;

type Stretch = [from: number, to: number];

interface Piece {
  points: readonly Point[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  // Everything within `inner` of the center is inside, and nothing past `outer` is
  center: Point;
  inner: number;
  outer: number;
}

function distanceSquared(p: Point, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / len2));
  const x = ax + t * dx - p.x, y = ay + t * dy - p.y;
  return x * x + y * y;
}

function pieceOf(points: readonly Point[]): Piece | null {
  let area = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const { x, y } = points[i];
    area += points[j].x * y - x * points[j].y;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (points.length < 3 || Math.abs(area) < 1e-6) return null;

  const center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  let inside = false;
  let inner = Infinity, outer = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > center.y) !== (b.y > center.y) && center.x < ((b.x - a.x) * (center.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    inner = Math.min(inner, distanceSquared(center, a.x, a.y, b.x, b.y));
    outer = Math.max(outer, (a.x - center.x) ** 2 + (a.y - center.y) ** 2);
  }

  return {
    points: area > 0 ? points : [...points].reverse(),
    minX: minX - NUDGE, minY: minY - NUDGE, maxX: maxX + NUDGE, maxY: maxY + NUDGE,
    center,
    inner: inside ? Math.sqrt(inner) - NUDGE : 0,
    outer: Math.sqrt(outer) + NUDGE,
  };
}

// Returns whether the whole line is inside
function addCover(covered: Stretch[], piece: Piece, ax: number, ay: number, bx: number, by: number): boolean {
  const { points, minX, minY, maxX, maxY, center, inner, outer } = piece;
  if (Math.min(ax, bx) > maxX || Math.max(ax, bx) < minX || Math.min(ay, by) > maxY || Math.max(ay, by) < minY) return false;
  if (distanceSquared(center, ax, ay, bx, by) > outer * outer) return false;
  const furthest = Math.max((ax - center.x) ** 2 + (ay - center.y) ** 2, (bx - center.x) ** 2 + (by - center.y) ** 2);
  if (furthest < inner * inner) return true;

  const dx = bx - ax, dy = by - ay;
  const crossings: number[] = [];
  let inside = false;
  let last = points[points.length - 1];
  let lastSide = dx * (last.y - ay) - dy * (last.x - ax);
  for (const point of points) {
    const side = dx * (point.y - ay) - dy * (point.x - ax);
    if ((side > 0) !== (lastSide > 0)) {
      const k = lastSide / (lastSide - side);
      const t = Math.abs(dx) > Math.abs(dy)
        ? (last.x + (point.x - last.x) * k - ax) / dx
        : (last.y + (point.y - last.y) * k - ay) / dy;
      if (t <= 0) inside = !inside;
      else if (t < 1) crossings.push(t);
    }
    last = point;
    lastSide = side;
  }
  if (crossings.length === 0) return inside;

  crossings.sort((a, b) => a - b);
  let from = 0;
  for (const to of [...crossings, 1]) {
    if (inside) covered.push([from, to]);
    inside = !inside;
    from = to;
  }
  return false;
}

function runsOf(pieces: readonly Piece[], own: number): Run[] {
  const { points, minX, minY, maxX, maxY } = pieces[own];
  const near = pieces.map((piece, index) => ({ piece, index })).filter(({ piece, index }) => (
    index !== own && piece.minX <= maxX && piece.maxX >= minX && piece.minY <= maxY && piece.maxY >= minY));

  const runs: Run[] = [];
  let run: Run | null = null;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length < 1e-9) return;

    const covered: Stretch[] = [];
    const hidden = near.findIndex(({ piece, index }) => {
      const nudge = (index < own ? -NUDGE : NUDGE) / length;
      const x = dy * nudge, y = -dx * nudge;
      return addCover(covered, piece, a.x + x, a.y + y, b.x + x, b.y + y);
    });
    if (hidden >= 0) {
      // It likely covers the next edge too, so it's checked first
      near.unshift(...near.splice(hidden, 1));
      run = null;
      return;
    }

    let from = 0;
    const addUpTo = (to: number) => {
      if (!run) runs.push(run = { points: [a.x + dx * from, a.y + dy * from], next: null });
      run.points.push(a.x + dx * to, a.y + dy * to);
    };
    covered.sort((p, q) => p[0] - q[0]);
    for (const [start, end] of covered) {
      if (start > from) addUpTo(start);
      run = null;
      from = Math.max(from, end);
    }
    if (from < 1) addUpTo(1);
  });

  // The last run can carry on into the first
  const [first] = runs;
  const end = runs[runs.length - 1];
  if (run && first.points[0] === points[0].x && first.points[1] === points[0].y) end.next = first;
  return runs;
}

export function mergePieces(shapes: readonly (readonly Point[])[]): FlatRing[] {
  const pieces = shapes.map(pieceOf).filter(piece => piece !== null);
  return joinRuns(pieces.flatMap((_, i) => runsOf(pieces, i)));
}
