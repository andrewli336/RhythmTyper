// The experimental "ScoreV2", built from accuracy, combo and miss factors read off
// piecewise-linear tables
// `caught` counts as a perfect and `catch_miss` as a miss

const ACC_WEIGHT = 5;
const COMBO_WEIGHT = 1.5;
const MISS_WEIGHT = 3.5;
const WEIGHT_SUM = ACC_WEIGHT + COMBO_WEIGHT + MISS_WEIGHT;

// x = perfect / (good + 2*ok + 0.05*miss) in [1, 500], with a flawless play's Infinity giving 1
type Table = readonly (readonly [number, number])[];

const ACC_TABLE: Table = [
  [1, 0],
  [2, 0.3],
  [5, 0.4],
  [10, 0.7],
  [15, 0.8],
  [40, 0.95],
  [500, 0.99],
];

// x = max combo percent
const COMBO_TABLE: Table = [
  [0, 0],
  [5, 0.2],
  [10, 0.45],
  [20, 0.65],
  [40, 0.85],
  [99.9, 0.95],
  [100, 1],
];

// x = miss percent
const MISS_TABLE: Table = [
  [0, 1],
  [0.5, 0.9],
  [1, 0.8],
  [2.5, 0.6],
  [5, 0.4],
  [10, 0.2],
  [25, 0],
];

// Piecewise-linear over a sorted [x, y] table, clamped outside it
function interpolate(table: Table, x: number): number {
  if (x <= table[0][0]) return table[0][1];
  const last = table[table.length - 1];
  if (x >= last[0]) return last[1];

  for (let i = 0; i < table.length - 1; i++) {
    const [x0, y0] = table[i];
    const [x1, y1] = table[i + 1];
    if (x >= x0 && x <= x1) {
      const t = (x - x0) / (x1 - x0);
      return y0 + t * (y1 - y0);
    }
  }
  return last[1];
}

interface ScoreV2Input {
  perfect?: number;
  good?: number;
  ok?: number;
  miss?: number;
  caught?: number;
  catch_miss?: number;
  maxCombo?: number;
  totalNotes?: number;
}

// ScoreV2 in [0, 1], where totalNotes is the map's total judgments
export function computeScoreV2({
  perfect = 0, good = 0, ok = 0, miss = 0, caught = 0, catch_miss = 0, maxCombo = 0,
  totalNotes = 0
}: ScoreV2Input): number {
  const perfectTotal = perfect + caught;
  const missTotal = miss + catch_miss;

  const accDenom = good + 2 * ok + 0.05 * missTotal;
  const accFactor = accDenom === 0
    ? (perfectTotal > 0 ? 1 : 0) // An Infinity ratio only if something was hit, and 0 when nothing was
    : interpolate(ACC_TABLE, perfectTotal / accDenom);

  const comboPct = totalNotes > 0 ? (maxCombo / totalNotes) * 100 : 0;
  const comboFactor = interpolate(COMBO_TABLE, comboPct);

  const missPct = totalNotes > 0 ? (missTotal / totalNotes) * 100 : 0;
  const missFactor = interpolate(MISS_TABLE, missPct);

  return (
    (ACC_WEIGHT * accFactor + COMBO_WEIGHT * comboFactor + MISS_WEIGHT * missFactor) /
    WEIGHT_SUM
  );
}

// Scaled to 1,000,000
export function scoreV2ToDisplay(value: number): string {
  return Math.round(value * 1_000_000).toLocaleString();
}

// The parts of the scoring state live ScoreV2 reads, whose counts may be partial
export interface ScoreCounts {
  judgmentCounts?: Partial<Record<string, number>>;
  maxCombo?: number;
}

// Live ScoreV2 uses the whole map's total and scales by progress, so it only ever goes up
export function computeLiveScoreV2(scoringState: ScoreCounts | null | undefined, expectedTotalJudgments: number | null | undefined): number {
  if (!scoringState || !expectedTotalJudgments || expectedTotalJudgments <= 0) {
    return 0;
  }

  const counts = scoringState.judgmentCounts || {};
  const judgmentsSoFar = Object.values(counts).reduce<number>((sum, c) => sum + (c || 0), 0);
  const base = computeScoreV2({ ...counts, maxCombo: scoringState.maxCombo, totalNotes: expectedTotalJudgments });
  return base * (judgmentsSoFar / expectedTotalJudgments);
}
