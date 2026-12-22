// A mine note's outline, with a spike wherever a catch note has a gap
// Spikes point outward, or inward with reverse approach
// It works from any recorded path, so every key shape gets spikes without special cases

import type { Point } from '../../constants/ui/editorElements';

// The path calls a shape drawer makes, on a canvas context or recordPath's recorder
export interface PathBuilder {
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise?: boolean): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  roundRect(x: number, y: number, w: number, h: number, radii: number): void;
}

interface SpikeAnchor extends Point {
  nx: number;
  ny: number;
}

interface SpikeOptions {
  length: number;
  inward?: boolean;
  gapFraction?: number;
}

const CURVE_STEPS = 12;
const ARC_STEP = Math.PI / 24;

// A context that records a path as polylines, supporting what skinShapes and the spacebar capsule use
export function recordPath(build: (ctx: PathBuilder) => void): Point[] {
  const polys: Point[][] = [];
  let current: Point[] | null = null;
  let last: Point | null = null;
  const start = (x: number, y: number) => { current = [{ x, y }]; polys.push(current); last = { x, y }; };
  const to = (x: number, y: number) => {
    if (!current) start(x, y);
    else { current.push({ x, y }); last = { x, y }; }
  };
  const arcPoints = (cx: number, cy: number, r: number, a0: number, a1: number, ccw?: boolean) => {
    let sweep = a1 - a0;
    if (!ccw && sweep < 0) sweep += Math.PI * 2;
    if (ccw && sweep > 0) sweep -= Math.PI * 2;
    if (Math.abs(a1 - a0) >= Math.PI * 2) sweep = ccw ? -Math.PI * 2 : Math.PI * 2;
    const steps = Math.max(1, Math.ceil(Math.abs(sweep) / ARC_STEP));
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (sweep * i) / steps;
      to(cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
  };
  const ctx: PathBuilder = {
    beginPath() { current = null; },
    moveTo: start,
    lineTo: to,
    closePath() { current = null; },
    arc: arcPoints,
    quadraticCurveTo(cpx, cpy, x, y) {
      const p0 = last!;
      for (let i = 1; i <= CURVE_STEPS; i++) {
        const t = i / CURVE_STEPS, u = 1 - t;
        to(u * u * p0.x + 2 * u * t * cpx + t * t * x, u * u * p0.y + 2 * u * t * cpy + t * t * y);
      }
    },
    bezierCurveTo(c1x, c1y, c2x, c2y, x, y) {
      const p0 = last!;
      for (let i = 1; i <= CURVE_STEPS; i++) {
        const t = i / CURVE_STEPS, u = 1 - t;
        to(u * u * u * p0.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x,
          u * u * u * p0.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y);
      }
    },
    rect(x, y, w, h) {
      start(x, y); to(x + w, y); to(x + w, y + h); to(x, y + h);
      current = null;
    },
    roundRect(x, y, w, h, r) {
      const rr = Math.max(0, Math.min(r, w / 2, h / 2));
      start(x + rr, y);
      to(x + w - rr, y);
      arcPoints(x + w - rr, y + rr, rr, -Math.PI / 2, 0, false);
      to(x + w, y + h - rr);
      arcPoints(x + w - rr, y + h - rr, rr, 0, Math.PI / 2, false);
      to(x + rr, y + h);
      arcPoints(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI, false);
      to(x, y + rr);
      arcPoints(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
      current = null;
    },
  };
  build(ctx);
  // The outline is the longest closed polyline (a drawer only draws one shape)
  return polys.reduce((best, p) => (p.length > best.length ? p : best), []);
}

export function perimeterOf(points: readonly Point[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

function pointAt(points: readonly Point[], s: number, perimeter: number): Point {
  let d = ((s % perimeter) + perimeter) % perimeter;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= len && len > 0) {
      const t = d / len;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    d -= len;
  }
  return points[0];
}

// Positive when the points go clockwise on screen (y down)
function signedArea(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

// `count` evenly spaced points along the outline from its start, each with an outward direction
// The direction is measured across a short stretch, so a spike on a corner points out of the corner
function spikeAnchors(points: readonly Point[] | null | undefined, count: number): SpikeAnchor[] {
  if (!points || points.length < 3 || count < 1) return [];
  const perimeter = perimeterOf(points);
  if (!(perimeter > 0)) return [];
  const sign = signedArea(points) >= 0 ? 1 : -1;
  const eps = perimeter * 0.01;
  const anchors: SpikeAnchor[] = [];
  for (let k = 0; k < count; k++) {
    const s = (k * perimeter) / count;
    const p = pointAt(points, s, perimeter);
    const before = pointAt(points, s - eps, perimeter);
    const after = pointAt(points, s + eps, perimeter);
    const tx = after.x - before.x, ty = after.y - before.y;
    const len = Math.hypot(tx, ty) || 1;
    anchors.push({ x: p.x, y: p.y, nx: (sign * ty) / len, ny: (sign * -tx) / len });
  }
  return anchors;
}

// The arc length at each vertex, with the closing edge's end last (= the perimeter)
function cumulative(points: readonly Point[]): number[] {
  const cum = [0];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    cum.push(cum[i] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return cum;
}

// Each gap's share of its spike's stretch, matching a catch's dashes (drawDashedShape)
export const GAP_FRACTION = 0.25;

// The mine's outline as one closed line, where each gap is replaced by a spike `length` long
// The first gap sits on the path's start, like a catch note's
export function spikedOutline(points: readonly Point[], count: number, { length, inward = false, gapFraction = GAP_FRACTION }: SpikeOptions): Point[] {
  const anchors = spikeAnchors(points, count);
  if (anchors.length === 0) return [];
  const cum = cumulative(points);
  const perimeter = cum[points.length];
  const halfGap = (perimeter * gapFraction) / count / 2;
  const dir = inward ? -1 : 1;
  const out: Point[] = [];
  for (let k = 0; k < anchors.length; k++) {
    const s = (k * perimeter) / count;
    // The outline from this gap's far side to the next gap's near side
    const from = s + halfGap;
    const to = s + perimeter / count - halfGap;
    out.push(pointAt(points, from, perimeter));
    for (let lap = 0; lap < 2; lap++) {
      for (let i = 0; i < points.length; i++) {
        const d = cum[i] + lap * perimeter;
        if (d > from && d < to) out.push(points[i]);
      }
    }
    out.push(pointAt(points, to, perimeter));
    // Out to the next spike's tip, then back to the outline after its gap
    const next = anchors[(k + 1) % anchors.length];
    out.push({ x: next.x + next.nx * length * dir, y: next.y + next.ny * length * dir });
  }
  return out;
}

// Spike length as a fraction of the shape's radius, so a mine looks the same at every scale
// Inward spikes are shorter, or they'd meet in the middle
export function spikeSize(radius: number, inward: boolean, scale = 1): { length: number } {
  return { length: Math.max(0, radius) * (inward ? 0.45 : 0.6) * scale };
}
