import { audioManager } from '../managers/audioManager';
import type { EngineRef } from '../systems/gameplay/engineState';

// Seeks to the skip point and fades the skip UI out
export function handleSkipIntro(engineRef: EngineRef): void {
  if (!engineRef.current.state.skipIntroState.shouldShowSkip ||
      !engineRef.current.state.skipIntroState.isBreakActive ||
      engineRef.current.flags.skipAttempt) {
    return;
  }

  engineRef.current.flags.skipAttempt = true;

  audioManager.seekTo(engineRef.current.state.skipIntroState.skipTarget);

  engineRef.current.state.skipIntroState = {
    ...engineRef.current.state.skipIntroState,
    animationState: 'animating-out',
    skipFadeStart: Date.now()
  };

  setTimeout(() => {
    engineRef.current.state.skipIntroState = {
      ...engineRef.current.state.skipIntroState,
      isBreakActive: false,
      animationState: 'hidden'
    };

    setTimeout(() => {
      engineRef.current.flags.skipAttempt = false;
    }, 100);
  }, 200);
}
