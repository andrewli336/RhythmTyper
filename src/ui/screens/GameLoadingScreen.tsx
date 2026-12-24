import { useEffect, useRef, useCallback } from 'react';
import { isFullscreen } from '../../lib/utils/ui/fullscreen';
import { setupSimpleCanvas, drawFullBackground, applyGameTransform } from "../../core/rendering/simpleCanvasSetup";
import {
  drawCenteredMetadata, drawLoadingSpinner, drawLoadingProgress
} from "../../core/rendering/canvasLoading";
import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../../constants/uiConstants';
import { assetPreloader, MissingMapError } from "../../core/systems/maps/assetPreloader";
import { mapLoader } from "../../core/systems/maps/mapLoader";
import { loadBackgroundImage } from "../../core/systems/maps/mapAssets";

import { liveRunMods } from "../../core/play/liveMods";
import { configRunMods } from "../../core/systems/mods/runMods";
import { createGameplayConfig } from "../../core/play/liveGameplayConfig";
import { getModdedStarRating } from "../../core/systems/maps/starRatingHelpers";
import { backgroundMusicManager } from "../../core/managers/backgroundMusicManager";
import { useEscapeToBack } from '../../hooks/navigation/useEscapeToBack';
import styles from './GameLoadingScreen.module.css';
import type { GameCanvasContext } from "../../core/rendering/simpleCanvasSetup";
import type { GameAssets, MapSelection } from "../../core/systems/maps/assetPreloader";
import type { ReplayData } from "../../core/navigation/startReplay";
import type { NavigateTo } from '../../hooks/navigation/useNavigation';

// Song select passes over the background it already decoded
export interface LoadingMapSelection extends MapSelection {
  backgroundImage?: HTMLImageElement | null;
}

interface GameLoadingScreenProps {
  mapSelection: LoadingMapSelection | null;
  onLoadingComplete: (assets: GameAssets | null) => void;
  onNavigate: NavigateTo;
  replayData: ReplayData | null;
}

const MIN_LOADING_SCREEN_MS = 1000;

function GameLoadingScreen({ mapSelection, onLoadingComplete, onNavigate, replayData }: GameLoadingScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<GameCanvasContext>(null);
  const animationFrameRef = useRef<number>(null);
  const cancelledRef = useRef(false);
  const backgroundImageRef = useRef<HTMLImageElement>(null);

  // The run's star rating as song select showed it, fixed for the component's life
  const initialStarRatingRef = useRef<number>(null);

  if (initialStarRatingRef.current === null && mapSelection?.difficulty) {
    const { map, difficulty } = mapSelection;
    // Replays use the replay's own mods and values, not the ones currently selected
    const run = replayData?.metadata
      ? configRunMods(createGameplayConfig({ replayMetadata: replayData.metadata }), difficulty)
      : liveRunMods(difficulty);
    initialStarRatingRef.current = getModdedStarRating(difficulty, map, run);
  }

  useEffect(() => {
    if (!mapSelection) {
      onNavigate('mapSelection');
      return;
    }

    cancelledRef.current = false;

    if (mapSelection.backgroundImage) {
      backgroundImageRef.current = mapSelection.backgroundImage;
    }

    const loadBackground = async () => {
      try {
        // The loader's copy of the difficulty has bgFile, while the selection's may be a drawing copy
        const { map, difficulty } = mapSelection;
        const loaderDifficulty = map?.difficulties?.find(d => d.diffId === difficulty?.diffId) ?? difficulty;
        const img = await loadBackgroundImage(map, loaderDifficulty);
        if (img && !cancelledRef.current) backgroundImageRef.current = img;
      } catch {
        // No background, so the loading screen draws the theme colour instead
      }
    };

    if (!mapSelection.backgroundImage) {
      void loadBackground();
    }
    void startAssetLoading();
    startRenderLoop();

    const handleResize = () => {
      if (canvasRef.current) ctxRef.current = setupSimpleCanvas(canvasRef.current, isFullscreen());
    };

    window.addEventListener('resize', handleResize);
    handleResize();

    return () => {
      cancelledRef.current = true;
      assetPreloader.reset();
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      window.removeEventListener('resize', handleResize);
    };
    // One load per selection
    // The helpers are new every render, and running this again restarts the preloader
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapSelection]);

  const startAssetLoading = async () => {
    try {
      const loadStartedAt = performance.now();

      const assets = await assetPreloader.preloadGameAssets(mapSelection!);

      if (cancelledRef.current) {
        return;
      }

      // Stays up at least a second from load start so it doesn't just flash
      const remaining = MIN_LOADING_SCREEN_MS - (performance.now() - loadStartedAt);
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));

      if (cancelledRef.current) {
        return;
      }

      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }

      onLoadingComplete(assets);

      if (backgroundMusicManager.isPlaying()) {
        void backgroundMusicManager.stop(true, 200);
      }

      // Give the game screen a chance to pre-render
      setTimeout(() => {
        if (cancelledRef.current) {
          return;
        }

        onNavigate('game');
      }, 100);
    } catch (error) {
      if (cancelledRef.current) return;
      // No error screen: if another tab replaced or deleted the map, it's dropped and we go back
      if (error instanceof MissingMapError) {
        try {
          await mapLoader.syncFromStorage(error.mapsetId as string);
        } catch (syncError) {
          console.error(syncError);
        }
      }
      if (!cancelledRef.current) handleBackToSelection();
    }
  };

  const handleBackToSelection = useCallback(() => {
    cancelledRef.current = true;
    assetPreloader.reset();
    onNavigate('mapSelection');
  }, [onNavigate]);

  // The loop runs for as long as the screen is up, so it has to call the latest render
  const renderRef = useRef<() => void>(null);

  const startRenderLoop = () => {
    const render = () => {
      if (cancelledRef.current) {
        return;
      }

      if (ctxRef.current) {
        renderRef.current?.();
      }
      animationFrameRef.current = requestAnimationFrame(render);
    };
    render();
  };

  const renderLoadingScreen = () => {
    const ctx = ctxRef.current;
    if (!ctx) return;

    if (cancelledRef.current) {
      return;
    }

    const canvasWidth = ctx._canvasWidth;
    const canvasHeight = ctx._canvasHeight;

    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    const bgImage = backgroundImageRef.current;
    if (bgImage) {
      drawFullBackground(ctx, bgImage, 1.0, true);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    } else {
      const bgColor = getComputedStyle(document.documentElement).getPropertyValue('--bg-gradient-end') || '#0a0a15';
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    }

    ctx.save();
    applyGameTransform(ctx);

    if (!mapSelection || !mapSelection.map || !mapSelection.difficulty) {
      ctx.restore();
      return;
    }

    const { map, difficulty } = mapSelection;
    const centerX = CANVAS_WIDTH / 2;
    const centerY = CANVAS_HEIGHT / 2;

    const currentProgress = assetPreloader.getLoadingProgress();
    const metadata = {
      songName: map.songName || 'Unknown Song',
      artistName: map.artistName || 'Unknown Artist',
      difficultyName: difficulty.name || 'Unknown',
      starRating: initialStarRatingRef.current
    };

    drawCenteredMetadata(ctx, metadata, centerX, centerY, CANVAS_WIDTH);

    const spinnerY = centerY + 150;
    drawLoadingSpinner(ctx, centerX, spinnerY, 25, currentProgress);
    drawLoadingProgress(ctx, centerX, spinnerY, currentProgress, 'Loading...');

    ctx.restore();
  };

  renderRef.current = renderLoadingScreen;

  useEscapeToBack(handleBackToSelection);

  return (
    <div className={styles.container}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
      />
    </div>
  );
}

export default GameLoadingScreen;