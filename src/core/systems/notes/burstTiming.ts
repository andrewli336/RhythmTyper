// When a burst is on screen and how far through it is
// For drawing only, in seconds on the visual clock

// The parts of a burst these read
interface BurstSpan {
  startTime: number;
  endTime: number;
}

export interface Point {
  x: number;
  y: number;
}

// Its opacity at `t`, fading over `fade` on either side like a typing section
export function burstOpacity(burst: BurstSpan, t: number, fade: number): number {
  const fadeIn = burst.startTime - fade;
  if (t < fadeIn) return 0;
  if (t < burst.startTime) return fade > 0 ? (t - fadeIn) / fade : 0;
  if (t <= burst.endTime) return 1;
  return fade > 0 ? Math.max(0, 1 - (t - burst.endTime) / fade) : 0;
}

// How much of its time has gone by at `t`, from 0 to 1
export function burstTimeProgress(burst: BurstSpan, t: number): number {
  const span = burst.endTime - burst.startTime;
  if (!(span > 0)) return 1;
  return Math.max(0, Math.min(1, (t - burst.startTime) / span));
}

// The centre of its keys' centres, where the counter goes, or null if none are placed
export function burstCenter(centers: readonly Point[]): Point | null {
  if (centers.length === 0) return null;
  const sum = centers.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  return { x: sum.x / centers.length, y: sum.y / centers.length };
}
