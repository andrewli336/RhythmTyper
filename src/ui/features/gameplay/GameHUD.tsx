// The canvas HUD: title, score, accuracy, health, live pp, combo and ScoreV2

import { useCallback } from 'react';
import { useCanvasDrawSlot } from '../../../hooks/gameplay/useCanvasDrawSlot';
import { getFont } from '../../../constants/fonts';
import { COLORS } from '../../../constants/uiConstants';
import { modsManager } from "../../../core/systems/mods/modsSystem";
import { useSetting } from '../../../hooks/useSetting';
import { computeLiveScoreV2, scoreV2ToDisplay } from '../../../core/systems/scoring/scoreV2';
import { useLivePP } from '../../../hooks/gameplay/useLivePP';
import type { RefObject } from 'react';
import type { EngineRef } from '../../../core/systems/gameplay/engineState';
import type { GameCanvasContext } from '../../../core/rendering/simpleCanvasSetup';
import type { LibraryMap, LoadedDifficulty } from '../../../core/systems/maps/mapParts';
import type { MapNote, MapTypingSection } from '../../../types/notes';

interface GameHUDProps {
  show: boolean;
  map: Pick<LibraryMap, 'songName' | 'artistName'> | null | undefined;
  difficulty: LoadedDifficulty | null | undefined;
  notes: MapNote[] | null | undefined;
  typingSections: MapTypingSection[] | null | undefined;
  engineRef: EngineRef;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  expectedTotalJudgments: number;
  getElapsedTime: () => number;
}

export function GameHUD({ show, map, difficulty, notes, typingSections, engineRef, canvasRef, expectedTotalJudgments, getElapsedTime }: GameHUDProps) {
  const hideGameplayUI = useSetting('ui.hideGameplayUI');
  const showScoreV2 = useSetting('ui.scoreV2');
  const showLivePP = useSetting('ui.livePP');
  const livePPRef = useLivePP({ enabled: showLivePP && show, difficulty, notes, typingSections, engineRef, expectedTotalJudgments, getElapsedTime });

  const drawGameInfo = useCallback((ctx: GameCanvasContext) => {
    ctx.save();

    // The real screen size, so the HUD sticks to the screen edges in fullscreen
    const canvasWidth = ctx._canvasWidth || window.innerWidth;
    const canvasHeight = ctx._canvasHeight || window.innerHeight;

    const edgePadding = 30;
    const topOffset = 50;
    const bottomOffset = 50;

    if (!hideGameplayUI) {
      ctx.fillStyle = COLORS.text;
      ctx.font = getFont(32);
      ctx.textAlign = 'center';
      ctx.fillText(map?.songName || 'Unknown Song', canvasWidth / 2, 60);

      ctx.font = getFont(22);
      ctx.fillStyle = COLORS.textSecondary;
      ctx.fillText(`${map?.artistName || 'Unknown Artist'} - ${difficulty?.name || 'Unknown Difficulty'}`, canvasWidth / 2, 95);

      ctx.fillStyle = COLORS.text;
      ctx.font = getFont(32, 'bold');
      ctx.textAlign = 'right';

      const scoreMultiplier = modsManager.getScoreMultiplier();
      const displayScore = Math.round(engineRef.current.state.scoringState.score * scoreMultiplier);
      ctx.fillText(displayScore.toLocaleString(), canvasWidth - edgePadding, topOffset);

      ctx.fillStyle = COLORS.text;
      ctx.font = getFont(24);
      ctx.fillText(`${engineRef.current.state.scoringState.accuracy.toFixed(2)}%`, canvasWidth - edgePadding, topOffset + 35);

      const healthBarWidth = 280;
      const healthBarHeight = 16;
      const healthBarX = edgePadding;
      const healthBarY = topOffset - 10;
      const borderRadius = 8;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.beginPath();
      ctx.roundRect(healthBarX, healthBarY, healthBarWidth, healthBarHeight, borderRadius);
      ctx.fill();

      const healthPercent = engineRef.current.state.health / 100;
      const healthFillWidth = Math.max(0, healthBarWidth * healthPercent);

      if (healthFillWidth > 0) {
        const gradient = ctx.createLinearGradient(healthBarX, healthBarY, healthBarX + healthFillWidth, healthBarY);

        if (engineRef.current.state.health > 60) {
          gradient.addColorStop(0, '#00ff88');
          gradient.addColorStop(1, '#00cc66');
        } else if (engineRef.current.state.health > 30) {
          gradient.addColorStop(0, '#ffdd00');
          gradient.addColorStop(1, '#ffaa00');
        } else {
          gradient.addColorStop(0, '#ff4444');
          gradient.addColorStop(1, '#cc0000');
        }

        ctx.fillStyle = gradient;

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(healthBarX, healthBarY, healthBarWidth, healthBarHeight, borderRadius);
        ctx.clip();
        ctx.fillRect(healthBarX, healthBarY, healthFillWidth, healthBarHeight);
        ctx.restore();
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(healthBarX, healthBarY, healthBarWidth, healthBarHeight, borderRadius);
      ctx.stroke();

      // Live pp (experimental), under the health bar
      if (showLivePP) {
        ctx.fillStyle = COLORS.text;
        ctx.font = getFont(32, 'bold'); // Same as the score
        ctx.textAlign = 'left';
        ctx.fillText(`${Math.round(livePPRef.current.value ?? 0)} pp`, healthBarX, healthBarY + healthBarHeight + 36);
      }

      ctx.font = getFont(42, 'bold');
      ctx.textAlign = 'left';

      ctx.fillStyle = COLORS.text;
      ctx.fillText(engineRef.current.state.scoringState.combo.toString(), edgePadding, canvasHeight - bottomOffset);

      // Live ScoreV2 (experimental), in the bottom right
      if (showScoreV2) {
        const liveScoreV2 = computeLiveScoreV2(engineRef.current.state.scoringState, expectedTotalJudgments);
        ctx.fillStyle = COLORS.text;
        ctx.font = getFont(32, 'bold');
        ctx.textAlign = 'right';
        ctx.fillText(scoreV2ToDisplay(liveScoreV2), canvasWidth - edgePadding, canvasHeight - bottomOffset);
      }
    }

    ctx.restore();
  }, [map, difficulty, engineRef, hideGameplayUI, showScoreV2, showLivePP, livePPRef, expectedTotalJudgments]);

  useCanvasDrawSlot(canvasRef, '_drawGameInfo', drawGameInfo, show);

  return null;
}
