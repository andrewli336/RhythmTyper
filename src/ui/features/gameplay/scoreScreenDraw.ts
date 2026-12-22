// The parts of the score screen below the rank: mod badges, the stats grid and side columns
// They're drawn in the order ScoreScreen calls them
import { getFont } from '../../../constants/fonts';
import { COLORS } from '../../../constants/uiConstants';
import { getNativePlaybackRate } from "../../../core/play/liveRates";
import settingsManager from "../../../core/managers/settingsManager";
import { scoreV2ToDisplay } from "../../../core/systems/scoring/scoreV2";
import { drawKeyHeatmap } from './drawKeyHeatmap';
import { miniKeyStyle } from "../../../core/rendering/drawMiniKey";
import { modSettingsOf, resolveOD } from "../../../core/systems/gameplay/gameplayConfig";
import { drawChartPanel, drawHitErrorHistogram, drawAccuracyOverTime, hitErrorStats } from './resultCharts';
import { unrankedModLabels } from './scoreScreenText';
import { UNRANKED_LIST_TOP, UNRANKED_FIRST_ROW, UNRANKED_ROW_HEIGHT, keyHeatmapAt } from './scoreScreenLayout';
import type { ModDefinition } from '../../../core/systems/mods/modsSystem';
import type { EngineRef, EngineRunState } from '../../../core/systems/gameplay/engineState';
import type { ScoreData, Rank } from '../../../core/systems/scoring/rankingSystem';
import type { ODSource } from '../../../core/systems/gameplay/gameplayConfig';
import type { CustomKeysConfig } from '../../../core/systems/keyboard/customKeyboardLayout';
import type { KeyAccuracy } from '../../../core/systems/gameplay/keyAccuracy';
import type { ActiveSkin } from '../../../core/rendering/skinParser';
import type { getEdgePositions } from '../../../core/rendering/positionUtils';

type EdgePositions = ReturnType<typeof getEdgePositions>;

// All the results screen needs from a replay is its score row
export interface ResultsReplay {
  score?: { player?: string; date?: string | number; pp?: number } | null;
}

interface ScoreStatsGridDraw {
  animProgress: number;
  positions: EdgePositions;
  ppY: number;
  scoreData: ScoreData;
  rank: Rank;
  isReplayMode: boolean;
  replayData: ResultsReplay | null | undefined;
}

interface SidePanelsDraw {
  animProgress: number;
  positions: EdgePositions;
  slideOffset: number;
  scoreData: ScoreData;
  engineRef: EngineRef;
  difficulty: ODSource | null | undefined;
  showKeyHeatmap: boolean;
  customKeysConfig: CustomKeysConfig | null | undefined;
  keyStats: Map<string, KeyAccuracy>;
  keysAccuracy: number;
  activeSkin: ActiveSkin | null | undefined;
  hoveredKey: string | null;
}

export const drawModBadges = (ctx: CanvasRenderingContext2D, activeMods: readonly Pick<ModDefinition, 'shortName' | 'color'>[], centerX: number, y: number): void => {
  ctx.save();

  const modsContainerHeight = 30;
  const modsPadding = 8;

  // Measured in the font the badges are drawn in, or their widths don't fit the text
  ctx.font = getFont(16, 'bold', 'system');
  const modSpacing = 8;
  let totalModsWidth = 0;

  activeMods.forEach((mod, index) => {
    const textWidth = ctx.measureText(mod.shortName).width;
    totalModsWidth += textWidth + (modsPadding * 2);
    if (index < activeMods.length - 1) totalModsWidth += modSpacing;
  });

  let currentX = centerX - totalModsWidth / 2;

  activeMods.forEach((mod) => {
    const textWidth = ctx.measureText(mod.shortName).width;
    const modWidth = textWidth + (modsPadding * 2);

    ctx.globalAlpha = 1.0;

    ctx.fillStyle = mod.color || '#808080';

    ctx.fillRect(currentX, y, modWidth, modsContainerHeight);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const textX = currentX + modWidth / 2;
    const textY = y + modsContainerHeight / 2;

    ctx.strokeText(mod.shortName, textX, textY);
    ctx.fillText(mod.shortName, textX, textY);

    currentX += modWidth + modSpacing;
  });

  ctx.restore();
};

// Unranked mod rows from the run's own mods and values (gameplayConfig.ts)
export const unrankedModsOf = (engineState: Pick<EngineRunState, 'gameplayConfig' | 'placementSeed'>): string[] => {
  const config = engineState.gameplayConfig;
  return config ? unrankedModLabels(config.mods, modSettingsOf(config, engineState.placementSeed)) : [];
};

// Score, max combo and the judgment counts, under the pp line
export function drawScoreStatsGrid(ctx: CanvasRenderingContext2D, { animProgress, positions, ppY, scoreData, rank, isReplayMode, replayData }: ScoreStatsGridDraw): void {
  const statsDelay = Math.max(0, (animProgress - 0.7) / 0.3);
  ctx.globalAlpha = statsDelay;

  const lineHeight = 40;

  ctx.font = getFont(28, 'bold');
  ctx.fillStyle = COLORS.text;
  ctx.textAlign = 'center';
  const scoreY = ppY + 55;
  ctx.fillText(scoreData.score.toLocaleString(), positions.center.x, scoreY);

  const gridStatsY = scoreY + 65;
  const leftColumnX = positions.center.x - 190;
  const rightColumnX = positions.center.x + 40;

  ctx.font = getFont(20);
  ctx.textAlign = 'left';

  ctx.fillStyle = COLORS.textSecondary;
  ctx.fillText('Max combo:', leftColumnX, gridStatsY);
  ctx.fillText('Perfect:', leftColumnX, gridStatsY + lineHeight);
  ctx.fillText('Good:', leftColumnX, gridStatsY + lineHeight * 2);

  ctx.fillStyle = COLORS.text;
  ctx.textAlign = 'right';
  const leftValueX = leftColumnX + 160;
  ctx.fillText(`${scoreData.maxCombo}x`, leftValueX, gridStatsY);
  ctx.fillText(scoreData.judgmentCounts.perfect?.toString() || '0', leftValueX, gridStatsY + lineHeight);
  ctx.fillText(scoreData.judgmentCounts.good?.toString() || '0', leftValueX, gridStatsY + lineHeight * 2);

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.textSecondary;
  const totalCatch = (scoreData.judgmentCounts.caught || 0) + (scoreData.judgmentCounts.catch_miss || 0);
  const hasCatchNotes = totalCatch > 0;
  ctx.fillText(hasCatchNotes ? 'Caught:' : 'Grade:', rightColumnX, gridStatsY);
  ctx.fillText('Ok:', rightColumnX, gridStatsY + lineHeight);
  ctx.fillText('Miss:', rightColumnX, gridStatsY + lineHeight * 2);

  ctx.fillStyle = COLORS.text;
  ctx.textAlign = 'right';
  const rightValueX = rightColumnX + 110;
  ctx.fillText(hasCatchNotes ? `${scoreData.judgmentCounts.caught || 0}` : rank.rank, rightValueX, gridStatsY);
  ctx.fillText(scoreData.judgmentCounts.ok?.toString() || '0', rightValueX, gridStatsY + lineHeight);
  const totalMisses = (scoreData.judgmentCounts.miss || 0) + (scoreData.judgmentCounts.catch_miss || 0);
  ctx.fillText(totalMisses.toString(), rightValueX, gridStatsY + lineHeight * 2);

  if (isReplayMode && replayData?.score?.date) {
    ctx.fillStyle = '#666';
    ctx.font = getFont(14);
    ctx.textAlign = 'center';
    const dateStr = new Date(replayData.score.date).toLocaleString();
    ctx.fillText(`Played on ${dateStr}`, positions.center.x, gridStatsY + lineHeight * 3 + 30);
  }
}

// The columns next to the stats, which fade in along with them
export function drawScoreScreenSidePanels(ctx: CanvasRenderingContext2D, {
  animProgress, positions, slideOffset, scoreData, engineRef, difficulty,
  showKeyHeatmap, customKeysConfig, keyStats, keysAccuracy, activeSkin, hoveredKey
}: SidePanelsDraw): void {
  // The left column and the charts all fade in with the stats
  const sideDelay = Math.max(0, (animProgress - 0.7) / 0.3);

  // ScoreV2 (experimental), shown above the unranked mods label
  if (settingsManager.get('ui.scoreV2')) {
    ctx.globalAlpha = sideDelay;
    ctx.textAlign = 'left';
    ctx.font = getFont(30, 'bold');
    ctx.fillStyle = COLORS.textSecondary;
    ctx.fillText(`ScoreV2: ${scoreV2ToDisplay(scoreData.scoreV2)}`, 30, 236 + slideOffset * 0.4);
    ctx.globalAlpha = 1;
  }

  const unrankedMods = unrankedModsOf(engineRef.current.state);

  if (unrankedMods.length > 0) {
    ctx.globalAlpha = sideDelay;

    const unrankedX = 30;
    const unrankedY = UNRANKED_LIST_TOP + slideOffset * 0.4;

    ctx.textAlign = 'left';
    ctx.font = getFont(30, 'bold');
    ctx.fillStyle = COLORS.textSecondary;
    ctx.fillText('Unranked mods:', unrankedX, unrankedY);

    ctx.font = getFont(26);
    ctx.fillStyle = COLORS.text;
    unrankedMods.forEach((mod, i) => {
      ctx.fillText(mod, unrankedX, unrankedY + UNRANKED_FIRST_ROW + i * UNRANKED_ROW_HEIGHT);
    });
  }

  const showResultsScreenStats = settingsManager.get('ui.showResultsScreenStats');
  if (showResultsScreenStats && scoreData.hitErrors && scoreData.hitErrors.length > 0 && positions.centerRight) {
    ctx.globalAlpha = sideDelay;

    // The play's own rate, not the speed someone watches autoplay or a replay at
    const playbackRate = getNativePlaybackRate(engineRef.current.state);
    const realTimeErrors = playbackRate !== 1
      ? scoreData.hitErrors.map(e => e / playbackRate)
      : scoreData.hitErrors;
    const hitStats = hitErrorStats(realTimeErrors);
    // The OD the play was judged with, the map's or its Custom OD mod's
    const od = difficulty ? resolveOD(difficulty, engineRef.current.state.gameplayConfig) : 5;

    const histogramWidth = 520;
    const histogramHeight = 220;
    const histogramX = positions.centerRight.x - histogramWidth - 10;
    const histogramY = 280 + slideOffset * 0.4;

    drawHitErrorHistogram(ctx, realTimeErrors, histogramX, histogramY, histogramWidth, histogramHeight, od, playbackRate);

    const histogramCenterX = histogramX + histogramWidth / 2;
    const statsY = histogramY + histogramHeight + 30;

    ctx.textAlign = 'center';
    ctx.font = getFont(16);
    ctx.fillStyle = COLORS.textSecondary;

    ctx.fillText(`UR: ${hitStats.ur.toFixed(2)}`, histogramCenterX, statsY);

    ctx.fillText(`Avg: ${(-hitStats.avg).toFixed(1)}ms`, histogramCenterX, statsY + 22);

    if (scoreData.judgmentHistory && scoreData.judgmentHistory.length > 1) {
      drawAccuracyOverTime(ctx, scoreData.judgmentHistory, histogramX, statsY + 50, histogramWidth, 220, playbackRate);
    }
  }

  // Accuracy for each key, in the left column
  if (showResultsScreenStats && showKeyHeatmap) {
    ctx.globalAlpha = sideDelay;
    const { panel, layout } = keyHeatmapAt(customKeysConfig, unrankedMods.length, slideOffset);
    // The same kind of panel the histogram and accuracy graph sit in
    drawChartPanel(ctx, panel);
    drawKeyHeatmap(ctx, {
      layout,
      stats: keyStats,
      overallAccuracy: keysAccuracy,
      keyStyle: miniKeyStyle(activeSkin),
      shapeType: settingsManager.get('visual.shapeType'),
      cornerRadius: settingsManager.get('visual.cornerRadius'),
      hoveredKey
    });
  }
}
