// The break countdown and the skip-intro overlays

import { useCallback } from 'react';
import { useCanvasDrawSlot } from '../../../hooks/gameplay/useCanvasDrawSlot';
import { getFont } from '../../../constants/fonts';
import { COLORS, CANVAS_WIDTH, CANVAS_HEIGHT } from '../../../constants/uiConstants';
import { getEdgePositions, getSkipIntroButtonRect } from "../../../core/rendering/positionUtils";
import { audioManager } from "../../../core/managers/audioManager";
import { judgmentTime } from '../../../core/play/gameClocks';
import type { RefObject } from 'react';
import type { EngineRef } from '../../../core/systems/gameplay/engineState';
import type { GameCanvasContext } from '../../../core/rendering/simpleCanvasSetup';

type EdgePositions = ReturnType<typeof getEdgePositions>;

interface CountdownPanel {
  positions: EdgePositions;
  audioTimeRemaining: number;
  progress: number;
  numeralOffsetY: number;
}

interface SkipIntroUIProps {
  show: boolean;
  engineRef: EngineRef;
  canvasRef: RefObject<HTMLCanvasElement | null>;
}

interface BreakSectionUIProps extends SkipIntroUIProps {
  isReplayMode: boolean;
}

// `audioTimeRemaining` is in song seconds, so it's divided by the rate to count down in real time
const drawCountdownPanel = (ctx: GameCanvasContext, { positions, audioTimeRemaining, progress, numeralOffsetY }: CountdownPanel): void => {
  // Device pixels, so the dim band can reach outside the letterboxed game area
  const contentAreaY = positions.center.y - 150;
  const contentAreaHeight = 300;

  ctx.save();
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const canvasWidth = ctx._canvasWidth;
  const canvasHeight = ctx._canvasHeight;
  const scale = Math.min(canvasWidth / CANVAS_WIDTH, canvasHeight / CANVAS_HEIGHT);
  const offsetY = (canvasHeight - CANVAS_HEIGHT * scale) / 2;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(0, offsetY + contentAreaY * scale, canvasWidth, contentAreaHeight * scale);
  ctx.restore();

  const realTimeRemaining = audioTimeRemaining / audioManager.getPlaybackRate();
  ctx.fillStyle = COLORS.text;
  ctx.font = getFont(72, 'bold');
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.ceil(realTimeRemaining)),
               positions.center.x, positions.center.y - numeralOffsetY);

  const barWidth = 500;
  const barHeight = 8;
  const barX = positions.center.x - barWidth / 2;
  const barY = positions.center.y + 40;
  const barRadius = 4;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barWidth, barHeight, barRadius);
  ctx.fill();

  ctx.fillStyle = COLORS.primary;
  ctx.beginPath();
  ctx.roundRect(barX, barY, barWidth * progress, barHeight, barRadius);
  ctx.fill();
};

export function BreakSectionUI({ show, engineRef, isReplayMode, canvasRef }: BreakSectionUIProps) {
  const drawBreakSectionUI = useCallback((ctx: GameCanvasContext) => {
    if (!engineRef.current.state.breakSectionState.currentBreak) return;

    const { currentBreak, animationState, fadeStart } = engineRef.current.state.breakSectionState;
    const { startTime: breakStartTime, endTime: breakEndTime } = currentBreak!;
    // On the same clock PlaySession.advance finds breaks on, otherwise it drifts on DT/HT
    const adjustedTime = judgmentTime(engineRef.current.state.time.currentTime, { isReplayMode });
    const positions = getEdgePositions();

    // The progress hits 100% once "0" has been showing for a second
    const ZERO_DISPLAY_DURATION = 1.0;
    const totalBreakTime = (breakEndTime + ZERO_DISPLAY_DURATION) - breakStartTime;
    const elapsedTime = adjustedTime - breakStartTime;
    const breakProgress = totalBreakTime > 0 ? Math.min(elapsedTime / totalBreakTime, 1) : 1;

    let contentOpacity = 0;

    switch (animationState) {
      case 'animating-in':
        if (fadeStart > 0) {
          const fadeElapsed = Date.now() - fadeStart;
          const fadeDuration = 500;
          contentOpacity = Math.min(fadeElapsed / fadeDuration, 1);
        } else {
          contentOpacity = 0;
        }
        break;
      case 'visible':
        contentOpacity = 1;
        break;
      case 'animating-out':
        if (fadeStart > 0) {
          const fadeElapsed = Date.now() - fadeStart;
          const fadeDuration = 500;
          contentOpacity = Math.max(0, 1 - (fadeElapsed / fadeDuration));
        } else {
          contentOpacity = 0;
        }
        break;
    }

    ctx.save();

    if (contentOpacity > 0) {
      ctx.globalAlpha = contentOpacity;

      drawCountdownPanel(ctx, {
        positions,
        audioTimeRemaining: Math.max(0, breakEndTime - adjustedTime),
        progress: breakProgress,
        numeralOffsetY: 10,
      });
    }

    ctx.restore();
  }, [isReplayMode, engineRef]);

  useCanvasDrawSlot(canvasRef, '_drawBreakSectionUI', drawBreakSectionUI, show);

  return null;
}

// Drawn only while `show` is set, which means the run is on screen and past any loading screen
export function SkipIntroUI({ show, engineRef, canvasRef }: SkipIntroUIProps) {
  const drawBreakUI = useCallback((ctx: GameCanvasContext) => {
    if (!engineRef.current.state.skipIntroState.isBreakActive) return;

    const { animationState } = engineRef.current.state.skipIntroState;
    const currentTime = engineRef.current.state.time.currentTime;
    const positions = getEdgePositions();

    // This goes off the skip target, not the first note
    const { skipTarget } = engineRef.current.state.skipIntroState;
    const totalBreakTime = skipTarget;
    const breakProgress = Math.min(currentTime / totalBreakTime, 1);

    let contentOpacity = 0;

    switch (animationState) {
      case 'animating-in':
        contentOpacity = Math.min(breakProgress * 20, 1);
        break;
      case 'visible':
        contentOpacity = 1;
        break;
      case 'animating-out': {
        if (engineRef.current.state.skipIntroState.skipFadeStart > 0) {
          const fadeElapsed = Date.now() - engineRef.current.state.skipIntroState.skipFadeStart;
          const fadeDuration = 200;
          contentOpacity = Math.max(0, 1 - (fadeElapsed / fadeDuration));
        } else {
          const fadeOutStart = 0.95;
          const fadeOutRange = 1 - fadeOutStart;
          contentOpacity = Math.max(0, (1 - breakProgress) / fadeOutRange);
        }
        break;
      }
    }

    ctx.save();

    if (contentOpacity > 0) {
      ctx.globalAlpha = contentOpacity;

      drawCountdownPanel(ctx, {
        positions,
        audioTimeRemaining: Math.max(0, skipTarget - currentTime),
        progress: breakProgress,
        numeralOffsetY: 20,
      });

      if (engineRef.current.state.skipIntroState.shouldShowSkip) {
        const button = getSkipIntroButtonRect();
        const buttonRadius = 8;

        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.beginPath();
        ctx.roundRect(button.x, button.y, button.width, button.height, buttonRadius);
        ctx.fill();

        ctx.strokeStyle = COLORS.text;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(button.x, button.y, button.width, button.height, buttonRadius);
        ctx.stroke();

        ctx.fillStyle = COLORS.text;
        ctx.font = getFont(20, 'bold');
        ctx.fillText('Skip intro (Space)', button.x + button.width / 2, button.y + 32);
      }
    }

    ctx.restore();
  }, [engineRef]);

  useCanvasDrawSlot(canvasRef, '_drawBreakUI', drawBreakUI, show);

  return null;
}
