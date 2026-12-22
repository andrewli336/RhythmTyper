// Doesn't use React, the canvas or window, so the renderer and hit-tester can share it
// That way what's drawn and what's clickable can't drift apart

import { LAYOUT_SPACING } from './selectionConstants';
import { isInsideElement } from '../../../core/rendering/canvasUtility';
import type { Rect } from '../../../constants/ui/editorElements';

// Scales a length, usually uiScaling.s, or `v => v` for unscaled units
export type Scale = (value: number) => number;

// How we identify a map: its mapsetId for a library map, or its id for an online row
export interface MapIdentity {
  mapsetId?: string | null;
  id?: string | null;
}

export const getMapId = (map: MapIdentity | null | undefined): string | null | undefined => map?.mapsetId || map?.id;

// What the list layout needs from a row: its map, whether it's a card for a single
// difficulty, and its difficulty ids
export interface ListRowSource extends MapIdentity {
  _isDifficultyEntry?: boolean;
  difficulties?: readonly { diffId?: string }[];
}

interface ListDifficultyRow {
  diffIndex: number;
  diffId: string | undefined;
  y: number;
  height: number;
}

interface ListRow {
  filteredIndex: number;
  mapId: string | null | undefined;
  isDifficultyCard: boolean;
  y: number;
  cardHeight: number;
  height: number;
  difficulties: ListDifficultyRow[];
}

interface ListRowsArgs {
  filteredMaps?: readonly ListRowSource[];
  selectedMapId?: string | null;
  listTop?: number;
  scrollOffset?: number;
  cardHeight: number;
  difficultyHeight: number;
}

type ListHit =
  | { type: 'difficulty'; filteredIndex: number; diffIndex: number; diffId: string | undefined }
  | { type: 'map'; filteredIndex: number; diffId?: undefined };

const DIFFICULTY_CARD_SCALE = 1.08;

// The list's vertical layout
// `selectedMapId` is an id, not a position
export function listRows({
  filteredMaps = [], selectedMapId = null, listTop = 0, scrollOffset = 0, cardHeight,
  difficultyHeight
}: ListRowsArgs): ListRow[] {
  const rows: ListRow[] = [];
  let y = listTop - scrollOffset;

  for (let filteredIndex = 0; filteredIndex < filteredMaps.length; filteredIndex++) {
    const map = filteredMaps[filteredIndex];
    const mapId = getMapId(map);
    const isDifficultyCard = !!map._isDifficultyEntry;

    // A single-difficulty card never expands, since it already shows just one difficulty
    const isExpanded = !isDifficultyCard && mapId != null && mapId === selectedMapId;

    const thisCardHeight = isDifficultyCard
      ? Math.round(cardHeight * DIFFICULTY_CARD_SCALE)
      : cardHeight;

    const difficulties = isExpanded
      ? (map.difficulties ?? []).map((difficulty, diffIndex) => ({
          diffIndex,
          diffId: difficulty.diffId,
          y: y + thisCardHeight + diffIndex * difficultyHeight,
          height: difficultyHeight
        }))
      : [];

    const height = thisCardHeight + difficulties.length * difficultyHeight;

    rows.push({ filteredIndex, mapId, isDifficultyCard, y, cardHeight: thisCardHeight, height, difficulties });
    y += height;
  }

  return rows;
}

// Lays out as if the map in row `targetIndex` were already selected
// The selection may still point at the previous map, which would overshoot
export function rowCentreY({ filteredMaps = [], targetIndex, difficultyIndex = null, cardHeight, difficultyHeight }: {
  filteredMaps?: readonly ListRowSource[]; targetIndex: number; difficultyIndex?: number | null;
  cardHeight: number; difficultyHeight: number;
}): number | null {
  const target = filteredMaps[targetIndex];
  if (!target) return null;
  const row = listRows({
    filteredMaps,
    selectedMapId: getMapId(target),
    cardHeight,
    difficultyHeight
  })[targetIndex];
  if (!row.isDifficultyCard && difficultyIndex !== null && difficultyIndex >= 0) {
    return row.y + (difficultyIndex + 0.5) * difficultyHeight;
  }
  return row.y + row.cardHeight / 2;
}

export function listTotalHeight(args: ListRowsArgs): number {
  return listRows({ ...args, listTop: 0, scrollOffset: 0 })
    .reduce((total, row) => total + row.height, 0);
}

// Difficulty bars take priority over the card they hang off
export function hitTestList(rows: readonly ListRow[], { x, y, panelX, panelWidth, listTop, listHeight }: {
  x: number; y: number; panelX: number; panelWidth: number; listTop: number; listHeight: number;
}): ListHit | null {
  if (x < panelX || x > panelX + panelWidth) return null;

  const listBottom = listTop + listHeight;
  // The list is clipped, so only rows that are at least partly in the viewport can be hit
  const visible = (top: number, height: number) => top + height > listTop && top < listBottom;

  for (const row of rows) {
    for (const difficulty of row.difficulties) {
      if (y >= difficulty.y && y <= difficulty.y + difficulty.height && visible(difficulty.y, difficulty.height)) {
        return { type: 'difficulty', filteredIndex: row.filteredIndex, diffIndex: difficulty.diffIndex, diffId: difficulty.diffId };
      }
    }
    if (y >= row.y && y <= row.y + row.cardHeight && visible(row.y, row.cardHeight)) {
      return { type: 'map', filteredIndex: row.filteredIndex };
    }
  }

  return null;
}

// `s` is passed in so this doesn't depend on the shared scaling object
// Pass `v => v` for unscaled units
export interface LeftPanelFlow {
  statusPillY: number;
  titleY: number;
  artistY: number;
  mapperY: number;
  infoY: number;
  difficultyNameY: number;
  difficultyStatsY: number;
  leaderboardTitleY: number;
  toggleY: number;
  leaderboardY: number;
  panelHeight: number;
}

export function leftPanelFlow({ panelY, hasDifficulty, showDifficultyStats, s }: {
  panelY: number; hasDifficulty: boolean; showDifficultyStats: boolean; s: Scale;
}): LeftPanelFlow {
  let y = panelY + s(LAYOUT_SPACING.CONTENT_START);

  const statusPillY = y - s(8); // The pill is drawn across the text baseline
  const titleY = y + s(LAYOUT_SPACING.STATUS_PILL);
  const artistY = titleY + s(LAYOUT_SPACING.TITLE);
  const mapperY = artistY + s(LAYOUT_SPACING.ARTIST);

  y = mapperY + s(LAYOUT_SPACING.MAPPER);
  const infoY = y; // Length and BPM, which only show when a difficulty is selected
  if (hasDifficulty) y += s(LAYOUT_SPACING.BPM_LENGTH);

  y += s(LAYOUT_SPACING.AFTER_INFO);

  const difficultyNameY = y;
  const difficultyStatsY = y + s(LAYOUT_SPACING.DIFF_NAME);
  if (showDifficultyStats) {
    y = difficultyStatsY + s(LAYOUT_SPACING.DIFF_STATS) + s(LAYOUT_SPACING.DIFF_BOTTOM);
  } else {
    y += s(LAYOUT_SPACING.NO_DIFF_SPACING);
  }

  const leaderboardTitleY = y;
  const toggleY = leaderboardTitleY + s(LAYOUT_SPACING.LEADERBOARD_TITLE);
  const leaderboardY = toggleY + s(LAYOUT_SPACING.TOGGLE_HEIGHT) + s(LAYOUT_SPACING.TOGGLE_MARGIN);

  return {
    statusPillY, titleY, artistY, mapperY, infoY,
    difficultyNameY, difficultyStatsY,
    leaderboardTitleY, toggleY, leaderboardY,
    panelHeight: leaderboardY - panelY
  };
}

const RIGHT_PANEL_WIDTH = 550;

// The right panel, lined up with the canvas's right edge
export function rightPanelRect({ canvasWidth, s }: { canvasWidth: number; s: Scale }): { x: number; width: number } {
  const width = s(RIGHT_PANEL_WIDTH);
  return { x: canvasWidth - width, width };
}

// Right panel controls (search, sort, collection, upload) and where their dropdowns open
interface RightPanelChrome {
  panelWidth: number;
  labelX: number;
  search: Rect;
  sort: Rect;
  collectionLabelX: number;
  collection: Rect;
  upload: Rect;
  optionHeight: number;
  optionsY: number;
  panelHeight: number;
}

export function rightPanelChrome({ panelX, panelY, s }: { panelX: number; panelY: number; s: Scale }): RightPanelChrome {
  const padding = s(15);
  const panelWidth = s(RIGHT_PANEL_WIDTH);

  const search: Rect = {
    x: panelX + padding,
    y: panelY + padding,
    width: panelWidth - padding - s(5), // Trimmed so it stops a bit before the edge
    height: s(50)
  };

  const rowY = search.y + search.height + s(10);
  const rowHeight = s(40);

  const sort: Rect = { x: panelX + padding + s(65), y: rowY, width: s(120), height: rowHeight };
  const collectionLabelX = sort.x + sort.width + s(15);
  const collection: Rect = { x: collectionLabelX + s(90), y: rowY, width: s(120), height: rowHeight };
  const upload: Rect = { x: collection.x + collection.width + s(10), y: rowY, width: s(100), height: rowHeight };

  return {
    panelWidth,
    labelX: panelX + padding, // "Sort by:" sits to the left of the sort dropdown
    search,
    sort,
    collectionLabelX,
    collection,
    upload,
    optionHeight: s(30),
    optionsY: rowY + rowHeight + s(2),
    panelHeight: rowY + rowHeight + s(10) - panelY
  };
}

export const inRect = (rect: Rect, x: number, y: number): boolean => isInsideElement({ x, y }, rect);

export const MAPPER_PREFIX = 'mapped by ';
export const mapperNameOf = (map: { mapper?: string } | null | undefined): string => map?.mapper || 'Unknown Mapper';

// `measure` gives a string's width in the "mapped by" line's font
interface MapperLink {
  prefixX: number;
  nameX: number;
  nameWidth: number;
  rect: Rect;
}

export function mapperLink({ x, padding, mapperY, mapperName, measure, s }: {
  x: number; padding: number; mapperY: number; mapperName: string; measure: (text: string) => number; s: Scale;
}): MapperLink {
  const prefixWidth = measure(MAPPER_PREFIX);
  const nameX = x + padding + prefixWidth;
  const nameWidth = measure(mapperName);
  return {
    prefixX: x + padding,
    nameX,
    nameWidth,
    rect: { x: nameX, y: mapperY - s(5), width: nameWidth, height: s(25) },
  };
}

interface LeaderboardRow extends Rect {
  index: number;
  visible: boolean;
}

export function leaderboardRows({ count, panelX, panelWidth, leaderboardY, leaderboardHeight, scrollOffset = 0, s }: {
  count: number; panelX: number; panelWidth: number; leaderboardY: number; leaderboardHeight: number;
  scrollOffset?: number; s: Scale;
}): { rows: LeaderboardRow[]; totalHeight: number } {
  const height = s(55);
  const x = panelX + s(25);
  const width = panelWidth - s(50);
  const top = leaderboardY + s(10) - scrollOffset; // The content sits a little inside the area

  const rows: LeaderboardRow[] = [];
  for (let index = 0; index < count; index++) {
    const y = top + index * height;
    rows.push({
      index, x, y, width, height,
      visible: y + height > leaderboardY && y < leaderboardY + leaderboardHeight
    });
  }

  return { rows, totalHeight: count * height };
}

export const hitTestLeaderboard = (rows: readonly LeaderboardRow[], x: number, y: number): number => {
  const row = rows.find(r => r.visible && inRect({ ...r, height: r.height - 1 }, x, y));
  return row ? row.index : -1;
};

// Left panel controls: width, Global/Local toggles, board sort dropdown and mods toggle
export interface LeftPanelChrome {
  x: number;
  width: number;
  padding: number;
  toggles: { global: Rect; local: Rect };
  modsOnly: Rect;
  boardSort: { dropdown: Rect; labelX: number; optionHeight: number; optionsY: number };
}

export function leftPanelChrome({ toggleY, s }: { toggleY: number; s: Scale }): LeftPanelChrome {
  const width = s(545);
  const padding = s(25);
  const toggleWidth = s(60);
  const toggleHeight = s(LAYOUT_SPACING.TOGGLE_HEIGHT);
  const globalX = padding;
  const modsWidth = s(95);
  const modsX = width - padding - modsWidth;
  const sortX = modsX - s(10) - modsWidth;

  return {
    x: 0,
    width,
    padding,
    toggles: {
      global: { x: globalX, y: toggleY, width: toggleWidth, height: toggleHeight },
      local: { x: globalX + toggleWidth + s(5), y: toggleY, width: toggleWidth, height: toggleHeight },
    },
    // Lined up with the right edge of the leaderboard rows
    modsOnly: { x: modsX, y: toggleY, width: modsWidth, height: toggleHeight },
    // Sized like the mods toggle, with "Sort by:" right-aligned at labelX
    // Its options drop down over the board
    boardSort: {
      dropdown: { x: sortX, y: toggleY, width: modsWidth, height: toggleHeight },
      labelX: sortX - s(8),
      optionHeight: s(28),
      optionsY: toggleY + toggleHeight + s(2),
    },
  };
}

// The leaderboard's scroll area, which stops before the bottom-bar buttons
export function leaderboardArea({ canvasHeight, panelY, s }: { canvasHeight: number; panelY: number; s: Scale }): { height: number } {
  const buttonHeight = s(40);
  const buttonMargin = s(10);
  return { height: canvasHeight - panelY - buttonHeight - buttonMargin };
}

// The bottom-bar buttons: Home, Mods, Random
export type BottomBarId = 'home' | 'mods' | 'random';

interface BottomBarButton extends Rect {
  id: BottomBarId;
  label: string;
}

const BOTTOM_BAR_IDS: readonly BottomBarId[] = ['home', 'mods', 'random'];

export function bottomBarButtons({ canvasHeight, s }: { canvasHeight: number; s: Scale }): BottomBarButton[] {
  const height = s(48);
  const width = s(120);
  const spacing = s(12);
  const y = canvasHeight - height;

  return BOTTOM_BAR_IDS.map((id, i) => ({
    id,
    label: id.charAt(0).toUpperCase() + id.slice(1),
    x: i * (width + spacing),
    y,
    width,
    height,
  }));
}

export function emptyLibraryBrowseButton({ canvasWidth, canvasHeight, s }: { canvasWidth: number; canvasHeight: number; s: Scale }): Rect {
  const width = s(280);
  const height = s(56);
  return {
    x: canvasWidth / 2 - width / 2,
    y: canvasHeight / 2 + s(20),
    width,
    height,
  };
}

// Deliberately unscaled, because scaling it changes how it looks
export function errorRetryButton({ canvasWidth, canvasHeight }: { canvasWidth: number; canvasHeight: number }): Rect {
  const width = 200;
  const height = 50;
  return {
    x: canvasWidth / 2 - width / 2,
    y: canvasHeight / 2,
    width,
    height,
  };
}
