// Clears what an attempt leaves on the engine, since the engine outlives a retry
// It also runs on quit, so nothing from the attempt fires after the player has left

import { holdLoopManager } from '../managers/holdLoopManager';
import { stopApplauseSound } from '../managers/skinAudio';
import { createInitialScoringState } from '../systems/gameplay/scoringSystem';
import { initialAttemptDisplay, type Engine, type EngineTimers } from '../systems/gameplay/engineState';

const TIMEOUTS = ['retryTimeoutId', 'failMenuTimeoutId', 'typingClearTimeoutId'] as const;

function clearRunTimers(timers: EngineTimers): void {
  for (const name of TIMEOUTS) {
    if (timers[name]) {
      clearTimeout(timers[name] as ReturnType<typeof setTimeout>);
      timers[name] = null;
    }
  }
}

export function resetRun(engine: Engine): void {
  const { state, flags } = engine;
  clearRunTimers(engine.timers);
  holdLoopManager.stopAllLoops();
  stopApplauseSound();

  state.pressedKeys.clear();
  state.pausedReleases.clear();
  state.lastResumedAt = null;

  state.scoringState = createInitialScoringState();
  state.noteManager.reset();
  state.judgmentPopups = [];
  state.glowHitEffects = [];
  state.particles = [];

  state.currentTypingSectionId = null;
  state.activeTypingState = null;
  Object.assign(state, initialAttemptDisplay());

  state.health = 100;
  // Otherwise reaching 0 HP on an earlier attempt would fail the next one
  // Under No Fail that would give 0pp and submit the play as failed
  state.everFailed = false;
  flags.failPending = false;

  flags.skipAttempt = false;

  // Startup runs again on the next attempt
  flags.initialized = false;
}
