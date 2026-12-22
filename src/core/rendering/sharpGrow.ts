// Grows overlapping polygons outward with sharp corners, working from their merged outline
// Growing each piece on its own would poke its corners out past the combined shape

import polygonClipping from 'polygon-clipping';
import type { Pair, Polygon } from 'polygon-clipping';
import type { Point } from '../../constants/ui/editorElements';

export type Ring = Point[];

// The canvas's miterLimit, past which a corner is bevelled
export const MITER_LIMIT = 10;

const signedArea = (ring: readonly Point[]): number => {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j].x - ring[i].x) * (ring[j].y + ring[i].y);
  return a / 2;
};

// The merged outline as rings, with the inside on the left of each edge
// null when it can't be merged, and the caller grows with round corners instead
export function mergeOutline(pieces: readonly (readonly Point[])[]): Ring[] | null {
  try {
    const merged = polygonClipping.union(...pieces.map((piece): Polygon => [piece.map(({ x, y }): Pair => [x, y])]) as [Polygon, ...Polygon[]]);
    const rings: Ring[] = [];
    for (const polygon of merged) {
      polygon.forEach((ring, index) => {
        const points = ring.slice(0, -1).map(([x, y]) => ({ x, y }));
        const wantPositive = index === 0;
        rings.push((signedArea(points) > 0) === wantPositive ? points : points.reverse());
      });
    }
    return rings;
  } catch (err) {
    console.warn(err);
    return null;
  }
}

// Each edge's outward unit normal (the solid is on the left)
function edgeNormals(ring: readonly Point[]): Point[] {
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
  });
}

function pointInRings(p: Point, rings: readonly (readonly Point[])[]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}

// Inside the convex quadrilateral (corners in order, either way round)
function inQuad(p: Point, quad: readonly Point[]): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i], b = quad[(i + 1) % 4];
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(c) < 1e-12) continue;
    if (sign && Math.sign(c) !== sign) return false;
    sign = Math.sign(c);
  }
  return true;
}

// Whether `p` is inside the rings grown by `d` with mitred corners
export function pointInSharpGrow(rings: readonly (readonly Point[])[], d: number, p: Point): boolean {
  if (pointInRings(p, rings)) return true;
  for (const ring of rings) {
    const n = ring.length;
    const normals = edgeNormals(ring);
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      // Within d of an edge: the grown edge, plus the round part of every corner
      const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
      if (Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y) <= d) return true;
      // A convex corner's point, out to where its grown edges meet
      const n1 = normals[(i + n - 1) % n], n2 = normals[i];
      const turn = (a.x - ring[(i + n - 1) % n].x) * dy - (a.y - ring[(i + n - 1) % n].y) * dx;
      const dot = n1.x * n2.x + n1.y * n2.y;
      if (!(turn > 0) || 1 + dot < 2 / (MITER_LIMIT * MITER_LIMIT)) continue;
      const k = d / (1 + dot);
      const tip = { x: a.x + (n1.x + n2.x) * k, y: a.y + (n1.y + n2.y) * k };
      if (inQuad(p, [a, { x: a.x + n1.x * d, y: a.y + n1.y * d }, tip, { x: a.x + n2.x * d, y: a.y + n2.y * d }])) return true;
    }
  }
  return false;
}

// The ring grown by d before cleanup
// Where it grows over a dent it makes small loops, which a non-zero fill removes later
function rawGrow(ring: readonly Point[], d: number): Pair[] {
  const n = ring.length;
  const out: Pair[] = [];
  const normals = edgeNormals(ring);
  for (let i = 0; i < n; i++) {
    const p = ring[(i + n - 1) % n], a = ring[i], b = ring[(i + 1) % n];
    const n1 = normals[(i + n - 1) % n], n2 = normals[i];
    const turn = (a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x);
    const dot = n1.x * n2.x + n1.y * n2.y;
    if (turn > 1e-12) {
      if (1 + dot >= 2 / (MITER_LIMIT * MITER_LIMIT)) {
        const k = d / (1 + dot);
        out.push([a.x + (n1.x + n2.x) * k, a.y + (n1.y + n2.y) * k]);
      } else {
        out.push([a.x + n1.x * d, a.y + n1.y * d], [a.x + n2.x * d, a.y + n2.y * d]);
      }
    } else if (turn < -1e-12) {
      out.push([a.x + n1.x * d, a.y + n1.y * d], [a.x, a.y], [a.x + n2.x * d, a.y + n2.y * d]);
    } else {
      out.push([a.x + n2.x * d, a.y + n2.y * d]);
    }
  }
  out.push(out[0]);
  return out;
}

// `rings` grown by d, which is 0 or more, as a path to stroke or fill directly
// It matches pointInSharpGrow's idea of inside
// null for a shape with a hole, since growing each ring would fill it, or when merging fails
export function growOutline(rings: Ring[] | null | undefined, d: number): Ring[] | null {
  if (!rings || rings.length === 0 || rings.some(ring => signedArea(ring) <= 0)) return null;
  if (d === 0) return rings;
  try {
    const merged = polygonClipping.union(...rings.map((ring): Polygon => [rawGrow(ring, d)]) as [Polygon, ...Polygon[]]);
    const out: Ring[] = [];
    for (const polygon of merged) {
      for (const ring of polygon) out.push(ring.slice(0, -1).map(([x, y]) => ({ x, y })));
    }
    return out;
  } catch (err) {
    console.warn(err);
    return null;
  }
}
