// One keystroke in an active typing section, shared by live input and replays, so no replay-only copy

import { processTypingInput, processTypingBackspace } from './typingSystem';
import { processTypingCompletion } from './completionScoring';
import { applyTypingHealth, type InstantFailMods } from './engineHealth';
import type { EngineRef } from './engineState';
import type { JudgmentFx } from './judgmentFx';
import type { TypingState } from './typingSystem';

const isActive = (typingState: TypingState | null): typingState is TypingState =>
  !!typingState && !typingState.isComplete && !typingState.isMissed;

// True when the key was typing, so it can't also be judged as a note press
// `rate` is the play's rate because WPM is measured in real-world time
export function typeIntoSection(engineRef: EngineRef, char: string | null | undefined, {
  now, rate, ignoreIncorrect = false, fx, modsManager, replay = false,
}: {
  now: number;
  rate: number;
  ignoreIncorrect?: boolean;
  fx: Pick<JudgmentFx, 'addJudgmentPopup' | 'typingSound'>;
  modsManager: InstantFailMods;
  replay?: boolean;
}): boolean {
  const state = engineRef.current.state;
  if (!isActive(state.activeTypingState) || !char) return false;

  // Backspace edits the section but still gets through to the rest of gameplay
  const lower = char.toLowerCase();
  if (lower === 'backspace' || lower === 'delete') {
    state.activeTypingState = processTypingBackspace(state.activeTypingState);
    return false;
  }

  if (char.length !== 1) return false;

  const { typingState, result } = processTypingInput(state.activeTypingState, char, { ignoreIncorrect });
  state.activeTypingState = typingState;
  if (!result) return true;

  const { type, isComplete } = result;
  // Blocked behind an unfixed wrong character, but still typing, not a note press
  if (type === 'blocked') return true;
  if (type === 'correct') fx.typingSound('typesound');
  if (!isComplete) return true;

  const completion = processTypingCompletion(state.scoringState, typingState);
  // The scoring system turns down a section it's already settled
  if (!completion.hitResult) return true;
  state.scoringState = completion.newState;

  // Gross WPM: every character entered, wrong ones included, over real-world time
  const realTimeElapsed = (now - typingState.startTime) / rate;
  const words = typingState.keystrokes / 5;
  const { judgment, scoreGained, combo, completionProgress } = completion.hitResult;
  fx.addJudgmentPopup(judgment, 0, 'typing', 'complete', {
    wpm: Math.round(words / (realTimeElapsed / 60)),
    words,
    timeElapsed: realTimeElapsed,
    completionProgress: completionProgress.toFixed(1),
    scoreGained,
    combo,
  });

  if (completionProgress >= 90) fx.typingSound('correctsound');
  applyTypingHealth(engineRef, modsManager, judgment, { replay });
  return true;
}
