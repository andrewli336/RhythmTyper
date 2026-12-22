// The typing section state machine, run every frame live, in replays and headless
// It changes the scoring state, so keep it out of anything that draws

import { applyTypingHealth } from './engineHealth';
import { findActiveTypingSection } from '../notes/typingSectionTiming';
import { createTypingState, getCharacterStates } from './typingSystem';
import { processTypingMiss } from './completionScoring';
import { dismissFreeTyping } from './freeTypingHelpers';
import type { MapTypingSection } from '../../../types/notes';
import type { EngineRef } from './engineState';
import type { InstantFailMods } from './engineHealth';
import type { JudgmentFx } from './judgmentFx';
import type { TypingState } from './typingSystem';

// Real timers when live, song-time timers when headless
export interface TypingTimers {
  set(fn: () => void, ms: number): ReturnType<typeof setTimeout> | number;
  clear(id: ReturnType<typeof setTimeout> | number): void;
}

interface SettleOptions {
  modsManager: InstantFailMods;
  addJudgmentPopup: JudgmentFx['addJudgmentPopup'];
  replay?: boolean;
}

// How long an ended section's state stays for its fade-out
const TYPING_CLEAR_DELAY_MS = 500;

// A key exactly on a section's start isn't typed into it but one exactly on its end is,
// matching how replays judge it
export const typingTimeBefore = (judgedAt: number): number => judgedAt - 1e-6;

// Rounded to whole ms like keystroke stamps, then nudged earlier, so a frame never opens or
// closes a section that a later key wouldn't see
// Read raw, live play and replays would disagree
export const typingTimeAtFrame = (judgmentSec: number): number => typingTimeBefore(Math.round(judgmentSec * 1000) / 1000);

const REAL_TIMERS: TypingTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (id) => clearTimeout(id),
};

// A section that closed unfinished scores as a timeout with partial credit
function settleUnfinished(engineRef: EngineRef, typingState: TypingState, { modsManager, addJudgmentPopup, replay }: SettleOptions): void {
  const missResult = processTypingMiss(engineRef.current.state.scoringState, typingState);
  if (!missResult.hitResult) return;
  engineRef.current.state.scoringState = missResult.newState;
  const { judgment, completionProgress } = missResult.hitResult;
  applyTypingHealth(engineRef, modsManager, judgment, { replay });
  addJudgmentPopup(judgment, 0, 'typing', 'timeout', {
    completionProgress: completionProgress.toFixed(1),
    partialProgress: completionProgress.toFixed(1)
  });
}

export function advanceTypingSections(engineRef: EngineRef, {
  typingSections, currentTime, isTouchscreen, modsManager, addJudgmentPopup, replay = false, timers = REAL_TIMERS,
}: SettleOptions & {
  typingSections: readonly MapTypingSection[];
  currentTime: number;
  isTouchscreen: boolean;
  timers?: TypingTimers;
}): void {
  const state = engineRef.current.state;
  const engineTimers = engineRef.current.timers;
  // The judgment clock, not the visual one, since this decides keystrokes and the forced miss
  const activeSection = findActiveTypingSection(typingSections, currentTime);

  if (activeSection && state.freeTyping.active) {
    dismissFreeTyping(state.freeTyping);
  }

  if (activeSection && state.currentTypingSectionId !== activeSection.id) {
    if (engineTimers.typingClearTimeoutId) {
      timers.clear(engineTimers.typingClearTimeoutId);
      engineTimers.typingClearTimeoutId = null;
    }

    const prevTypingState = state.activeTypingState;
    if (prevTypingState && !prevTypingState.isComplete && !prevTypingState.isMissed) {
      settleUnfinished(engineRef, prevTypingState, { modsManager, addJudgmentPopup, replay });
    }

    state.activeTypingState = createTypingState(activeSection, { convertForTouchscreen: isTouchscreen });
    state.currentTypingSectionId = activeSection.id;
  } else if (!activeSection && state.activeTypingState) {
    if (!state.activeTypingState.isComplete && !state.activeTypingState.isMissed) {
      const typingState = state.activeTypingState;
      settleUnfinished(engineRef, typingState, { modsManager, addJudgmentPopup, replay });

      // Set directly, since the end was found on offset-adjusted time and the raw time would disagree
      state.activeTypingState = { ...typingState, isMissed: true };
      state.fadingTypingState = {
        section: typingState.section,
        characterStates: getCharacterStates(typingState)
      };
    }

    if (!engineTimers.typingClearTimeoutId) {
      // Always overwrite, since the previous section's state might still be here
      const activeState = state.activeTypingState;
      if (activeState) {
        state.fadingTypingState = {
          section: activeState.section,
          characterStates: getCharacterStates(activeState)
        };
      }

      engineTimers.typingClearTimeoutId = timers.set(() => {
        engineRef.current.state.activeTypingState = null;
        engineRef.current.state.currentTypingSectionId = null;
        engineRef.current.timers.typingClearTimeoutId = null;
      }, TYPING_CLEAR_DELAY_MS);
    }
  }
}
