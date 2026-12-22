import { useCallback, useMemo } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import settingsManager from "../../core/managers/settingsManager";
import type { EngineRef } from '../../core/systems/gameplay/engineState';

interface UseGameTimingResult {
  INITIAL_DELAY: number;
  getUnifiedGameTime: () => number;
  getVisualGameTime: () => number;
  getElapsedTime: () => number;
}

// One continuous timeline: negative through the ready period, then the audio time
export function useGameTiming({ retryCount, engineRef }: { retryCount: number; engineRef: EngineRef }): UseGameTimingResult {
  const INITIAL_DELAY = useMemo(
    () => settingsManager.get('game', retryCount > 0 ? 'retryDelay' : 'initialDelay'), [retryCount]);

  // audioManager supports negative time during the countdown and handles the rate during
  // the scheduled period (NC/DC), so the visual clock reads it too
  const getUnifiedGameTime = useCallback(() => audioManager.getCurrentTime(), []);

  // The time since mount, including the countdown
  const getElapsedTime = useCallback(() => {
    if (engineRef.current.state.time.pauseStartTime) {
      return engineRef.current.state.elapsedTime;
    }
    return audioManager.getCurrentTime() + INITIAL_DELAY;
  }, [INITIAL_DELAY, engineRef]);

  return { INITIAL_DELAY, getUnifiedGameTime, getVisualGameTime: getUnifiedGameTime, getElapsedTime };
}
