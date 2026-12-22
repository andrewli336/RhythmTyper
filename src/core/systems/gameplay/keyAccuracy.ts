// Per-key judgment counts and accuracy for the results heatmap, worked out like the play's total

import { JUDGMENT_TYPES, calculateAccuracy, type JudgmentHistoryEntry } from './scoringSystem';
import type { Judgment } from '../../../../shared/types';

export interface KeyAccuracy {
  judgmentCounts: Partial<Record<Judgment, number>>;
  judgments: number;
  misses: number;
  accuracy: number;
}

// Typing sections have no key and are left out, and a hold counts twice, like in the totals
export function keyAccuracyStats(
  judgmentHistory: readonly Pick<JudgmentHistoryEntry, 'key' | 'judgment'>[] | null | undefined
): Map<string, KeyAccuracy> {
  const perKey = new Map<string, { counts: Partial<Record<Judgment, number>>; judgments: number }>();
  for (const entry of judgmentHistory || []) {
    if (typeof entry.key !== 'string') continue;
    const key = entry.key.toLowerCase();
    let acc = perKey.get(key);
    if (!acc) {
      acc = { counts: {}, judgments: 0 };
      perKey.set(key, acc);
    }
    acc.counts[entry.judgment] = (acc.counts[entry.judgment] || 0) + 1;
    acc.judgments++;
  }

  const stats = new Map<string, KeyAccuracy>();
  for (const [key, acc] of perKey) {
    stats.set(key, {
      judgmentCounts: acc.counts,
      judgments: acc.judgments,
      misses: (acc.counts[JUDGMENT_TYPES.MISS] || 0) + (acc.counts[JUDGMENT_TYPES.CATCH_MISS] || 0),
      accuracy: calculateAccuracy(acc.counts)
    });
  }
  return stats;
}

// Only keyed judgments, since counting typing sections would make every key look weak after a strong one
export function keyedAccuracy(stats: Map<string, KeyAccuracy>): number {
  const counts: Partial<Record<Judgment, number>> = {};
  for (const { judgmentCounts } of stats.values()) {
    for (const [judgment, n] of Object.entries(judgmentCounts) as [Judgment, number][]) {
      counts[judgment] = (counts[judgment] || 0) + n;
    }
  }
  return calculateAccuracy(counts);
}
