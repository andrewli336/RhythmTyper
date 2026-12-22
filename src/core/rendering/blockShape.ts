// A block note's outline, drawn as its keys joined by bridges with rounded inside corners
// Its approach ring grows outward by a distance instead of scaling, so the ring of a bent
// or hollow block never crosses the note

import { mergeOutline, pointInSharpGrow, growOutline } from './sharpGrow';
import type { Ring } from './sharpGrow';
import type { UnionShape } from './shapeLayer';
import type { Point } from '../../constants/ui/editorElements';

export interface DiskAnchor {
  center: Point;
  radius: number;
}

export interface BlockMember {
  key?: string;
  center: Point;
  unit?: readonly Point[];
  radius?: number;
  outline?: (scale: number, grow: number) => Point[] | null;
  anchor?: (scale: number, grow: number, toward: Point) => DiskAnchor;
}

interface BridgeSize {
  neck: number;
  fillet: number;
  pinhole: number;
}

interface BlockLink {
  a: BlockMember;
  b: BlockMember;
  full: boolean;
  size: BridgeSize;
  convex: boolean | undefined;
}

interface Pinhole {
  corners: Point[];
  size: number;
  full: boolean;
}

interface BlockGeometryOptions {
  radius?: number;
  thickness?: number;
  bridges?: readonly (readonly [string, string])[] | null;
}

export interface BlockGeometry {
  radius: number;
  thin: BridgeSize;
  full: BridgeSize;
  members: readonly BlockMember[];
  pinholes: Pinhole[];
  links: BlockLink[];
  anchors: Map<BlockMember, number | undefined>;
  resting?: Point[][];
  outline?: Ring[] | null;
  grown?: { d: number; rings: Ring[] | null }[];
}

// Default bridge proportions in key radii, which scale with a block's `thickness` (its neck)
const FILLET = 0.5;
export const NECK = 0.42;
// The pinhole between three bridged keys is filled below this inscribed radius, so a ring's hole stays open
const PINHOLE = 0.8;
// Neighbours (in key radii, centre to centre) get a full-width bridge, or a thin neck looks like two notes
const ADJACENT = 3;
// A full-width bridge: a neck as wide as the keys
const FULL = 1;

const keyed = (m: BlockMember) => m.unit && !m.outline;

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function pointInPolygon(p: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// The convex hull of the points (monotone chain), counter-clockwise
function hull(points: readonly Point[]): Point[] {
  const ps = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (ps.length < 3) return ps;
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(ps), ...half([...ps].reverse())];
}

const place = (unit: readonly Point[], center: Point, radius: number): Point[] => unit.map(u => ({ x: center.x + u.x * radius, y: center.y + u.y * radius }));

// The radius of a disk inside the shape around its centre, or 0 when the centre is outside
function innerRadius(unit: readonly Point[]): number {
  const origin = { x: 0, y: 0 };
  if (!pointInPolygon(origin, unit)) return 0;
  let r = Infinity;
  for (let i = 0; i < unit.length; i++) {
    const a = unit[i], b = unit[(i + 1) % unit.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / len2));
    r = Math.min(r, Math.hypot(a.x + t * dx, a.y + t * dy));
  }
  return r;
}

// No dent anywhere (unlike a heart or a star), so its hull is the shape itself
function isConvex(unit: readonly Point[]): boolean {
  let sign = 0;
  for (let i = 0; i < unit.length; i++) {
    const c = cross(unit[i], unit[(i + 1) % unit.length], unit[(i + 2) % unit.length]);
    if (Math.abs(c) < 1e-9) continue;
    if (sign && Math.sign(c) !== sign) return false;
    sign = Math.sign(c);
  }
  return true;
}

// A triangle's inscribed circle's radius: twice its area divided by its perimeter
function inradius([a, b, c]: readonly Point[]): number {
  const perimeter = Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(c.x - b.x, c.y - b.y) + Math.hypot(a.x - c.x, a.y - c.y);
  return perimeter === 0 ? 0 : Math.abs(cross(a, b, c)) / perimeter;
}

// What doesn't change with scale: the bridged pairs and the pinhole triples
export function blockGeometry(
  members: readonly BlockMember[], { radius = 1, thickness = NECK, bridges = null }: BlockGeometryOptions = {}
): BlockGeometry {
  const inner = new Map<readonly Point[], number>();
  const convex = new Map<readonly Point[], boolean>();
  for (const m of members) {
    if (keyed(m) && !inner.has(m.unit!)) {
      inner.set(m.unit!, innerRadius(m.unit!));
      convex.set(m.unit!, isConvex(m.unit!));
    }
  }

  // A relative neighbourhood graph, so a line chains, a ring keeps its hole, and it always connects
  const at = (m: BlockMember, other: BlockMember) => (m.anchor ? m.anchor(1, 0, other.center).center : m.center);
  const dist = (a: BlockMember, b: BlockMember) => {
    const p = at(a, b), q = at(b, a);
    return Math.hypot(p.x - q.x, p.y - q.y);
  };
  const auto: { i: number; j: number; d: number }[] = [];
  members.forEach((a, i) => members.forEach((b, j) => {
    if (j <= i) return;
    const d = dist(a, b) - 1e-6;
    if (members.some(c => c !== a && c !== b && Math.max(dist(a, c), dist(b, c)) < d)) return;
    auto.push({ i, j, d });
  }));

  // The mapper's bridges, then the shortest automatic ones so a block is always one shape
  const links: Omit<BlockLink, 'size' | 'convex'>[] = [];
  const adjacent = new Set<string>();
  const bridged = members.map(() => new Set<number>());
  const group = members.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  const link = (i: number, j: number) => {
    if (i === j || bridged[i].has(j)) return;
    const full = dist(members[i], members[j]) <= ADJACENT * radius;
    links.push({ a: members[i], b: members[j], full });
    if (full) adjacent.add(`${i},${j}`).add(`${j},${i}`);
    bridged[i].add(j);
    bridged[j].add(i);
    group[root(i)] = root(j);
  };
  if (bridges) {
    const index = new Map(members.map((m, i) => [m.key, i]));
    for (const [ka, kb] of bridges) {
      if (index.has(ka) && index.has(kb)) link(index.get(ka)!, index.get(kb)!);
    }
    for (const { i, j } of auto.sort((x, y) => x.d - y.d)) if (root(i) !== root(j)) link(i, j);
  } else {
    for (const { i, j } of auto) link(i, j);
  }

  // Three keys bridged to each other, each triple once (i < j < k)
  const pinholes: Pinhole[] = [];
  members.forEach((a, i) => bridged[i].forEach(j => bridged[j].forEach(k => {
    const b = members[j], c = members[k];
    if (!(i < j && j < k) || !bridged[i].has(k) || !keyed(a) || !keyed(b) || !keyed(c)) return;
    const corners = [a.center, b.center, c.center];
    // Between three neighbours the bridges are full width, and so is the pinhole they fill
    const full = [[i, j], [j, k], [i, k]].every(([x, y]) => adjacent.has(`${x},${y}`));
    pinholes.push({ corners, size: inradius(corners), full });
  })));

  // A neck, and the fillets and pinholes that scale with it
  const sized = (neck: number): BridgeSize => ({ neck, fillet: FILLET * neck / NECK, pinhole: PINHOLE * neck / NECK });
  const thin = sized(thickness), full = sized(Math.max(thickness, FULL));
  return {
    radius, thin, full, members, pinholes,
    links: links.map(l => ({
      ...l,
      size: l.full ? full : thin,
      // Keys in a convex shape also get a hull between them (piecesInPlace)
      convex: keyed(l.a) && keyed(l.b) && convex.get(l.a.unit!) && convex.get(l.b.unit!),
    })),
    anchors: new Map(members.filter(keyed).map(m => [m, inner.get(m.unit!)])),
  };
}

// Points along the shorter arc of the circle (F, r) from `from` to `to`
function arc(F: Point, r: number, from: Point, to: Point): Point[] {
  const a0 = Math.atan2(from.y - F.y, from.x - F.x);
  let d = Math.atan2(to.y - F.y, to.x - F.x) - a0;
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  const n = Math.max(2, Math.ceil(Math.abs(d) / 0.15));
  return Array.from({ length: n + 1 }, (_, i) => ({
    x: F.x + r * Math.cos(a0 + (d * i) / n),
    y: F.y + r * Math.sin(a0 + (d * i) / n),
  }));
}

const along = (p: Point, u: Point, t: number): Point => ({ x: p.x + u.x * t, y: p.y + u.y * t });
const toward = (from: Point, to: Point, r: number): Point => {
  const l = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: from.x + ((to.x - from.x) * r) / l, y: from.y + ((to.y - from.y) * r) / l };
};

// A bridge between two disks, with rounded inside corners of radius f
// Where those corners would make it thinner than `neck`, it's a band of that width instead,
// joined so the bridge changes smoothly with distance
// null when one disk sits inside the other
function bridge(A: Point, ra: number, B: Point, rb: number, f: number, neck: number): Point[] | null {
  const D = Math.hypot(B.x - A.x, B.y - A.y);
  if (!(ra > 0) || !(rb > 0) || D <= Math.abs(ra - rb) + 1e-6 || !(f > 0)) return null;
  const u = { x: (B.x - A.x) / D, y: (B.y - A.y) / D };
  const n = Math.min(neck, ra, rb);
  const pa = ra + f, pb = rb + f;
  const side = (s: number): Point[] => {
    const v = { x: -u.y * s, y: u.x * s };
    // A fillet touching both disks: its centre is pa from A and pb from B
    const x = (D * D + pa * pa - pb * pb) / (2 * D);
    const h2 = pa * pa - x * x;
    if (h2 > 0 && Math.sqrt(h2) - f >= n) {
      const F = along(along(A, u, x), v, Math.sqrt(h2));
      return arc(F, f, toward(A, F, ra), toward(B, F, rb));
    }
    // A band n either side of the axis, with a fillet at each end
    const xa = Math.sqrt(pa * pa - (n + f) ** 2), xb = Math.sqrt(pb * pb - (n + f) ** 2);
    const FA = along(along(A, u, xa), v, n + f), FB = along(along(B, u, -xb), v, n + f);
    return [
      ...arc(FA, f, toward(A, FA, ra), along(FA, v, -f)),
      ...arc(FB, f, along(FB, v, -f), toward(B, FB, rb)),
    ];
  };
  return [A, ...side(1), B, ...side(-1).reverse()];
}

// Every key shrunk in place to `scale` (<= 1), then grown by `grow`, which is exact for a bridge
function piecesInPlace(geometry: BlockGeometry, scale: number, grow: number): Point[][] {
  const anchorOf = (m: BlockMember, to: Point): DiskAnchor => (m.anchor
    ? m.anchor(scale, grow, to)
    : { center: m.center, radius: m.radius! * scale * geometry.anchors.get(m)! + grow });
  const pieces: Point[][] = [];
  const placed = new Map<BlockMember, Point[]>();
  for (const m of geometry.members) {
    if (m.outline) {
      const outline = m.outline(scale, grow);
      if (outline) pieces.push(outline);
    } else if (m.radius! * scale + grow > 0) {
      placed.set(m, place(m.unit!, m.center, m.radius! * scale + grow));
      pieces.push(placed.get(m)!);
    }
  }
  const r = geometry.radius * scale;
  for (const { a, b, size, convex: byHull } of geometry.links) {
    // Convex keys also get their hull shrunk to the neck, filling the corners a band leaves
    // notched between angled square keys
    const t = Math.min(size.neck, FULL);
    if (byHull && placed.has(a) && placed.has(b)) {
      if (t >= FULL) {
        pieces.push(hull([...placed.get(a)!, ...placed.get(b)!]));
        continue;
      }
      const shrunk = (m: BlockMember) => place(m.unit!, m.center, m.radius! * scale * t + grow);
      if (a.radius! * scale * t + grow > 0) pieces.push(hull([...shrunk(a), ...shrunk(b)]));
    }
    const ea = anchorOf(a, b.center);
    const eb = anchorOf(b, ea.center);
    const piece = bridge(ea.center, ea.radius, eb.center, eb.radius, size.fillet * r - grow, size.neck * r + grow);
    if (piece) pieces.push(piece);
  }
  for (const { corners, size, full } of geometry.pinholes) {
    if (size < (full ? geometry.full : geometry.thin).pinhole * r) pieces.push(corners);
  }
  return pieces;
}

// The resting pieces and their merged outline (null when it can't merge), once per block
const restingPieces = (geometry: BlockGeometry): Point[][] => geometry.resting ?? (geometry.resting = piecesInPlace(geometry, 1, 0));
const restingOutline = (geometry: BlockGeometry): Ring[] | null => (geometry.outline !== undefined
  ? geometry.outline
  : (geometry.outline = mergeOutline(restingPieces(geometry))));

// The outline at an approach scale, grown outward by `grow`
// It keeps sharp corners when the pieces merged into one outline, and rounds them otherwise
export function blockShapeAt(geometry: BlockGeometry, scale: number, grow = 0): UnionShape {
  if (scale < 1) return { pieces: piecesInPlace(geometry, scale, grow), dilate: 0 };
  const dilate = (scale - 1) * geometry.radius + grow;
  if (dilate < 0) return { pieces: piecesInPlace(geometry, 1, dilate), dilate: 0 };
  if (dilate === 0) return { pieces: restingPieces(geometry), dilate };
  return { pieces: restingPieces(geometry), dilate, outline: restingOutline(geometry) };
}

// The outline at scale 1 or more, as rings that can be stroked straight onto the canvas
// null when it's smaller than resting size or has a hole, and the caller uses blockShapeAt
// Recent sizes are cached, because selection and combined approach draw the same size twice
export function blockRingsAt(geometry: BlockGeometry, scale: number): Ring[] | null {
  const d = (scale - 1) * geometry.radius;
  if (!(d >= 0)) return null;
  const outline = restingOutline(geometry);
  if (!outline) return null;
  const recent = geometry.grown ?? (geometry.grown = []);
  const hit = recent.find(entry => entry.d === d);
  if (hit) return hit.rings;
  const rings = growOutline(outline, d);
  recent.unshift({ d, rings });
  if (recent.length > 4) recent.pop();
  return rings;
}

// Within `d` of the polygon's edge, or inside it
function nearPolygon(p: Point, polygon: readonly Point[], d: number): boolean {
  if (pointInPolygon(p, polygon)) return true;
  if (!(d > 0)) return false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j], b = polygon[i];
    const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    if (Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y) <= d) return true;
  }
  return false;
}

function pointInShape({ pieces, dilate, outline }: UnionShape, point: Point): boolean {
  if (outline && dilate > 0) return pointInSharpGrow(outline, dilate, point);
  return pieces.some(piece => nearPolygon(point, piece, dilate));
}

export function pointInBlock(geometry: BlockGeometry, scale: number, point: Point): boolean {
  return pointInShape(blockShapeAt(geometry, scale), point);
}
