import { useState, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { sizeCanvas } from '../core/rendering/simpleCanvasSetup';

interface UseCanvasSetupResult {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  ctx: CanvasRenderingContext2D | null;
}

// Sets up the canvas with DPI scaling, and does it again (debounced) on resize
export function useCanvasSetup(): UseCanvasSetupResult {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ctx, setCtx] = useState<CanvasRenderingContext2D | null>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initCanvas = () => setCtx(sizeCanvas(canvas, window.innerWidth, window.innerHeight));
    initCanvas();

    let resizeTimeout: ReturnType<typeof setTimeout> | undefined;
    const handleResize = () => {
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(initCanvas, 50);
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(resizeTimeout);
    };
  }, []);

  return { canvasRef, ctx };
}
