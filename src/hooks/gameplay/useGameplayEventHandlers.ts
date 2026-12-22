import { useEffect } from 'react';
import { getSkipIntroButtonRect } from "../../core/rendering/positionUtils";
import { getMouseGameCoordinates } from "../../core/rendering/simpleCanvasSetup";
import { isInsideElement } from "../../core/rendering/canvasUtility";
import { useVisibilityOwner } from "../audio/useVisibilityOwner";
import { requestFullscreen, exitFullscreen } from "../../lib/utils/ui/fullscreen";
import type { RefObject } from 'react';
import type { EngineRef, EngineTime } from '../../core/systems/gameplay/engineState';
import type { GameplaySession } from '../../core/services/gameplaySession';

interface UseGameplayEventHandlersOptions {
  gameState: Pick<EngineTime, 'isPlaying'>;
  showPauseMenu: boolean;
  showFailMenu: boolean;
  showScoreScreen: boolean;
  pauseGame: () => void;
  handleSkipIntro: () => void;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  engineRef: EngineRef;
  fullscreenKeybind: string;
  session: Pick<GameplaySession, 'canPause'>;
}

// Auto-pause when the tab is hidden, the fullscreen keybind, and skip-intro clicks
export function useGameplayEventHandlers({
  gameState, showPauseMenu, showFailMenu, showScoreScreen, pauseGame, handleSkipIntro,
  canvasRef, engineRef, fullscreenKeybind, session
}: UseGameplayEventHandlersOptions): void {
  // Claimed even when it can't pause, so whatever is mounted underneath (the editor
  // during test-play) doesn't react
  useVisibilityOwner('gameplay', (hidden) => {
    if (hidden && session.canPause && gameState.isPlaying && !showPauseMenu && !showFailMenu && !showScoreScreen) {
      pauseGame();
    }
  });

  useEffect(() => {
    const engine = engineRef.current;
    return () => {
      if (engine.timers.pauseTooltipTimeoutId) {
        clearTimeout(engine.timers.pauseTooltipTimeoutId);
      }
    };
  }, [engineRef]);

  useEffect(() => {
    if (!showPauseMenu) return;

    const handleFullscreenToggle = async (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === fullscreenKeybind.toLowerCase()) {
        event.preventDefault();

        try {
          await (document.fullscreenElement ? exitFullscreen() : requestFullscreen());
        } catch {
          // The browser said no, so the key does nothing
        }
      }
    };

    document.addEventListener('keydown', handleFullscreenToggle);
    return () => document.removeEventListener('keydown', handleFullscreenToggle);
  }, [showPauseMenu, fullscreenKeybind]);

  // pointerup, not click, because touchscreen mode's preventDefault() blocks click events
  useEffect(() => {
    const handlePointerUp = (event: PointerEvent) => {
      // Read inside the handler, since the break can become active after the effect runs
      const skipIntroState = engineRef.current.state.skipIntroState;
      if (!skipIntroState.isBreakActive || !skipIntroState.shouldShowSkip) return;

      const canvas = canvasRef.current;
      if (!canvas) return;

      const { mouseX, mouseY } = getMouseGameCoordinates(event, canvas);
      if (isInsideElement({ x: mouseX, y: mouseY }, getSkipIntroButtonRect())) handleSkipIntro();
    };

    const canvas = canvasRef.current;
    if (canvas) {
      canvas.addEventListener('pointerup', handlePointerUp);
      return () => canvas.removeEventListener('pointerup', handlePointerUp);
    }
  }, [handleSkipIntro, engineRef, canvasRef]);
}
