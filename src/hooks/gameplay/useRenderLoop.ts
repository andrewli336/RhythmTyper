// Where the run's rendering hooks in
// It creates the per-frame render function, and owns the canvas setup and the GameLoop
// subscription that drive it

import { useEffect } from 'react';
import { isFullscreen, onFullscreenChange } from '../../lib/utils/ui/fullscreen';
import { gameLoop } from '../../core/managers/gameLoop';
import { setupSimpleCanvas } from '../../core/rendering/simpleCanvasSetup';
import { getPauseAdjustedAge, getViewSpeed } from '../../core/play/liveRates';
import { useGameplayRenderer } from './useGameplayRenderer';
import type { RefObject } from 'react';
import type { EngineRef } from '../../core/systems/gameplay/engineState';
import type { GameCanvasContext } from '../../core/rendering/simpleCanvasSetup';
import type { PlaySession } from '../../core/play/playSession';
import type { GameplayRendererParams } from './useGameplayRenderer';

interface UseRenderLoopOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  ctxRef: RefObject<GameCanvasContext | null>;
  engineRef: EngineRef;
  playSession: PlaySession;
  rendererParams: GameplayRendererParams;
}

export function useRenderLoop({
  canvasRef, ctxRef, engineRef, playSession, rendererParams
}: UseRenderLoopOptions): void {
  const render = useGameplayRenderer(rendererParams);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      ctxRef.current = setupSimpleCanvas(canvas, isFullscreen());
    };
    resize();

    gameLoop.subscribe('gameplay', () => {
      // Skip while hidden (replay mode in a background tab)
      if (document.hidden) return;

      // Before drawing: feed in the replay or autoplay inputs that are due, judge the frame,
      // then move the run on, which covers failing, the map ending, breaks and skip intro
      playSession.step();

      const now = Date.now();
      // Adjusted for pauses so glows freeze while paused, and scaled by the watch speed
      // Without the scaling, a slowed-down replay would drop glows halfway through their fade
      const pauseStartTime = engineRef.current.state.time.pauseStartTime;
      const viewSpeed = getViewSpeed(engineRef.current.state);
      engineRef.current.state.glowHitEffects = engineRef.current.state.glowHitEffects.filter(
        e => getPauseAdjustedAge(e.startTime, e.pausedDuration, now, pauseStartTime, viewSpeed) < e.duration + 100
      );

      render();
    }, 100); // After the audio updates (10)

    gameLoop.start();

    window.addEventListener('resize', resize);
    const offFullscreen = onFullscreenChange(resize);

    return () => {
      gameLoop.unsubscribe('gameplay');
      window.removeEventListener('resize', resize);
      offFullscreen();
    };
    // These all stay the same for the run, since render reads its params through a ref
    // So this subscribes once, and a re-run would resize the canvas and restart the loop
  }, [render, canvasRef, ctxRef, engineRef, playSession]);
}
