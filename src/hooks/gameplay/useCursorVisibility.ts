import { useEffect } from 'react';
import type { RefObject } from 'react';

interface UseCursorVisibilityOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  showPauseMenu: boolean;
  showScoreScreen: boolean;
  showFailMenu: boolean;
  isPreparing: boolean;
  started: boolean;
  touchscreenInput: boolean;
}

// The cursor shows in menus, while loading and with the Touchscreen mod, and it's hidden during play
export function useCursorVisibility({
  canvasRef, showPauseMenu, showScoreScreen, showFailMenu, isPreparing, started,
  touchscreenInput
}: UseCursorVisibilityOptions): void {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Hidden from the countdown onwards, and shown while loading (started is false)
    const inMenuOrLoading = showPauseMenu || showScoreScreen || showFailMenu || isPreparing || !started;
    canvas.style.cursor = inMenuOrLoading || touchscreenInput ? 'default' : 'none';
  }, [canvasRef, showPauseMenu, showScoreScreen, showFailMenu, isPreparing, started, touchscreenInput]);
}
