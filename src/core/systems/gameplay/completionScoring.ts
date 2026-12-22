// Scoring for typing sections and bursts, judged on how much got finished rather than timing

import { addJudgment, JUDGMENT_TYPES, type ScoringState } from './scoringSystem';
import type { Judgment } from '../../../../shared/types';
import type { TypingState } from './typingSystem';
import type { GameplayBurst } from './burstTracker';

interface TypingCompletionResult {
  judgment: Judgment;
  scoreGained: number;
  combo: number;
  // From 0 to 100
  completionProgress: number;
}

interface TypingScoringResult {
  newState: ScoringState;
  hitResult: TypingCompletionResult | null;
}

export const completionJudgment = (progress: number): Judgment => {
  if (progress >= 1) return JUDGMENT_TYPES.PERFECT;
  if (progress >= 0.75) return JUDGMENT_TYPES.GOOD;
  if (progress >= 0.5) return JUDGMENT_TYPES.OK;
  return JUDGMENT_TYPES.MISS;
};

const scoreTyping = (scoringState: ScoringState, typingState: TypingState, judgment: Judgment, progress: number): TypingScoringResult => {
  const newState = addJudgment(scoringState, judgment, { time: typingState.startTime });
  return {
    newState,
    hitResult: {
      judgment,
      scoreGained: newState.score - scoringState.score,
      combo: newState.combo,
      completionProgress: progress * 100,
    },
  };
};

export const processTypingCompletion = (
  scoringState: ScoringState, typingState: TypingState | null | undefined
): TypingScoringResult => {
  if (!typingState || typingState.isMissed) return { newState: scoringState, hitResult: null };
  const progress = typingState.currentIndex / typingState.targetText.length;
  return scoreTyping(scoringState, typingState, completionJudgment(progress), progress);
};

export const processTypingMiss = (
  scoringState: ScoringState, typingState: TypingState | null | undefined
): TypingScoringResult => {
  if (!typingState || typingState.isComplete || typingState.isMissed) return { newState: scoringState, hitResult: null };
  const progress = typingState.currentIndex / typingState.targetText.length;
  // Unfinished, so never a Perfect
  return scoreTyping(scoringState, typingState, completionJudgment(Math.min(progress, 0.99)), progress);
};

// One judgment like a note but with no timing error, since its presses aren't timed
export const processBurst = (
  scoringState: ScoringState, burst: Pick<GameplayBurst, 'startTime'>, judgment: Judgment
): ScoringState => addJudgment(scoringState, judgment, { time: burst.startTime });
