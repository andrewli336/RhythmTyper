// A play's grade with its colour, and the summary every score view reads

import { GRADE_COLORS } from '../../../constants/uiConstants';
import { calculateGrade } from '../../../../shared/scoring/grades';
import { computeScoreV2, type ScoreCounts } from './scoreV2';
import type { Grade } from '../../../../shared/types';
import type { JudgmentHistoryEntry } from '../gameplay/scoringSystem';

export interface Rank {
  rank: Grade;
  color: string;
}

// The parts of the scoring state a summary reads (ScoringState, or part of one)
interface SummarizedState extends ScoreCounts {
  score: number;
  accuracy?: number;
  hitErrors?: number[];
  judgmentHistory?: JudgmentHistoryEntry[];
}

interface ScoreSummary {
  score: number;
  accuracy: number;
  maxCombo: number;
  rank: Rank;
  isFullCombo: boolean;
  totalJudgments: number;
  scoreV2: number;
  judgmentCounts: Partial<Record<string, number>>;
}

export interface ScoreData extends ScoreSummary {
  hitErrors: number[];
  judgmentHistory: JudgmentHistoryEntry[];
}

// The shared grade plus its colour
export const calculateRank = (accuracy: number, judgments: { miss?: unknown } | null = null): Rank => {
  const grade = calculateGrade(accuracy, judgments);
  return { rank: grade, color: GRADE_COLORS[grade] };
};

// The one place for the multiplied score, rank, FC and ScoreV2, so every reader agrees
export const summarizeScore = (scoringState: SummarizedState, scoreMultiplier = 1.0): ScoreSummary => {
  const judgmentCounts = scoringState.judgmentCounts || {};
  const maxCombo = scoringState.maxCombo || 0;
  const accuracy = scoringState.accuracy || 0;
  const totalJudgments = Object.values(judgmentCounts).reduce<number>((sum, c) => sum + (c || 0), 0);
  return {
    score: Math.round(scoringState.score * scoreMultiplier),
    accuracy,
    maxCombo,
    rank: calculateRank(accuracy, judgmentCounts),
    isFullCombo: (judgmentCounts.miss ?? 0) === 0 && (judgmentCounts.catch_miss ?? 0) === 0,
    totalJudgments,
    scoreV2: computeScoreV2({ ...judgmentCounts, maxCombo, totalNotes: totalJudgments }),
    judgmentCounts,
  };
};

// Built from the engine state, not buildScoreResult's result, because replays never build one
export const getScoreData = (scoringState: SummarizedState, scoreMultiplier = 1.0): ScoreData => ({
  ...summarizeScore(scoringState, scoreMultiplier),
  hitErrors: scoringState.hitErrors || [],
  judgmentHistory: scoringState.judgmentHistory || [],
});
