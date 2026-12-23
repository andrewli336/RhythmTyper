// Joins the visible parts of an outline's edges into closed rings

// x, y, x, y, ...
export type FlatRing = number[];

// Part of an outline that nothing covers
export interface Run {
  points: FlatRing;
  next: Run | null;
}

const SAME_POINT = 0.01;
const MAX_GAP = 1;

const isLastPoint = (ring: FlatRing, x: number, y: number) => (
  Math.hypot(ring[ring.length - 2] - x, ring[ring.length - 1] - y) <= SAME_POINT);

// Any other corner would tilt short edges, which shows once the outline grows
function cornerOf(run: Run, next: Run): [x: number, y: number] {
  const [ax, ay, bx, by] = run.points.slice(-4);
  const [cx, cy, dx, dy] = next.points;
  const ux = bx - ax, uy = by - ay, vx = dx - cx, vy = dy - cy;
  const cross = ux * vy - uy * vx;
  const t = ((cx - bx) * vy - (cy - by) * vx) / cross;
  const x = bx + ux * t, y = by + uy * t;
  const crosses = Math.hypot(x - bx, y - by) < MAX_GAP && Math.hypot(x - cx, y - cy) < MAX_GAP;
  return crosses ? [x, y] : [(bx + cx) / 2, (by + cy) / 2];
}

export function joinRuns(runs: readonly Run[]): FlatRing[] {
  // A covered run stops where another one starts
  const joined = new Set(runs.map(run => run.next));
  const starts = runs.filter(run => !joined.has(run));
  const corners: { run: Run; next: Run; corner: [x: number, y: number] }[] = [];
  for (const run of runs) {
    if (run.next) continue;
    const [x, y] = run.points.slice(-2);
    let nearest = 0, best = Infinity;
    starts.forEach(({ points }, i) => {
      const distance = Math.hypot(points[0] - x, points[1] - y);
      if (distance < best) {
        best = distance;
        nearest = i;
      }
    });
    const [next] = starts.splice(nearest, 1);
    run.next = next;
    corners.push({ run, next, corner: cornerOf(run, next) });
  }
  for (const { run, next, corner } of corners) {
    run.points.splice(-2, 2, ...corner);
    next.points.splice(0, 2, ...corner);
  }

  const rings: FlatRing[] = [];
  const used = new Set<Run>();
  for (const first of runs) {
    const ring: FlatRing = [];
    for (let run: Run | null = first; run && !used.has(run); run = run.next) {
      used.add(run);
      for (let i = 0; i < run.points.length; i += 2) {
        const x = run.points[i], y = run.points[i + 1];
        if (ring.length === 0 || !isLastPoint(ring, x, y)) ring.push(x, y);
      }
    }
    while (ring.length > 2 && isLastPoint(ring, ring[0], ring[1])) ring.length -= 2;
    if (ring.length >= 6) rings.push(ring);
  }
  return rings;
}
