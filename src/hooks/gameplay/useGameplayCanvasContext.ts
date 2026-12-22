import { useEffect } from 'react';
import type { RefObject } from 'react';
import type { Settings } from '../../core/managers/settingsSchema';

interface UseGameplayCanvasContextOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  ctxRef: RefObject<CanvasRenderingContext2D | null>;
  videoElement: HTMLVideoElement | null;
  settings: Pick<Settings, 'performance'>;
}

// A context keeps the attributes of the first getContext call, so this has to run before
// useRenderLoop's canvas setup asks for one
export function useGameplayCanvasContext({ canvasRef, ctxRef, videoElement, settings }: UseGameplayCanvasContextOptions): void {
  useEffect(() => {
    if (!canvasRef.current || ctxRef.current) return;
    // desynchronized cuts about 16ms of latency, but it flickers under a video background on Windows
    ctxRef.current = canvasRef.current.getContext('2d', {
      alpha: false,
      desynchronized: !videoElement && settings.performance.desynchronizedCanvas,
      willReadFrequently: false
    });
  }, [canvasRef, ctxRef, settings.performance.desynchronizedCanvas, videoElement]);
}
