// The run's UI flow state: its phase (which menu is showing), the menus' animations,
// and the submission status

import { useState, useEffect, useMemo, useCallback } from 'react';
import { animateValue } from '../../lib/utils/ui/animateValue';
import { SCORE_SCREEN_ENTRANCE_MS } from '../../core/rendering/scoreScreenBackground';
import { advancePhase, isStarted, showsPauseMenu, showsFailMenu, showsScoreScreen } from '../../core/play/runPhase';
import type { Dispatch, SetStateAction } from 'react';
import type { EngineRef, RunPhase } from '../../core/systems/gameplay/engineState';
import type { RunEvent, SendRunEvent } from '../../core/play/runPhase';
import type { ResultAction } from '../../ui/features/gameplay/resultButtonsLayout';

// The flow setters that a retry resets (retryHandler)
interface FlowRetrySetters {
  setScoreScreenAnimation: Dispatch<SetStateAction<number>>;
  setFailAnimation: Dispatch<SetStateAction<number>>;
  resetSubmission: () => void;
}

export interface UseGameplayFlowResult {
  phase: RunPhase;
  send: SendRunEvent;
  started: boolean;
  showPauseMenu: boolean;
  showFailMenu: boolean;
  showScoreScreen: boolean;
  // null means it's still calculating, and -1 means it failed
  serverPP: number | null;
  setServerPP: Dispatch<SetStateAction<number | null>>;
  ppSubmissionStarted: boolean;
  setPPSubmissionStarted: Dispatch<SetStateAction<boolean>>;
  failAnimation: number;
  setFailAnimation: Dispatch<SetStateAction<number>>;
  hoveredFailButton: ResultAction | null;
  setHoveredFailButton: Dispatch<SetStateAction<ResultAction | null>>;
  hoveredScoreButton: ResultAction | null;
  setHoveredScoreButton: Dispatch<SetStateAction<ResultAction | null>>;
  scoreScreenAnimation: number;
  setScoreScreenAnimation: Dispatch<SetStateAction<number>>;
  pauseMenuIndex: number;
  setPauseMenuIndex: Dispatch<SetStateAction<number>>;
  showPauseTooltip: boolean;
  setShowPauseTooltip: Dispatch<SetStateAction<boolean>>;
  pauseTooltipTriggered: boolean;
  setPauseTooltipTriggered: Dispatch<SetStateAction<boolean>>;
  resetFail: () => void;
  resetSubmission: () => void;
  retrySetters: FlowRetrySetters;
}

// Falls back to "PP Failed" after a while, because "Calculating..." is where it starts
// Anything that stops setServerPP from running would otherwise leave it stuck there
const PP_DISPLAY_WATCHDOG_MS = 15000;

export function useGameplayFlow({ engineRef }: { engineRef: EngineRef }): UseGameplayFlowResult {
  const [serverPP, setServerPP] = useState<number | null>(null);
  const [ppSubmissionStarted, setPPSubmissionStarted] = useState(false);

  useEffect(() => {
    engineRef.current.state.serverPP = serverPP;
  }, [engineRef, serverPP]);

  // The engine's copy, which the frame loop and input handlers read, changes straight away,
  // while React's arrives a render later
  const [phase, setPhase] = useState<RunPhase>(() => engineRef.current.phase);
  const send = useCallback((event: RunEvent) => {
    const engine = engineRef.current;
    if (!advancePhase(engine, event)) return false;
    setPhase(engine.phase);
    return true;
  }, [engineRef]);
  const showPauseMenu = showsPauseMenu(phase);
  const showFailMenu = showsFailMenu(phase);
  const showScoreScreen = showsScoreScreen(phase);

  const [failAnimation, setFailAnimation] = useState(0);
  const [hoveredFailButton, setHoveredFailButton] = useState<ResultAction | null>(null);
  const [hoveredScoreButton, setHoveredScoreButton] = useState<ResultAction | null>(null);
  const [scoreScreenAnimation, setScoreScreenAnimation] = useState(0);

  // See PP_DISPLAY_WATCHDOG_MS
  useEffect(() => {
    if (!showScoreScreen || serverPP !== null) return;
    const timeoutId = setTimeout(
      // Check again, so we never replace a PP that arrived while the timer was waiting
      () => setServerPP(current => (current === null ? -1 : current)),
      PP_DISPLAY_WATCHDOG_MS
    );
    return () => clearTimeout(timeoutId);
  }, [showScoreScreen, serverPP]);

  const [pauseMenuIndex, setPauseMenuIndex] = useState(0);

  const [showPauseTooltip, setShowPauseTooltip] = useState(false);
  const [pauseTooltipTriggered, setPauseTooltipTriggered] = useState(false);

  useEffect(() => {
    if (!showScoreScreen) return;

    setScoreScreenAnimation(0);
    return animateValue({ duration: SCORE_SCREEN_ENTRANCE_MS, onStep: setScoreScreenAnimation });
  }, [showScoreScreen]);

  // Runs once for the component's whole life, so submission results that arrive late
  // don't get dropped when the score screen shows
  useEffect(() => {
    const engine = engineRef.current;
    engine.flags.isMounted = true;
    return () => {
      engine.flags.isMounted = false;
    };
  }, [engineRef]);

  // Leaving the fail menu, so the health bar gets drawn full again behind it
  const resetFail = useCallback(() => {
    engineRef.current.state.health = 100;
    setFailAnimation(0);
  }, [engineRef]);

  // A retry doesn't remount GameplayRenderer, so clear the display by hand
  // Submitting itself is keyed on the attempt id
  const resetSubmission = useCallback(() => {
    setServerPP(null);
    setPPSubmissionStarted(false);
  }, []);

  const retrySetters = useMemo(() => ({
    setScoreScreenAnimation, setFailAnimation, resetSubmission
  }), [resetSubmission]);

  return {
    phase, send,
    started: isStarted(phase),
    showPauseMenu, showFailMenu, showScoreScreen,
    serverPP, setServerPP,
    ppSubmissionStarted, setPPSubmissionStarted,
    failAnimation, setFailAnimation,
    hoveredFailButton, setHoveredFailButton,
    hoveredScoreButton, setHoveredScoreButton,
    scoreScreenAnimation, setScoreScreenAnimation,
    pauseMenuIndex, setPauseMenuIndex,
    showPauseTooltip, setShowPauseTooltip,
    pauseTooltipTriggered, setPauseTooltipTriggered,
    resetFail,
    resetSubmission,
    retrySetters
  };
}
