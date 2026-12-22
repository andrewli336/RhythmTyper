// Per-frame state for the break and skip-intro overlays, for display only
// Times are on the judgment clock, in audio seconds

import { isBreakAtRate, type Break } from './breakCalculations';
import type { EngineRunState } from './engineState';

export interface BreakSectionState {
  currentBreak: Break | null;
  animationState: 'hidden' | 'animating-in' | 'visible' | 'animating-out';
  // The wall-clock ms when the current fade started
  fadeStart: number;
}

const BREAK_FADE_MS = 500;

// `nativeRate` (the play's own rate) decides which breaks exist, and `playbackRate` is the live rate
export function advanceBreakSection(
  state: Pick<EngineRunState, 'allBreaks' | 'breakSectionState'>,
  { adjustedTime, playbackRate, nativeRate, now }: { adjustedTime: number; playbackRate: number; nativeRate: number; now: number }
): void {
  // Scaled to audio time, so a break isn't detected again after it fades out
  const detectionWindow = 1.0 * playbackRate;
  const currentBreak = state.allBreaks.find(
    brk => adjustedTime >= brk.startTime && adjustedTime < brk.endTime + detectionWindow
      && isBreakAtRate(brk, nativeRate)
  );
  const shown = state.breakSectionState;

  if (currentBreak && !shown.currentBreak) {
    state.breakSectionState = {
      currentBreak: currentBreak,
      animationState: 'animating-in',
      fadeStart: now
    };
  }
  else if (shown.currentBreak &&
           shown.animationState === 'animating-in' &&
           shown.fadeStart > 0 &&
           now - shown.fadeStart >= BREAK_FADE_MS) {
    state.breakSectionState = {
      ...shown,
      animationState: 'visible'
    };
  }
  // Fade out over 0.5s of real time once the break ends
  else if (shown.currentBreak &&
           shown.animationState === 'visible') {
    const fadeOutDelay = 0.5 * playbackRate;
    const fadeOutTime = shown.currentBreak.endTime + fadeOutDelay;
    if (adjustedTime >= fadeOutTime) {
      state.breakSectionState = {
        ...shown,
        animationState: 'animating-out',
        fadeStart: now
      };
    }
  }
  else if (shown.currentBreak &&
           shown.animationState === 'animating-out' &&
           shown.fadeStart > 0 &&
           now - shown.fadeStart >= BREAK_FADE_MS) {
    state.breakSectionState = {
      currentBreak: null,
      animationState: 'hidden',
      fadeStart: 0
    };
  }
}

export function advanceSkipIntro(state: Pick<EngineRunState, 'skipIntroState'>, adjustedTime: number): void {
  const { skipTarget, animationState } = state.skipIntroState;

  const progress = Math.min(adjustedTime / skipTarget, 1);

  if (progress >= 0.9 && animationState === 'visible') {
    state.skipIntroState = {
      ...state.skipIntroState,
      animationState: 'animating-out'
    };
  }

  // A manual skip (skipFadeStart > 0) finishes on its own
  else if (progress >= 1 && animationState === 'animating-out' && state.skipIntroState.skipFadeStart === 0) {
    state.skipIntroState = {
      ...state.skipIntroState,
      isBreakActive: false,
      animationState: 'hidden'
    };
  }

  else if (animationState === 'animating-in' && progress > 0.05) {
    state.skipIntroState = {
      ...state.skipIntroState,
      animationState: 'visible'
    };
  }
}
