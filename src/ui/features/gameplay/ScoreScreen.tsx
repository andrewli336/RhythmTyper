// The score results overlay
// The graphs, layout, changing text and side columns are in the resultCharts,
// scoreScreenLayout, scoreScreenText and scoreScreenDraw modules

import { useCallback, useMemo, useRef } from 'react';
import { useCanvasDrawSlot } from '../../../hooks/gameplay/useCanvasDrawSlot';
import { getFont } from '../../../constants/fonts';
import { COLORS } from '../../../constants/uiConstants';
import { getEdgePositions } from "../../../core/rendering/positionUtils";
import { useResultButtonInput } from '../../../hooks/gameplay/useResultButtonInput';
import { drawResultButton } from './drawResultButton';
import { modsManager } from "../../../core/systems/mods/modsSystem";
import settingsManager from "../../../core/managers/settingsManager";
import { keyAccuracyStats, keyedAccuracy } from "../../../core/systems/gameplay/keyAccuracy";
import { keyHeatmapKeyAt } from './keyHeatmap';
import { ppDisplayText } from './scoreScreenText';
import { scoreScreenSlideOffset, scoreScreenButtons, keyHeatmapAt } from './scoreScreenLayout';
import { drawModBadges, unrankedModsOf, drawScoreStatsGrid, drawScoreScreenSidePanels, type ResultsReplay } from './scoreScreenDraw';
import type { RefObject } from 'react';
import type { ResultAction } from './resultButtonsLayout';
import type { GameplaySession } from '../../../core/services/gameplaySession';
import type { ReplayData } from '../../../core/navigation/startReplay';
import type { ScoreData } from '../../../core/systems/scoring/rankingSystem';
import type { EngineRef } from '../../../core/systems/gameplay/engineState';
import type { LibraryMap, LoadedDifficulty } from '../../../core/systems/maps/mapParts';
import type { CustomKeysConfig } from '../../../core/systems/keyboard/customKeyboardLayout';
import type { ModDefinition } from '../../../core/systems/mods/modsSystem';
import type { ActiveSkin } from '../../../core/rendering/skinParser';

interface ScoreScreenProps {
  show: boolean;
  animation: number;
  hoveredButton: ResultAction | null;
  onHoverChange: (button: ResultAction | null) => void;
  onRetry: () => void;
  onBackToMenu: () => void;
  session: GameplaySession;
  testMode?: boolean;
  scoreData: ScoreData;
  map: Pick<LibraryMap, 'songName' | 'artistName'> | null | undefined;
  difficulty: LoadedDifficulty | null | undefined;
  isReplayMode: boolean;
  replayData: ReplayData | null | undefined;
  serverPP: number | null | undefined;
  ppSubmissionStarted: boolean;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  engineRef: EngineRef;
  customKeysConfig: CustomKeysConfig | null | undefined;
  activeSkin: ActiveSkin | null | undefined;
}

export function ScoreScreen({
  show, animation, hoveredButton, onHoverChange, onRetry, onBackToMenu, session, testMode,
  scoreData, map, difficulty, isReplayMode, replayData, serverPP, ppSubmissionStarted,
  canvasRef, engineRef, customKeysConfig, activeSkin
}: ScoreScreenProps) {
  const keyStats = useMemo(() => keyAccuracyStats(scoreData.judgmentHistory), [scoreData]);
  const keysAccuracy = useMemo(() => keyedAccuracy(keyStats), [keyStats]);
  // The draw reads this every frame, so hovering never re-renders the screen
  const hoveredKeyRef = useRef<string | null>(null);
  const showKeyHeatmap = keyStats.size > 0;

  const drawScoreScreenOverlay = useCallback((ctx: CanvasRenderingContext2D) => {
    if (!show || animation <= 0) return;
    const replay = replayData as ResultsReplay | null | undefined;

    const animProgress = animation;

    ctx.save();

    const positions = getEdgePositions();

    ctx.globalAlpha = animProgress;

    const slideOffset = scoreScreenSlideOffset(animProgress); // Slides up from 50px below

    ctx.fillStyle = COLORS.text;
    ctx.font = getFont(48, 'bold');
    ctx.textAlign = 'center';
    ctx.fillText('Results', positions.center.x, 150 + slideOffset);

    const songInfoDelay = Math.max(0, (animProgress - 0.2) / 0.8);
    ctx.globalAlpha = songInfoDelay;
    ctx.font = getFont(28);
    ctx.fillStyle = COLORS.textSecondary;
    ctx.fillText(map?.songName || 'Unknown Song', positions.center.x, 200 + slideOffset * 0.8);
    ctx.font = getFont(20);
    ctx.fillText(`${map?.artistName || 'Unknown Artist'} - ${difficulty?.name || 'Unknown Difficulty'}`, positions.center.x, 235 + slideOffset * 0.8);

    const playerName = isReplayMode && replay?.score?.player
      ? replay.score.player
      : (session.playerName || 'Guest');

    ctx.font = getFont(24, 'bold');
    ctx.fillStyle = '#4CAF50'; // Green so it stands out
    ctx.fillText(playerName, positions.center.x, 275 + slideOffset * 0.7);

    const { rank } = scoreData;
    const rankDelay = Math.max(0, (animProgress - 0.3) / 0.7);
    ctx.globalAlpha = rankDelay;

    const rankScale = 0.5 + (rankDelay * 0.5); // Scales from 50% to 100%
    ctx.save();
    ctx.translate(positions.center.x, 400 + slideOffset * 0.6);
    ctx.scale(rankScale, rankScale);
    ctx.fillStyle = rank.color;
    ctx.font = getFont(140, 'bold');
    ctx.textAlign = 'center';
    ctx.fillText(rank.rank, 0, 0);
    ctx.restore();

    const activeMods = modsManager.getActiveMods() as ModDefinition[];

    if (activeMods.length > 0) {
      drawModBadges(ctx, activeMods, positions.center.x, 460 + slideOffset * 0.35);
    }

    const ppText = ppDisplayText({
      isReplayMode,
      replayScore: replay?.score,
      mirroredPP: engineRef.current.state.serverPP,
      serverPP,
      ppSubmissionStarted
    });

    const accuracyDelay = Math.max(0, (animProgress - 0.6) / 0.4);
    ctx.globalAlpha = accuracyDelay;
    ctx.fillStyle = COLORS.text;
    ctx.font = getFont(34, 'bold');
    const accuracyY = activeMods.length > 0 ? 530 + slideOffset * 0.3 : 490 + slideOffset * 0.3;
    ctx.fillText(`${scoreData.accuracy.toFixed(2)}%`, positions.center.x, accuracyY);

    ctx.font = getFont(30, 'bold');
    ctx.fillStyle = '#818cf8'; // Purple
    const ppY = accuracyY + 45;
    ctx.fillText(ppText, positions.center.x, ppY);

    drawScoreStatsGrid(ctx, { animProgress, positions, ppY, scoreData, rank, isReplayMode, replayData: replay });

    drawScoreScreenSidePanels(ctx, {
      animProgress, positions, slideOffset, scoreData, engineRef, difficulty,
      showKeyHeatmap, customKeysConfig, keyStats, keysAccuracy, activeSkin,
      hoveredKey: hoveredKeyRef.current
    });

    const buttonDelay = Math.max(0, (animProgress - 0.8) / 0.2);
    ctx.globalAlpha = buttonDelay;

    const isMultiplayer = session.mode === 'multiplayer';
    const rects = scoreScreenButtons(positions, slideOffset, isMultiplayer);

    const paint = (action: ResultAction, label: string) =>
      drawResultButton(ctx, { rect: rects[action]!, label, isHovered: hoveredButton === action });

    if (isMultiplayer) {
      paint('menu', 'View results');
    } else {
      paint('retry', 'Retry');
      paint('menu', testMode ? 'Back to editor' : 'Back to menu');
    }

    ctx.restore();
  }, [show, animation, testMode, scoreData, map, difficulty, isReplayMode, replayData, serverPP, ppSubmissionStarted, hoveredButton, engineRef, session, keyStats, keysAccuracy, showKeyHeatmap, customKeysConfig, activeSkin]);

  useCanvasDrawSlot(canvasRef, '_drawScoreScreenOverlay', drawScoreScreenOverlay, show);

  useResultButtonInput({
    show, canvasRef, onHoverChange,
    hoverable: animation >= 0.8,
    rects: () => scoreScreenButtons(getEdgePositions(), scoreScreenSlideOffset(animation), session.mode === 'multiplayer'),
    onMove: (mouse) => {
      hoveredKeyRef.current = mouse && settingsManager.get('ui.showResultsScreenStats') && showKeyHeatmap
        ? keyHeatmapKeyAt(keyHeatmapAt(customKeysConfig, unrankedModsOf(engineRef.current.state).length, scoreScreenSlideOffset(animation)).layout, mouse.mouseX, mouse.mouseY)
        : null;
    },
    onPick: (button) => {
      if (button === 'retry') onRetry();
      else if (session.mode === 'multiplayer') session.onShowResults?.();
      else onBackToMenu();
    },
  });

  return null;
}