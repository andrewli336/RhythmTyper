import { s, sf } from '../../uiScaling';
import { getThemeColor } from '../../../core/rendering/themeColors';
import { drawText, drawButton } from '../selection/DrawingUtils';
import { drawLeaderboardEntry } from '../selection/LeaderboardEntryRenderer';
import { createElementRegistry } from './elementRegistry';
import { visibleRowRect } from './resultsLayout';
import { scoreV2ToDisplay } from '../../../core/systems/scoring/scoreV2';
import type { RoomScoreEntry } from './roomResults';
import type { HoverTarget } from '../selection/hitTest';
import type { SelectionBoardRow } from '../../../hooks/selection/useScoreManagement';

interface ResultsRenderState {
  displayEntries: readonly RoomScoreEntry[];
  mapName: string | null;
  hoveredElement: string | null;
  scrollOffset?: number;
  rankByScoreV2?: boolean;
}

const CONTENT_WIDTH = 600;
const ENTRY_HEIGHT = 58;
const ENTRY_GAP = 6;
const BUTTON_HEIGHT = 48;

const registry = createElementRegistry();
const registerElement = registry.register;
export const getElementAtPosition = registry.getAt;

// How far content overflows the view, read by the screen's wheel handler
export declare namespace renderResults {
  let _maxScroll: number | undefined;
}

export function renderResults(ctx: CanvasRenderingContext2D | null, width: number, height: number, state: ResultsRenderState): void {
  if (!ctx) return;

  registry.reset();

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = getThemeColor('--bg-pure') || '#0a0a0f';
  ctx.fillRect(0, 0, width, height);

  const { displayEntries, mapName, hoveredElement, scrollOffset = 0, rankByScoreV2 = false } = state;
  const contentW = s(CONTENT_WIDTH);
  const contentX = Math.round((width - contentW) / 2);

  const btnW = s(160);
  const btnH = s(BUTTON_HEIGHT);
  const btnX = s(20);
  const btnY = s(20);
  const hovered = hoveredElement === 'backToRoom';
  drawButton(ctx, btnX, btnY, btnW, btnH, '← Back to room', hovered, 'rgba(255, 255, 255, 0.08)');
  registerElement('backToRoom', btnX, btnY, btnW, btnH);

  let headerY = s(60);
  const title = 'Results';
  drawText(ctx, title, width / 2, headerY, sf(24, undefined, '700'), getThemeColor('--text-primary') || '#ffffff', 'center', 'top');
  headerY += s(36);

  if (mapName) {
    drawText(ctx, mapName, width / 2, headerY, sf(14), getThemeColor('--text-secondary') || '#aaaaaa', 'center', 'top');
    headerY += s(28);
  }

  headerY += s(10);

  const entryH = s(ENTRY_HEIGHT);
  const gap = s(ENTRY_GAP);
  const totalEntriesHeight = displayEntries.length > 0
    ? displayEntries.length * (entryH + gap) - gap
    : s(100);
  const totalContentHeight = totalEntriesHeight + s(20);
  const availableHeight = height - headerY;
  const maxScroll = Math.max(0, totalContentHeight - availableHeight);

  renderResults._maxScroll = maxScroll;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, headerY, width, height - headerY);
  ctx.clip();

  let y = headerY - scrollOffset;

  if (displayEntries.length === 0) {
    drawText(ctx, 'Waiting for scores...', width / 2, y + s(40), sf(16), getThemeColor('--text-dim') || '#666666', 'center', 'middle');
    y += s(100);
  } else {
    displayEntries.forEach((entry, i) => {
      const score = {
        rank: entry.rank,
        player: entry.username,
        score: rankByScoreV2 ? scoreV2ToDisplay(entry.scoreV2 ?? 0) : (entry.score ?? 0).toLocaleString(),
        accuracy: entry.accuracy,
        maxCombo: entry.maxCombo,
        pp: entry.pp,
        mods: entry.mods,
        grade: entry.grade || '',
        date: entry.finishedAt,
        isCurrentUser: entry.isCurrentUser,
      };

      // Rows are keyed by uid, since live scores reorder between a draw and a click
      // The entry drawer hovers by index, so it gets the index form
      const rowId = `result-${entry.uid}`;
      const rowHover: HoverTarget | null = hoveredElement === rowId ? `leaderboard-${i}` : null;
      // Only part of a row, but the entry drawer only reads these fields
      drawLeaderboardEntry(ctx, {
        x: contentX, y, width: contentW, height: entryH, score: score as Partial<SelectionBoardRow> as SelectionBoardRow, index: i,
        hoveredElement: rowHover
      });
      // Only the part drawn inside the clip can be clicked
      const hit = visibleRowRect(contentX, y, contentW, entryH, headerY, height);
      if (hit) registerElement(rowId, hit.x, hit.y, hit.w, hit.h);
      y += entryH + gap;
    });
  }

  ctx.restore();
}
