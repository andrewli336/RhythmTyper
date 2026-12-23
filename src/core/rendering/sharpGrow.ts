// Grows overlapping polygons outward with sharp corners, working from their merged outline
// Growing each piece on its own would poke its corners out past the combined shape

import { joinRuns } from './joinRuns';
import type { FlatRing, Run } from './joinRuns';
import type { Point } from '../../constants/ui/editorElements';

// The canvas's miterLimit, past which a corner is bevelled
export const MITER_LIMIT = 10;

// Each edge's outward unit normal (the solid is on the left)
function edgeNormals(ring: readonly Point[]): Point[] {
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
  });
}

interface Edge {
  ax: number;
  ay: number;
  tx: number;
  ty: number;
  length: number;
  nx: number;
  ny: number;
  // The previous edge's normal, when the corner points outward
  corner: { nx: number; ny: number } | null;
  // How far its ends slide per pixel of growth
  startRate: number;
  endRate: number;
  // Nothing covers it until the outline has grown this far
  clear: number;
  coveredBy: number;
  previous: number;
  next: number;
}

export type GrowPlan = Edge[];

// How far apart `clear` is measured, and the most it can be off
const SAMPLE = 8;
const SAMPLE_ERROR = 3;
const MIN_EDGE = 0.01;
const EPS = 1e-6;
// Sharp corners can poke back out of what covered them, so they're always checked
const SHARP = 1.02;

function toPoints(ring: FlatRing): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < ring.length; i += 2) points.push({ x: ring[i], y: ring[i + 1] });
  return points;
}

// How far the outline grows before something covers a point moving by (vx, vy)
function growLimit(x: number, y: number, vx: number, vy: number, own: number, edges: readonly Edge[]): number {
  let limit = Infinity;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const wx = x - e.ax, wy = y - e.ay;
    const h = wx * e.nx + wy * e.ny;
    const closing = 1 - (vx * e.nx + vy * e.ny);
    const meets = h > EPS && closing > EPS ? h / closing : Infinity;
    if (i !== own && meets < limit) {
      const along = (wx + vx * meets) * e.tx + (wy + vy * meets) * e.ty;
      if (along >= 0 && along <= e.length) limit = meets;
    }

    if (!e.corner) continue;
    const { nx, ny } = e.corner;
    const h2 = wx * nx + wy * ny;
    if (h <= EPS && h2 <= EPS) continue;
    const closing2 = 1 - (vx * nx + vy * ny);
    const meets2 = h2 > EPS ? (closing2 > EPS ? h2 / closing2 : Infinity) : 0;
    const d = Math.max(h > EPS ? meets : 0, meets2);
    if (!(d < limit)) continue;
    const px = wx + vx * d, py = wy + vy * d;
    if (px * e.nx + py * e.ny > d + EPS || px * nx + py * ny > d + EPS) continue;
    if (nx * py - ny * px >= 0 && px * e.ny - py * e.nx >= 0) limit = d;
  }
  return limit;
}

const shrunkAt = (e: Edge): number => (e.startRate > e.endRate ? e.length / (e.startRate - e.endRate) : Infinity);

function edgesOf(rings: readonly (readonly Point[])[]): Edge[] {
  const edges: Edge[] = [];
  for (const ring of rings) {
    const n = ring.length, first = edges.length;
    const normals = edgeNormals(ring);
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % n], { x: nx, y: ny } = normals[i], p = normals[(i + n - 1) % n];
      edges.push({
        ax: a.x, ay: a.y, tx: -ny, ty: nx, length: Math.hypot(b.x - a.x, b.y - a.y), nx, ny,
        corner: p.x * ny - p.y * nx > EPS ? { nx: p.x, ny: p.y } : null,
        startRate: 0, endRate: 0, clear: 0, coveredBy: -1,
        previous: first + (i + n - 1) % n, next: first + (i + 1) % n,
      });
    });
    for (let i = first; i < edges.length; i++) {
      const e = edges[i], p = edges[e.previous];
      const k = 1 + p.nx * e.nx + p.ny * e.ny;
      // A bevelled corner's edges don't get longer
      if (e.corner && k < 2 / (MITER_LIMIT * MITER_LIMIT)) continue;
      const x = (p.nx + e.nx) / Math.max(k, EPS), y = (p.ny + e.ny) / Math.max(k, EPS);
      e.startRate = x * e.tx + y * e.ty;
      p.endRate = x * p.tx + y * p.ty;
    }
  }
  return edges;
}

export function growPlan(rings: readonly FlatRing[]): GrowPlan {
  const edges = edgesOf(rings.map(toPoints));
  const sharp = edges.map(e => Math.hypot(1, e.startRate) > SHARP);
  edges.forEach((e, i) => {
    if (sharp[i] || sharp[e.next]) return;
    const steps = Math.max(1, Math.ceil(e.length / SAMPLE));
    e.clear = Infinity;
    for (let s = 0; s <= steps; s++) {
      const t = (e.length * s) / steps;
      const rate = s === 0 ? e.startRate : s === steps ? e.endRate : 0;
      const limit = growLimit(e.ax + e.tx * t, e.ay + e.ty * t, e.nx + e.tx * rate, e.ny + e.ty * rate, i, edges);
      e.clear = Math.min(e.clear, limit);
    }
    // Its ends move differently once a neighbour is gone
    e.clear = Math.min(e.clear - SAMPLE_ERROR, shrunkAt(edges[e.previous]), shrunkAt(edges[e.next]));
  });
  return edges;
}

// Parallel edges closer than this don't cover each other
const LEVEL = 0.02;
// Overlap that stops rounding from leaving gaps
const SEAM = 0.02;

// Shared, since returning them would make thousands of objects a frame
let lo = 0;
let hi = 0;

// Keeps only where from + by * s is 0 or less
function clip(from: number, by: number) {
  if (by > 1e-9) {
    const s = -from / by;
    if (s < hi) hi = s;
  } else if (by < -1e-9) {
    const s = -from / by;
    if (s > lo) lo = s;
  } else if (from > 0) {
    hi = -Infinity;
  }
}

// minX, minY, maxX, maxY for each edge
let bounds = new Float64Array(4 * 256);

function measureBounds(edges: GrowPlan, d: number) {
  if (bounds.length < edges.length * 4) bounds = new Float64Array(edges.length * 8);
  edges.forEach((e, i) => {
    const bx = e.ax + e.tx * e.length, by = e.ay + e.ty * e.length;
    const outX = e.nx * d, outY = e.ny * d;

    const tip = e.corner ? e.startRate * d : 0;
    const tipX = e.ax + outX + e.tx * tip, tipY = e.ay + outY + e.ty * tip;
    const sideX = e.corner ? e.ax + e.corner.nx * d : e.ax, sideY = e.corner ? e.ay + e.corner.ny * d : e.ay;

    bounds[i * 4] = Math.min(e.ax, bx, e.ax + outX, bx + outX, tipX, sideX) - 1;
    bounds[i * 4 + 1] = Math.min(e.ay, by, e.ay + outY, by + outY, tipY, sideY) - 1;
    bounds[i * 4 + 2] = Math.max(e.ax, bx, e.ax + outX, bx + outX, tipX, sideX) + 1;
    bounds[i * 4 + 3] = Math.max(e.ay, by, e.ay + outY, by + outY, tipY, sideY) + 1;
  });
}

// Returns whether edge i covers all of edge `own`
function addCover(covered: [number, number][], edges: GrowPlan, i: number, own: number, d: number, from: number, to: number): boolean {
  const e = edges[i], { ax, ay, tx, ty, nx, ny } = edges[own];
  const wx = ax + nx * d - e.ax, wy = ay + ny * d - e.ay;
  const h = wx * e.nx + wy * e.ny, hBy = tx * e.nx + ty * e.ny;
  lo = from;
  hi = to;
  clip(h - d + (Math.abs(hBy) < 1e-6 ? LEVEL : 0), hBy);
  if (hi - lo <= EPS) return false;
  const under = lo, over = hi;

  clip(-h - SEAM, -hBy);
  const along = wx * e.tx + wy * e.ty, alongBy = tx * e.tx + ty * e.ty;
  clip(-along - SEAM, -alongBy);
  clip(along - e.length - SEAM, alongBy);
  if (hi - lo > EPS) covered.push([lo, hi]);
  if (lo <= from && hi >= to) return true;

  if (!e.corner || e.previous === own) return false;
  const { nx: cx, ny: cy } = e.corner;
  lo = under;
  hi = over;
  clip(wx * cx + wy * cy - d, tx * cx + ty * cy);
  clip(cy * wx - cx * wy - SEAM, cy * tx - cx * ty);
  clip(wy * e.nx - wx * e.ny - SEAM, ty * e.nx - tx * e.ny);
  if (hi - lo > EPS) covered.push([lo, hi]);
  return lo <= from && hi >= to;
}

// null when one edge covers all of it
function coveredParts(edges: GrowPlan, own: number, d: number, from: number, to: number): [number, number][] | null {
  const edge = edges[own];
  const covered: [number, number][] = [];
  // What covered it on the last frame likely still does
  for (const i of [edge.coveredBy, edges[edge.previous].coveredBy]) {
    if (i < 0 || i === own || !addCover(covered, edges, i, own, d, from, to)) continue;
    edge.coveredBy = i;
    return null;
  }

  covered.length = 0;
  const ox = edge.ax + edge.nx * d, oy = edge.ay + edge.ny * d;
  const x1 = ox + edge.tx * from, x2 = ox + edge.tx * to, y1 = oy + edge.ty * from, y2 = oy + edge.ty * to;
  const minX = Math.min(x1, x2), maxX = Math.max(x1, x2), minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
  for (let i = 0, b = 0; i < edges.length; i++, b += 4) {
    if (bounds[b] > maxX || bounds[b + 2] < minX || bounds[b + 1] > maxY || bounds[b + 3] < minY || i === own) continue;
    if (!addCover(covered, edges, i, own, d, from, to)) continue;
    edge.coveredBy = i;
    return null;
  }
  return covered.sort((a, b) => a[0] - b[0]);
}

function insideOutline(edges: GrowPlan, x: number, y: number): boolean {
  let inside = false;
  for (const { ax, ay, next } of edges) {
    const { ax: bx, ay: by } = edges[next];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export const growRings = (plan: GrowPlan, d: number): FlatRing[] => growEdges(plan, d, false);

// Shrinking is growing everything outside it
export const shrinkRings = (rings: readonly FlatRing[], d: number): FlatRing[] => (
  growEdges(edgesOf(rings.map(ring => toPoints(ring).reverse())), d, true));

function growEdges(edges: GrowPlan, d: number, insideOut: boolean): FlatRing[] {
  const runs: Run[] = [];
  const atStart = new Map<number, Run>(), atEnd = new Map<number, Run>();
  measureBounds(edges, d);
  edges.forEach((e, i) => {
    // An inner corner stops mattering once the edge next to it is gone
    const next = edges[e.next];
    const startsOnCorner = e.corner !== null || d < shrunkAt(edges[e.previous]);
    const endsOnCorner = next.corner !== null || d < shrunkAt(next);
    const from = startsOnCorner ? e.startRate * d : 0;
    const to = e.length + (endsOnCorner ? e.endRate * d : 0);
    if (to <= from) return;
    const ox = e.ax + e.nx * d, oy = e.ay + e.ny * d;
    const add = (a: number, b: number) => {
      const run: Run = { points: [ox + e.tx * a, oy + e.ty * a, ox + e.tx * b, oy + e.ty * b], next: null };
      runs.push(run);
      if (a === from && startsOnCorner) atStart.set(i, run);
      if (b === to && endsOnCorner) atEnd.set(i, run);
    };

    if (d <= e.clear || d === 0) {
      add(from, to);
      return;
    }

    const covered = coveredParts(edges, i, d, from, to);
    if (!covered) return;
    // Across a narrow hole, an edge can end up on the wrong side of the resting outline
    const addVisible = (a: number, b: number) => {
      const middle = (a + b) / 2;
      if (b > a + MIN_EDGE && insideOutline(edges, ox + e.tx * middle, oy + e.ty * middle) === insideOut) add(a, b);
    };
    let at = from;
    for (const [a, b] of covered) {
      addVisible(at, a);
      at = Math.max(at, b);
    }
    addVisible(at, to);
  });

  atEnd.forEach((run, i) => { run.next = atStart.get(edges[i].next) ?? null; });
  return joinRuns(runs);
}
