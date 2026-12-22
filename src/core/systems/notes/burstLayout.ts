// Where a burst's keys and counter are drawn, read by renderers and the editor's click test alike

import { keyCenters, type ComputedKeyboard } from '../keyboard/customKeyboardLayout';
import { burstKeys } from '../../../../shared/bursts';
import { burstOpacity, burstCenter, type Point } from './burstTiming';
import type { GameplayBurst } from '../gameplay/burstTracker';

// A burst the way the renderers pass it in: the burst plus whatever they carry along with it
export interface BurstView {
  burst: GameplayBurst;
}

type VisibleBurst<V extends BurstView> = V & {
  opacity: number;
  keys: string[];
  centers: Point[];
  counter: Point & { radius: number };
};

// The counter's radius, in key widths
const COUNTER_RADIUS = 0.42;

// Every burst on screen at `time` with its opacity, key centres and counter
// `fade` is the typing fade
export function visibleBursts<V extends BurstView>(
  views: readonly V[], kb: ComputedKeyboard, layoutId: string, time: number, fade: number
): VisibleBurst<V>[] {
  const centers: Map<string, Point> = keyCenters(kb, layoutId);
  const out: VisibleBurst<V>[] = [];
  for (const view of views) {
    const opacity = burstOpacity(view.burst, time, fade);
    if (!(opacity > 0)) continue;
    const keys = burstKeys(view.burst).filter(k => centers.has(k));
    if (keys.length === 0) continue;
    const keyCentres = keys.map(k => centers.get(k)!);
    // At least one key has a centre, so there's a middle
    const middle = burstCenter(keyCentres)!;
    out.push({ ...view, opacity, keys, centers: keyCentres, counter: { ...middle, radius: kb.keySize * COUNTER_RADIUS } });
  }
  return out;
}

// The burst whose counter is under `point` (last drawn first) with its nearest key, or null
export function burstAt<V extends BurstView>(
  point: Point, views: readonly V[], kb: ComputedKeyboard, layoutId: string, time: number, fade: number
): (VisibleBurst<V> & { nearestKey: string }) | null {
  const shown = visibleBursts(views, kb, layoutId, time, fade);
  for (let i = shown.length - 1; i >= 0; i--) {
    const { counter } = shown[i];
    if (Math.hypot(point.x - counter.x, point.y - counter.y) > counter.radius) continue;
    const { keys, centers } = shown[i];
    let nearest = 0;
    centers.forEach((c, k) => {
      if (Math.hypot(point.x - c.x, point.y - c.y) < Math.hypot(point.x - centers[nearest].x, point.y - centers[nearest].y)) nearest = k;
    });
    return { ...shown[i], nearestKey: keys[nearest] };
  }
  return null;
}
