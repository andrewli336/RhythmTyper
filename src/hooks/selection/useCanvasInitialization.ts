// Sets up the song select canvas: sizing, debounced resize, fullscreen, recentering, and
// the hover check

import { useEffect } from 'react';
import { onFullscreenChange } from '../../lib/utils/ui/fullscreen';
import { sizeCanvas } from '../../core/rendering/simpleCanvasSetup';
import { getMapId } from '../../ui/features/selection/selectionHelpers';
import { hasLastMousePosition, rememberMousePosition, replayLastMouseMove } from './lastMouse';
import type { SelectionScope } from './selectionScope';

// Puts the selected card back on the centre line after a resize, without animating
const recenterSelected = (current: SelectionScope): void => {
  if (!current.selectedMapId || !current.isDifficultyReadyToPlay) return;

  const targetIndex = current.filteredMaps.findIndex(b => getMapId(b) === current.selectedMapId);
  if (targetIndex === -1) return;

  current.setScrollOffset(current.calculateScrollForIndex(targetIndex, current.selectedDifficulty));
};

export const useCanvasInitialization = ({
  canvasRef, setCanvas, setCtx, resizeStateRef, setForceRenderKey, handleMouseMove
}: SelectionScope): void => {
  useEffect(() => {
    const canvasElement = canvasRef.current;
    if (!canvasElement) return;

    const context = sizeCanvas(canvasElement, window.innerWidth, window.innerHeight);

    setCanvas(canvasElement);
    setCtx(context);

    let resizeTimeout: ReturnType<typeof setTimeout> | undefined;
    let forceRenderTimeout: ReturnType<typeof setTimeout> | undefined;

    const resize = (fullscreen: boolean) => {
      const context = sizeCanvas(canvasElement, window.innerWidth, window.innerHeight);
      recenterSelected(resizeStateRef.current);
      setCtx(context);
      if (fullscreen) {
        setCanvas(canvasElement);
        setForceRenderKey(prev => prev + 1);
      }
    };
    const resizeCanvas = () => {
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(() => resize(false), 50);
    };
    const handleFullscreenChange = () => {
      clearTimeout(forceRenderTimeout);
      forceRenderTimeout = setTimeout(() => resize(true), 300); // Wait for the fullscreen animation
    };

    window.addEventListener('resize', resizeCanvas);
    const offFullscreen = onFullscreenChange(handleFullscreenChange);
    return () => {
      window.removeEventListener('resize', resizeCanvas);
      offFullscreen();
      clearTimeout(resizeTimeout);
      clearTimeout(forceRenderTimeout);
    };
  }, [canvasRef, setCanvas, setCtx, resizeStateRef, setForceRenderKey]);

  // The hover check, on mount and when hit-testing changes, with its timer and listeners
  // removed in cleanup so no leftover calls an old handler
  useEffect(() => {
    const canvasElement = canvasRef.current;
    if (!canvasElement) return;

    let captureMousePosition: ((e: MouseEvent) => void) | null = null;
    const initialHoverTimeout = setTimeout(() => {
      if (!hasLastMousePosition()) {
        captureMousePosition = (e: MouseEvent) => {
          rememberMousePosition(e);
          handleMouseMove(e);
          window.removeEventListener('mousemove', captureMousePosition!);
        };
        window.addEventListener('mousemove', captureMousePosition);

        window.addEventListener('pointermove', captureMousePosition, { once: true });
      } else {
        replayLastMouseMove(canvasElement);
      }
    }, 50); // A short delay to make sure everything's set up

    return () => {
      clearTimeout(initialHoverTimeout);
      if (captureMousePosition) {
        window.removeEventListener('mousemove', captureMousePosition);
        window.removeEventListener('pointermove', captureMousePosition);
      }
    };
  }, [canvasRef, handleMouseMove]);
};
