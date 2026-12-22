// Gameplay particles and judgment popups

import { useCallback } from 'react';
import { useCanvasDrawSlot } from '../../../hooks/gameplay/useCanvasDrawSlot';
import { SYSTEM_FONT } from '../../../constants/fonts';
import { getEdgePositions } from "../../../core/rendering/positionUtils";
import { drawJudgmentImageWithSkin } from "../../../core/rendering/skinJudgment";
import { getPauseAdjustedAge, getViewSpeed } from "../../../core/play/liveRates";
import type { RefObject } from 'react';
import type { EngineRef } from '../../../core/systems/gameplay/engineState';
import type { JudgmentPopupExtra } from '../../../core/systems/gameplay/judgmentFx';
import type { SkinSource } from '../../../core/rendering/skinParser';

interface ParticleEffectProps {
  show: boolean;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  engineRef: EngineRef;
}

interface JudgmentPopupsProps extends ParticleEffectProps {
  skinContext: SkinSource | null | undefined;
  hidePerfectJudgments: boolean;
}

export function ParticleEffect({ show, canvasRef, engineRef }: ParticleEffectProps) {
  const drawParticles = useCallback((ctx: CanvasRenderingContext2D) => {
    const now = Date.now();
    const pauseStartTime = engineRef.current.state.time.pauseStartTime;
    const speed = getViewSpeed(engineRef.current.state);

    // Pause-adjusted, so particles freeze instead of running out while paused
    engineRef.current.state.particles = engineRef.current.state.particles.filter(
      p => getPauseAdjustedAge(p.startTime, p.pausedDuration, now, pauseStartTime, speed) < p.lifetime
    );

    engineRef.current.state.particles.forEach(particle => {
      const age = getPauseAdjustedAge(particle.startTime, particle.pausedDuration, now, pauseStartTime, speed);

      const progress = age / particle.lifetime;

      if (progress >= 1) return;

      const x = particle.x + particle.vx * (age / 16); // At 60fps
      const y = particle.y + particle.vy * (age / 16) + (0.5 * particle.gravity * Math.pow(age / 16, 2));

      const opacity = Math.max(0, 1 - Math.pow(progress, 0.8));

      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.fillStyle = particle.color;

      ctx.beginPath();
      ctx.arc(x, y, particle.size * (1 - progress * 0.3), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    });
  }, [engineRef]);

  useCanvasDrawSlot(canvasRef, '_drawParticles', drawParticles, show);

  return null;
}

export function JudgmentPopups({ show, canvasRef, engineRef, skinContext, hidePerfectJudgments }: JudgmentPopupsProps) {
  const drawJudgmentPopups = useCallback((ctx: CanvasRenderingContext2D) => {
    const now = Date.now();
    const speed = getViewSpeed(engineRef.current.state);
    const positions = getEdgePositions();

    engineRef.current.state.judgmentPopups.forEach((popup) => {
      // Finishing a typing section shows the WPM, so it stays even when Perfects are hidden
      const isTypingComplete = popup.noteType === 'typing' && popup.eventType === 'complete';
      if (hidePerfectJudgments && !isTypingComplete
        && (popup.judgment === 'perfect' || popup.judgment === 'caught')) return;
      const age = getPauseAdjustedAge(popup.createdAt, popup.pausedDuration, now, engineRef.current.state.time.pauseStartTime, speed);

      const progress = age / popup.duration;

      if (progress >= 1) return;

      const centerX = positions.center.x;
      const centerY = 240;

      const hasCustomImage = skinContext?.getJudgmentImage?.(popup.judgment)?.image;

      let scale: number;
      if (hasCustomImage) {
        scale = 1.0;
      } else {
        if (progress < 0.15) {
          const bounceProgress = progress / 0.15;
          scale = 0.8 + (bounceProgress * 0.3); // 0.8 to 1.1
        } else if (progress < 0.25) {
          const bounceProgress = (progress - 0.15) / 0.1;
          scale = 1.1 - (bounceProgress * 0.1); // 1.1 to 1.0
        } else {
          scale = 1.0;
        }
      }

      let opacity = 1;
      if (progress > 0.7) {
        opacity = 1 - ((progress - 0.7) / 0.3);
      }

      let color: string, shadowColor: string, text: string, fontSize: number;

      if (popup.noteType === 'typing' && popup.eventType === 'complete') {
        const { wpm } = popup.extraData || ({} as Partial<JudgmentPopupExtra>);
        text = wpm ? `${wpm} WPM!` : 'Section Complete!';
        color = '#4ade80';
        shadowColor = '#16a34a';
        fontSize = 56;
      } else {
        switch (popup.judgment) {
          case 'perfect':
            color = '#4ade80';
            shadowColor = '#16a34a';
            text = 'Perfect!';
            fontSize = 62;
            break;
          case 'good':
            color = '#facc15';
            shadowColor = '#ca8a04';
            text = 'Good!';
            fontSize = 58;
            break;
          case 'ok':
            color = '#fb923c';
            shadowColor = '#c2410c';
            text = 'OK';
            fontSize = 54;
            break;
          case 'miss':
            color = '#ef4444';
            shadowColor = '#991b1b';
            text = 'Miss';
            fontSize = 50;
            break;
          case 'caught':
            color = '#4ade80';
            shadowColor = '#166534';
            text = 'Perfect';
            fontSize = 58;
            break;
          case 'catch_miss':
            color = '#ef4444';
            shadowColor = '#991b1b';
            text = 'Miss';
            fontSize = 50;
            break;
          default:
            color = '#ffffff';
            shadowColor = '#666666';
            text = popup.judgment;
            fontSize = 54;
        }
      }

      const imageDrawn = drawJudgmentImageWithSkin(ctx, popup, centerX, centerY, opacity, skinContext);

      if (!imageDrawn) {
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.translate(centerX, centerY);
        ctx.scale(scale, scale);

        ctx.shadowColor = shadowColor;
        ctx.shadowBlur = 20;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 4;

        ctx.fillStyle = color;
        ctx.font = `bold ${fontSize}px ${SYSTEM_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 0, 0);

        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;

        ctx.restore();
      }
    });
  }, [engineRef, skinContext, hidePerfectJudgments]);

  useCanvasDrawSlot(canvasRef, '_drawJudgmentPopups', drawJudgmentPopups, show);

  return null;
}
