import { useCallback } from 'react';
import settingsManager from "../../../core/managers/settingsManager";
import { holdLoopManager } from "../../../core/managers/holdLoopManager";
import { UNBOUND } from "../../../lib/utils/keybindLabel";
import type { Dispatch, SetStateAction } from 'react';
import type { EngineRef, EngineTime } from '../../../core/systems/gameplay/engineState';
import type { GameplaySession } from '../../../core/services/gameplaySession';
import type { CustomKeysConfig } from '../../../core/systems/gameplay/mapDerivedData';

export interface UseGameControlsOptions {
  gameState: Pick<EngineTime, 'isPlaying'>;
  showPauseMenu: boolean;
  showScoreScreen: boolean;
  showFailMenu: boolean;
  testMode: boolean;
  engineRef: EngineRef;
  pauseGame: () => void;
  handleResume: (playSound?: boolean) => void;
  handleRetry: (playSound?: boolean) => void;
  handleBackToMenu: (playSound?: boolean) => void;
  handleSkipIntro: () => void;
  pauseMenuIndex: number;
  setPauseMenuIndex: Dispatch<SetStateAction<number>>;
  setFailAnimation: (value: number) => void;
  setShowPauseTooltip: (show: boolean) => void;
  setPauseTooltipTriggered: (triggered: boolean) => void;
  customKeysConfig: CustomKeysConfig | null | undefined;
  session: Pick<GameplaySession, 'canRetry' | 'canPause' | 'onShowResults'>;
}

// Returns whether the key was handled
type HandleGameControls = (event: KeyboardEvent) => boolean;

// The game's menu keys: pause/resume, retry, skip intro, and the fail and score screens
export function useGameControls({
  gameState, showPauseMenu, showScoreScreen, showFailMenu, testMode, engineRef,
  pauseGame, handleResume, handleRetry, handleBackToMenu,
  handleSkipIntro, pauseMenuIndex, setPauseMenuIndex, setFailAnimation,
  setShowPauseTooltip, setPauseTooltipTriggered, customKeysConfig, session
}: UseGameControlsOptions): HandleGameControls {
  const handleGameControls = useCallback((event: KeyboardEvent) => {
    // The engine's phase, not React's, because it changes straight away (runPhase.ts)
    const phase = engineRef.current.phase;
    const escapeKey = settingsManager.get('keybinds.escape');
    const isEscapeKey = event.key === escapeKey;
    const isRetryKey = event.key === settingsManager.get('keybinds.retry');
    const isSelectKey = event.key === settingsManager.get('keybinds.select');

    if (showPauseMenu && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      const direction = event.key === 'ArrowUp' ? -1 : 1;
      setPauseMenuIndex((prev) => (prev + direction + 3) % 3);
      return true;
    }

    if (isSelectKey && showPauseMenu) {
      event.preventDefault();
      [handleResume, handleRetry, handleBackToMenu][pauseMenuIndex]?.(false);
      return true;
    }

    // The reminder when you press the wrong pause key (none if pause isn't bound)
    if (event.key === 'Escape' && escapeKey !== 'Escape' && escapeKey !== UNBOUND && !showPauseMenu && gameState.isPlaying) {
      if (engineRef.current.timers.pauseTooltipTimeoutId) {
        clearTimeout(engineRef.current.timers.pauseTooltipTimeoutId);
      }

      setShowPauseTooltip(true);
      setPauseTooltipTriggered(true);

      engineRef.current.timers.pauseTooltipTimeoutId = setTimeout(() => {
        setPauseTooltipTriggered(false);
        engineRef.current.timers.pauseTooltipTimeoutId = null;
      }, 5000);

      return true;
    }

    if (isRetryKey && session.canRetry && (gameState.isPlaying || showScoreScreen || showFailMenu || showPauseMenu)) {
      event.preventDefault();
      handleRetry(false);
      return true;
    }

    // Where the score screen's button goes: in multiplayer, that's the room's results
    const leaveResults = () => {
      event.preventDefault();
      if (session.onShowResults) session.onShowResults();
      else handleBackToMenu(false);
      return true;
    };

    // Not during the fail transition ('failing'), only once the menu is up
    if (isEscapeKey && phase === 'failed') {
      engineRef.current.state.health = 100;
      setFailAnimation(0);
      return leaveResults();
    }

    if (isEscapeKey && phase === 'results') return leaveResults();

    if (isEscapeKey && session.canPause) {
      event.preventDefault();

      // Still loading, the first time or after a retry, so Escape leaves
      // Quitting resets the run, which also cancels a retry's pending restart
      if (phase === 'loading' || phase === 'retrying') {
        handleBackToMenu(false);
      } else if (phase === 'playing') {
        holdLoopManager.stopAllLoops();

        // Held keys stay held while paused, and a key let go in the menu is judged on resume
        // This matches the replay, which has no pauses (see pausedReleases)
        pauseGame();
      } else if (phase === 'paused') {
        handleResume(false);
      }
      // During the fail transition and the fail menu, nothing happens
      return true;
    }

    if (event.key === ' ' && !engineRef.current.state.freeTyping.active && engineRef.current.state.skipIntroState.isBreakActive && engineRef.current.state.skipIntroState.shouldShowSkip) {
      event.preventDefault();
      event.stopPropagation();
      handleSkipIntro();
      return true;
    }

    // In test mode, block space unless it's a custom note key or a typing section is active
    if (testMode && event.key === ' ') {
      if (customKeysConfig?.customKeysEnabled && customKeysConfig.spacebarEnabled) return false;

      if (engineRef.current.state.activeTypingState?.section) return false;

      event.preventDefault();
      event.stopPropagation();
      return true;
    }

    return false;
  }, [
    gameState.isPlaying, showPauseMenu, pauseMenuIndex, showScoreScreen, showFailMenu, testMode, engineRef,
    pauseGame, handleResume, handleRetry, handleBackToMenu, handleSkipIntro, setPauseMenuIndex,
    setFailAnimation, setShowPauseTooltip, setPauseTooltipTriggered, customKeysConfig, session,
  ]);

  return handleGameControls;
}
