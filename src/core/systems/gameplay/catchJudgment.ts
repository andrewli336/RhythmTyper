import { addJudgment, type ScoringState } from './scoringSystem';

// `at` is the END time for a hold's end, and `comboBefore` decides the combo break sound
export function applyCatchJudgment(
  state: ScoringState, { isKeyHeld, at, key }: { isKeyHeld: boolean; at: number; key: string }
): { judgment: 'caught' | 'catch_miss'; comboBefore: number; state: ScoringState } {
  const judgment = isKeyHeld ? 'caught' : 'catch_miss';
  return { judgment, comboBefore: state.combo, state: addJudgment(state, judgment, { time: at, key }) };
}
