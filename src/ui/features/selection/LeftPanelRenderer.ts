// Song select's left panel
// Every rect comes from layout.ts, the same as the hit-tester's

import { leftPanelChrome, leaderboardArea, leftPanelFlow, leaderboardRows, mapperLink, mapperNameOf, MAPPER_PREFIX } from './layout';
import { drawText, drawStarRatingPill, drawStatusPill, drawVideoPill, drawKeyModePill, statusPillHeight, measureMapperText, measureTextWidth } from './DrawingUtils';
import { keyCountOf, keyModeGroups } from '../../../core/systems/maps/keyMode';
import { formatTime } from '../../../lib/utils/ui/formatTime';
import { s, sf, getPanelYPosition } from '../../uiScaling';
import { UI_FONT } from '../../../constants/fonts';
import { BOARD_SORT_OPTIONS } from './selectionConstants';
import { drawRoundedRect } from '../../../core/rendering/canvasDrawing';
import { drawIcon } from '../../../core/rendering/canvasIcons';
import { drawLeaderboardEntry } from './LeaderboardEntryRenderer';
import { getThemeColor } from '../../../core/rendering/themeColors';
import { getModdedStarRating } from '../../../core/systems/maps/starRatingHelpers';
import { liveRunMods } from '../../../core/play/liveMods';
import { isRateModified } from '../../../core/systems/mods/runMods';
import { controlColors, drawDropdownOptions, drawToggle, starPillOptions } from './panelChrome';
import { odDisplay, rateAdjustedLengthAndBpm } from './panelStats';
import type { DifficultyStats } from '../../../core/systems/maps/difficultyStats';
import type { ModDefinition } from '../../../core/systems/mods/modsSystem';
import type { RunMods } from '../../../core/systems/mods/runMods';
import type { LeftPanelChrome, LeftPanelFlow } from './layout';
import type { HoverTarget } from './hitTest';
import type { BoardSort } from './selectionConstants';
import type { LeaderboardMode } from '../../../hooks/selection/useSelectionStore';
import type { SelectionBoardRow } from '../../../hooks/selection/useScoreManagement';
import type { RenderDifficulty, RenderMap } from '../../../hooks/selection/useMapsForRender';

// A difficulty's counts, or zeros if it doesn't have any
type PanelStats = Omit<DifficultyStats, 'tapCount' | 'catchCount'> & { tapCount?: number; catchCount?: number; noteCount?: number };

interface LeftPanelDeps {
  canvas: HTMLCanvasElement | null;
  map: RenderMap | null;
  selectedDifficulty: number;
  isDifficultyReadyToPlay: boolean;
  activeMods: readonly (ModDefinition | undefined)[];
  leaderboardMode: LeaderboardMode;
  leaderboardSort: BoardSort;
  showBoardSortDropdown: boolean;
  boardModsOnly: boolean;
  hoveredElement: HoverTarget | null;
  leaderboardScores: readonly SelectionBoardRow[];
  leaderboardScrollOffset: number;
  scoresLoading: boolean;
  scoresError: string;
  backgroundImage: HTMLImageElement | null;
  blurFactor: number;
}

const EMPTY_STATS: PanelStats = { noteCount: 0, holdCount: 0, typingCount: 0, length: 0 };

const drawMapInfo = (ctx: CanvasRenderingContext2D, { map, x, padding, flow, hoveredElement }: {
  map: RenderMap; x: number; padding: number; flow: LeftPanelFlow; hoveredElement: HoverTarget | null;
}) => {
  const songTitle = map.songName || 'Unknown Song';
  const titleFont = sf(24, UI_FONT, 'bold');
  const titleTextWidth = measureTextWidth(ctx, songTitle, titleFont);

  drawText(ctx, songTitle, x + padding, flow.titleY, titleFont, '#ffffff');

  if (map.hasVideo) {
    drawVideoPill(ctx, x + padding + titleTextWidth + s(10), flow.titleY + s(5));
  }

  drawText(ctx, `by ${map.artistName || 'Unknown Artist'}`, x + padding, flow.artistY, sf(16), '#cccccc');

  const mapperName = mapperNameOf(map);
  const isMapperHovered = hoveredElement === 'mapper';
  const link = mapperLink({
    x, padding, mapperY: flow.mapperY, mapperName, s, measure: (t: string) => measureMapperText(ctx, t),
  });

  drawText(ctx, MAPPER_PREFIX, link.prefixX, flow.mapperY, sf(14), '#aaaaaa');
  drawText(ctx, mapperName, link.nameX, flow.mapperY, sf(14), isMapperHovered ? '#ffffff' : '#aaaaaa');

  if (isMapperHovered) {
    // Only underline the mapper's name
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(link.nameX, flow.mapperY + s(12));
    ctx.lineTo(link.nameX + link.nameWidth, flow.mapperY + s(12));
    ctx.stroke();
    ctx.restore();
  }
};

const drawDifficultyStats = (ctx: CanvasRenderingContext2D, { map, difficulty, run, x, padding, flow }: {
  map: RenderMap; difficulty: RenderDifficulty; run: RunMods; x: number; padding: number; flow: LeftPanelFlow;
}) => {
  const stats: PanelStats = difficulty.stats || EMPTY_STATS;

  const adjustedStars = getModdedStarRating(difficulty, map, run);
  drawStarRatingPill(ctx, x + padding, flow.difficultyNameY + s(8), adjustedStars,
    starPillOptions(isRateModified(run)));

  drawText(ctx, `${difficulty.name || 'Unknown'}`, x + s(85), flow.difficultyNameY + s(8), sf(14, UI_FONT, 'bold'), '#ffffff', 'left', 'middle');

  const statFont = sf(13);
  const statGap = s(12);
  const statItems = [
    `Taps: ${stats.tapCount ?? stats.noteCount ?? 0}`,
    `Holds: ${stats.holdCount}`,
    `Typing: ${stats.typingCount}`,
  ];
  if ((stats.catchCount || 0) > 0) {
    statItems.push(`Catch: ${stats.catchCount}`);
  }
  ctx.font = statFont;
  let statX = x + padding;
  for (const item of statItems) {
    drawText(ctx, item, statX, flow.difficultyStatsY, statFont, '#cccccc');
    statX += ctx.measureText(item).width + statGap;
  }

  const od = odDisplay(difficulty, run);
  drawText(ctx, od.text, statX, flow.difficultyStatsY, sf(13), od.color);
};

const drawBoardControls = (ctx: CanvasRenderingContext2D, { chrome, toggleY, leaderboardMode, leaderboardSort, showBoardSortDropdown, boardModsOnly, hoveredElement }: {
  chrome: LeftPanelChrome; toggleY: number; leaderboardMode: LeaderboardMode; leaderboardSort: BoardSort;
  showBoardSortDropdown: boolean; boardModsOnly: boolean; hoveredElement: HoverTarget | null;
}) => {
  const { toggles, boardSort, modsOnly } = chrome;
  const toggleHeight = toggles.global.height;

  drawToggle(ctx, toggles.global, 'Global', leaderboardMode === 'global', hoveredElement === 'leaderboard-global');
  drawToggle(ctx, toggles.local, 'Local', leaderboardMode === 'local', hoveredElement === 'leaderboard-local');

  // Its options get drawn last
  const sortBox = boardSort.dropdown;
  const sortColors = controlColors(hoveredElement === 'board-sort-dropdown');
  drawText(ctx, 'Sort by:', boardSort.labelX, toggleY + toggleHeight / 2, sf(12), '#ffffff', 'right', 'middle');
  drawRoundedRect(ctx, sortBox.x, sortBox.y, sortBox.width, sortBox.height, s(6), sortColors.bg, sortColors.border);
  const sortLabel = BOARD_SORT_OPTIONS.find(option => option.value === leaderboardSort)?.label || 'Score';
  drawText(ctx, sortLabel, sortBox.x + s(10), sortBox.y + sortBox.height / 2, sf(12), '#ffffff', 'left', 'middle');
  drawIcon(ctx, showBoardSortDropdown ? 'chevron-up' : 'chevron-down', sortBox.x + sortBox.width - s(12), sortBox.y + sortBox.height / 2, s(8), '#aaaaaa');

  drawToggle(ctx, modsOnly, 'Selected mods', boardModsOnly, hoveredElement === 'board-mods-toggle');
};

const drawLoadingSpinner = (ctx: CanvasRenderingContext2D, centerX: number, centerY: number) => {
  drawText(ctx, 'Loading scores...', centerX, centerY - s(10), sf(16), '#ffffff', 'center', 'middle');

  const spinnerRadius = s(15);
  const spinnerY = centerY + s(20);
  const time = Date.now() / 1000;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = s(3);
  ctx.beginPath();
  ctx.arc(centerX, spinnerY, spinnerRadius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = s(3);
  ctx.beginPath();
  ctx.arc(centerX, spinnerY, spinnerRadius, time * 2 % (Math.PI * 2), (time * 2 + Math.PI * 0.5) % (Math.PI * 2));
  ctx.stroke();
};

// deps.selectedDifficulty is an index into the list as drawn
// blurFactor is the blur setting, from 0 to 3
export const createDrawLeftPanel = (deps: LeftPanelDeps): ((ctx: CanvasRenderingContext2D) => void) => {
  const {
    canvas, map, selectedDifficulty, isDifficultyReadyToPlay, activeMods,
    leaderboardMode, leaderboardSort, showBoardSortDropdown, boardModsOnly,
    hoveredElement, leaderboardScores, leaderboardScrollOffset, scoresLoading,
    scoresError, backgroundImage, blurFactor
  } = deps;

  return (ctx) => {
    if (!canvas || !map) return;

    const y = getPanelYPosition();
    const { width: panelWidth, x, padding } = leftPanelChrome({ toggleY: 0, s });

    const currentDiff = map.difficulties?.[selectedDifficulty];
    // The hit-tester and the leaderboard positioning use this too
    const flow = leftPanelFlow({
      panelY: y,
      hasDifficulty: !!currentDiff,
      showDifficultyStats: !!currentDiff && isDifficultyReadyToPlay,
      s
    });

    drawRoundedRect(ctx, x, y, panelWidth, flow.panelHeight, [0, s(12), s(12), 0], getThemeColor('--bg-secondary'), getThemeColor('--border-subtle'));

    const statusWidth = drawStatusPill(ctx, x + padding, flow.statusPillY, map.status);
    // The selected difficulty's key mode, shown on any map that isn't all 30K
    if (currentDiff && keyModeGroups(map.difficulties)) {
      drawKeyModePill(ctx, x + padding + statusWidth + s(8), flow.statusPillY, keyCountOf(currentDiff),
        { heightPx: statusPillHeight(), fontSize: 13 });
    }
    drawMapInfo(ctx, { map, x, padding, flow, hoveredElement });

    const run = liveRunMods(currentDiff, { activeMods });

    if (currentDiff) {
      const stats: PanelStats = currentDiff.stats || EMPTY_STATS;
      const { length, bpm } = rateAdjustedLengthAndBpm(stats.length, map.bpm, run);
      const displayText = `⏱ ${formatTime(length)}   ♪ ${bpm ? Math.round(bpm) : '?'} BPM`;
      drawText(ctx, displayText, x + padding, flow.infoY, sf(14), '#94a3b8');
    }

    if (currentDiff && isDifficultyReadyToPlay) {
      drawDifficultyStats(ctx, { map, difficulty: currentDiff, run, x, padding, flow });
    }

    drawText(ctx, 'Leaderboard', x + s(25), flow.leaderboardTitleY, sf(18, UI_FONT, 'bold'), '#ffffff');

    // The same rects the hit-tester uses
    const chrome = leftPanelChrome({ toggleY: flow.toggleY, s });
    drawBoardControls(ctx, {
      chrome, toggleY: flow.toggleY, leaderboardMode, leaderboardSort, showBoardSortDropdown, boardModsOnly, hoveredElement
    });

    // Stops before the bottom-bar buttons
    const { height: fullPanelHeight } =
      leaderboardArea({ canvasHeight: canvas.offsetHeight, panelY: getPanelYPosition(), s });
    const leaderboardY = flow.leaderboardY;
    const leaderboardHeight = fullPanelHeight - (leaderboardY - y);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x + s(25), leaderboardY + s(5), panelWidth - s(50), leaderboardHeight - s(10));
    ctx.clip();

    // The same rows the hit-tester works out hover from
    const { rows: scoreRows, totalHeight: totalScoresHeight } = leaderboardRows({
      count: leaderboardScores.length, panelX: x, panelWidth, leaderboardY,
      leaderboardHeight, scrollOffset: leaderboardScrollOffset, s
    });

    const centerX = x + panelWidth / 2;
    const centerY = leaderboardY + leaderboardHeight / 2;
    if (scoresLoading) {
      drawLoadingSpinner(ctx, centerX, centerY);
    } else if (scoresError) {
      drawText(ctx, 'Failed to load scores', centerX, centerY, sf(16), '#ff6b6b', 'center', 'middle');
    } else if (leaderboardScores.length === 0) {
      const emptyMessage = boardModsOnly
        ? 'No scores with the selected mods'
        : (leaderboardMode === 'local' ? 'No local scores' : 'No online scores available');
      drawText(ctx, emptyMessage, centerX, centerY, sf(16), '#aaaaaa', 'center', 'middle');
    } else {
      scoreRows.forEach(row => {
        if (!row.visible) return;
        drawLeaderboardEntry(ctx, {
          x: row.x,
          y: row.y,
          width: row.width,
          height: row.height,
          score: leaderboardScores[row.index],
          index: row.index,
          hoveredElement,
          backgroundImage,
          blurFactor,
          canvasWidth: canvas.offsetWidth,
          canvasHeight: canvas.offsetHeight,
        });
      });
    }

    ctx.restore();

    if (leaderboardScores.length > 0 && !scoresLoading && !scoresError) {
      if (leaderboardScrollOffset > 0) {
        drawIcon(ctx, 'chevron-up', centerX, leaderboardY + s(10), s(14), '#ffffff');
      }

      const maxLeaderboardScroll = Math.max(0, totalScoresHeight - leaderboardHeight + s(20));
      if (leaderboardScrollOffset < maxLeaderboardScroll) {
        drawIcon(ctx, 'chevron-down', centerX, leaderboardY + leaderboardHeight - s(15), s(14), '#ffffff');
      }
    }

    // Drawn over the top of the board
    if (showBoardSortDropdown) {
      const { dropdown, optionHeight, optionsY } = chrome.boardSort;
      drawDropdownOptions(ctx, {
        box: dropdown,
        optionsY,
        optionHeight,
        options: BOARD_SORT_OPTIONS.map(option => ({ label: option.label, selected: option.value === leaderboardSort })),
        hoverPrefix: 'board-sort-option-',
        hoveredElement,
        font: sf(12)
      });
    }
  };
};
