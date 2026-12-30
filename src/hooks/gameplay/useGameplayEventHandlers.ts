import { useEffect } from 'react';
import { getSkipIntroButtonRect } from "../../core/rendering/positionUtils";
import { getMouseGameCoordinates } from "../../core/rendering/simpleCanvasSetup";
import { isInsideElement } from "../../core/rendering/canvasUtility";
import { useVisibilityOwner } from "../audio/useVisibilityOwner";
import { isFullscreenKeybind, toggleFullscreen } from "../../core/services/gameFullscreen";
import type { RefObject } from 'react';
import type { EngineRef } from '../../core/systems/gameplay/engineState';

interface UseGameplayEventHandlersOptions {
  showPauseMenu: boolean;
  handleSkipIntro: () => void;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  engineRef: EngineRef;
}

const keepPlaying = () => {};

// Playing on when the tab is hidden, the fullscreen keybind, and skip-intro clicks
export function useGameplayEventHandlers({
  showPauseMenu, handleSkipIntro, canvasRef, engineRef
}: UseGameplayEventHandlersOptions): void {
  // A hidden play goes on, and the first frame back judges what it missed
  // Claimed so whatever is mounted underneath (the editor during test-play) doesn't pause it
  useVisibilityOwner('gameplay', keepPlaying);

  useEffect(() => {
    if (!showPauseMenu) return;

    const handleFullscreenToggle = (event: KeyboardEvent) => {
      if (!isFullscreenKeybind(event)) return;
      event.preventDefault();
      void toggleFullscreen();
    };

    document.addEventListener('keydown', handleFullscreenToggle);
    return () => document.removeEventListener('keydown', handleFullscreenToggle);
  }, [showPauseMenu]);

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
