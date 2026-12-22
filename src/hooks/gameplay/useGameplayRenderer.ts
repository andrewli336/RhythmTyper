import { useCallback, useRef } from 'react';
import settingsManager from "../../core/managers/settingsManager";
import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../../constants/uiConstants';
import { drawFullBackground, drawFullVideo, applyGameTransform } from "../../core/rendering/simpleCanvasSetup";
import { getEdgePositions } from "../../core/rendering/positionUtils";
import { scoreScreenProgress, scoreScreenBackground } from "../../core/rendering/scoreScreenBackground";
import {
  drawCenteredMetadata, drawLoadingSpinner, drawLoadingProgress
} from "../../core/rendering/canvasLoading";
import { getModdedStarRating } from "../../core/systems/maps/starRatingHelpers";
import { configRunMods } from "../../core/systems/mods/runMods";
import { syncVideoPlayback, drawTypingOverlay, drawFreeTypingOverlay, drawLowHealthHaze } from './gameplayFrameSteps';
import type { RefObject } from 'react';
import type { EngineRef, RunPhase } from '../../core/systems/gameplay/engineState';
import type { GameCanvasContext } from '../../core/rendering/simpleCanvasSetup';
import type { LibraryMap } from '../../core/systems/maps/mapParts';
import type { MapTypingSection } from '../../types/notes';
import type { GameplayCanvas } from './useCanvasDrawSlot';
import type { GameplayDifficulty } from './useGameplayDifficulty';

// What a frame draws from, as of the latest render
export interface GameplayRendererParams {
  ctxRef: RefObject<GameCanvasContext | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<GameplayCanvas | null>;
  engineRef: EngineRef;
  backgroundImage: HTMLImageElement | null | undefined;
  backgroundImageOpacity: number;
  videoOpacity: number;
  videoReady: boolean;
  isPreparing: boolean;
  phase: RunPhase;
  started: boolean;
  difficulty: GameplayDifficulty | null | undefined;
  map: LibraryMap | null | undefined;
  showVideo: boolean;
  videoStartTime: number;
  videoPlaying: boolean;
  showPauseMenu: boolean;
  showFailMenu: boolean;
  showScoreScreen: boolean;
  typingSections: readonly MapTypingSection[];
  isReplayMode: boolean;
  getElapsedTime: () => number;
  INITIAL_DELAY: number;
  setVideoPlaying: (playing: boolean) => void;
}

// Draws the gameplay frame without changing anything
// The run moves forward in PlaySession.advance(), which the render loop runs first
export function useGameplayRenderer(params: GameplayRendererParams): () => void {
  // Read per frame, so render stays one function for the run and the loop subscribes once
  const paramsRef = useRef(params);
  paramsRef.current = params;

  // Timed here instead of read from scoreScreenAnimation state, so the overlay fades from
  // the moment the score screen is first drawn
  const scoreScreenShownAtRef = useRef<number | null>(null);

  // Drawn once per canvas size, and each frame blits it at an alpha based on health
  const lowHealthHazeRef = useRef<HTMLCanvasElement>(null);

  const render = useCallback(() => {
    const params = paramsRef.current;
    const {
      ctxRef, videoRef, canvasRef, engineRef, backgroundImage, backgroundImageOpacity,
      videoOpacity, videoReady, isPreparing, phase, started, difficulty, map, showVideo,
      videoStartTime, videoPlaying, showPauseMenu, showFailMenu, showScoreScreen,
      typingSections, isReplayMode, getElapsedTime, INITIAL_DELAY, setVideoPlaying
    } = params;

    const ctx = ctxRef.current;
    if (!ctx) return;

    const canvasWidth = ctx._canvasWidth;
    const canvasHeight = ctx._canvasHeight;

    if (!showScoreScreen) scoreScreenShownAtRef.current = null;
    else if (scoreScreenShownAtRef.current === null) scoreScreenShownAtRef.current = Date.now();
    const {
      imageOpacity, videoOpacity: shownVideoOpacity,
      overlayOpacity: scoreScreenOverlayOpacity
    } = scoreScreenBackground({
      imageOpacity: backgroundImageOpacity,
      videoOpacity,
      progress: scoreScreenProgress(scoreScreenShownAtRef.current, Date.now())
    });

    const hasVisibleBackground = (backgroundImage && imageOpacity > 0) || (shownVideoOpacity > 0 && videoReady);
    const isLoadingState = isPreparing || !started;

    const shouldDrawThemeBackground = !isLoadingState && !hasVisibleBackground;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dpr = window.devicePixelRatio || 1;

    // Black under a background/video or while loading, so nothing gets tinted
    ctx.fillStyle = shouldDrawThemeBackground ? settingsManager.get('background.color') : '#000000';
    ctx.fillRect(0, 0, canvasWidth * dpr, canvasHeight * dpr);
    ctx.restore();

    if (backgroundImage) {
      if (isPreparing || !started) {
        drawFullBackground(ctx, backgroundImage, 1.0, true);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.fillRect(0, 0, ctx._canvasWidth, ctx._canvasHeight);
      } else if (imageOpacity > 0) {
        drawFullBackground(ctx, backgroundImage, imageOpacity);
      }
    }

    ctx.save();
    applyGameTransform(ctx);

    const positions = getEdgePositions();

    // Keep showing it until the game has started, so the keyboard doesn't pop in
    if (isPreparing || !started) {
      if (!backgroundImage) {
        ctx.fillStyle = settingsManager.get('background.color');
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      }

      // The run's own mods: a replay's, not the viewer's
      const run = configRunMods(engineRef.current.state.gameplayConfig!, difficulty);
      const moddedStarRating = getModdedStarRating(difficulty, map, run);
      const metadata = {
        songName: map?.songName || 'Unknown Song',
        artistName: map?.artistName || 'Unknown Artist',
        difficultyName: difficulty?.name || 'Unknown Difficulty',
        starRating: moddedStarRating
      };
      drawCenteredMetadata(ctx, metadata, positions.center.x, positions.center.y, CANVAS_WIDTH);

      const spinnerY = positions.center.y + 150;
      drawLoadingSpinner(ctx, positions.center.x, spinnerY, 25, 0);

      drawLoadingProgress(ctx, positions.center.x, spinnerY, 0, phase === 'retrying' ? 'Retrying...' : 'Preparing...');

      ctx.restore();
      return;
    }

    if (videoRef.current && showVideo && videoReady) {
      syncVideoPlayback(videoRef.current, engineRef.current, {
        videoStartTime, showPauseMenu, showFailMenu, videoPlaying, setVideoPlaying
      });
    }

    // Hidden during the initial delay
    const isInInitialDelay = getElapsedTime() < INITIAL_DELAY;
    if (videoRef.current && shownVideoOpacity > 0 && videoReady && !isInInitialDelay) {
      const video = videoRef.current;

      const fadeStartTime = 0.5;
      const fadeDuration = 0.5;
      const elapsedTime = getElapsedTime();

      let effectiveOpacity = shownVideoOpacity;
      if (elapsedTime < fadeStartTime + fadeDuration) {
        const fadeProgress = Math.max(0, Math.min(1, (elapsedTime - fadeStartTime) / fadeDuration));
        effectiveOpacity = shownVideoOpacity * fadeProgress;
      }

      drawFullVideo(ctx, video, 0.5 * effectiveOpacity);
    }

    const canvas = canvasRef.current;
    const state = engineRef.current.state;
    if (!showScoreScreen) {
      canvas?._drawJudgmentPopups?.(ctx);
      canvas?._renderNotesAndKeyboard?.(ctx);
      canvas?._drawParticles?.(ctx);
      drawTypingOverlay(ctx, state, typingSections, isReplayMode);
      drawFreeTypingOverlay(ctx, state);
      if (state.skipIntroState.isBreakActive) canvas?._drawBreakUI?.(ctx);
      if (state.breakSectionState.currentBreak) canvas?._drawBreakSectionUI?.(ctx);
      // Inside the game transform so it scales with the canvas
      canvas?._drawGameLeaderboard?.(ctx);
    }

    ctx.restore();

    if (!showScoreScreen) {
      // Outside the game transform, so the HUD sticks to the real edges of the screen
      canvas?._drawGameInfo?.(ctx);
      if (state.health < 30) drawLowHealthHaze(ctx, lowHealthHazeRef, state.health, canvasWidth, canvasHeight);
    }

    if (scoreScreenOverlayOpacity > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${scoreScreenOverlayOpacity})`;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
      ctx.restore();
    }

    ctx.save();
    applyGameTransform(ctx);

    canvas?._drawScoreScreenOverlay?.(ctx);
    canvas?._drawFailMenuOverlay?.(ctx);

    ctx.restore();
  }, []);

  return render;
}
