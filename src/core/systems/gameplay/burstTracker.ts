// A run's burst notes: how many presses each still needs, and how it ended
// noteJudgment judges the presses, and missDetection judges time running out

import { burstCount, burstKeys } from '../../../../shared/bursts';
import type { Burst } from '../../../../shared/bursts';
import type { Judgment } from '../../../../shared/types';
import type { MapNote } from '../../../types/notes';

export type GameplayBurst = Burst<MapNote>;

export interface BurstState {
  burst: GameplayBurst;
  keys: Set<string>;
  count: number;
  remaining: number;
  judgment: Judgment | null;
}

export class BurstTracker {
  states: BurstState[] = [];

  initialize(bursts: readonly GameplayBurst[] = []): void {
    this.states = bursts.map(burst => ({
      burst,
      keys: new Set(burstKeys(burst)),
      count: burstCount(burst),
      remaining: burstCount(burst),
      // Once judged it stays on screen (at 0 when finished) until its end
      judgment: null,
    }));
  }

  reset(): void {
    for (const state of this.states) {
      state.remaining = state.count;
      state.judgment = null;
    }
  }

  list(): GameplayBurst[] {
    return this.states.map(s => s.burst);
  }

  // An unjudged burst comes first, so finishing one of two overlapping bursts on a key doesn't
  // stop the other taking presses until the first ends
  onKey(key: string, t: number): BurstState | null {
    const k = key.toLowerCase();
    const covering = this.states.filter(s => s.keys.has(k) && t >= s.burst.startTime && t <= s.burst.endTime);
    return covering.find(s => s.judgment === null) ?? covering[0] ?? null;
  }

  press(state: BurstState): void {
    state.remaining = Math.max(0, state.remaining - 1);
  }

  progress(state: BurstState): number {
    return (state.count - state.remaining) / state.count;
  }

  end(state: BurstState, judgment: Judgment): void {
    state.judgment = judgment;
  }

  due(now: number): BurstState[] {
    return this.states.filter(s => s.judgment === null && now > s.burst.endTime);
  }
}
