// What's under a point, for both hover and click
// Both use the rects from layout.ts, so a click hits what's drawn as hovered

import {
  emptyLibraryBrowseButton, errorRetryButton, leftPanelChrome, bottomBarButtons, listRows, hitTestList,
  leftPanelFlow, rightPanelRect, rightPanelChrome, inRect, leaderboardRows, hitTestLeaderboard, mapperLink,
  mapperNameOf
} from './layout';
import { SORT_OPTIONS, BOARD_SORT_OPTIONS } from './selectionConstants';
import type { Rect } from '../../../constants/ui/editorElements';
import type { BottomBarId, ListRowSource, Scale } from './layout';

// The things the pointer can be over, by the id that hover and click both use for them
type HoverId =
  | BottomBarId
  | 'retry-button' | 'search' | 'sort-dropdown' | 'collection-dropdown' | 'uploadRtm' | 'mapper'
  | 'leaderboard-global' | 'leaderboard-local' | 'board-sort-dropdown' | 'board-mods-toggle'
  | `leaderboard-${number}` | `board-sort-option-${number}` | `sort-option-${number}`
  | `collection-option-${number}` | `map-${number}` | `difficulty-${number}-${number}`;

export type HoverTarget = HoverId | { type: 'no-maps-browse-button' };

// Only these change how the left panel looks
export const isLeftPanelHover = (target: HoverTarget | null): boolean =>
  typeof target === 'string' && (target === 'mapper' || target.startsWith('leaderboard-') || target.startsWith('board-'));

// Everything elementAt needs to know about the screen
interface HitTestView {
  s: Scale;
  canvasWidth: number;
  canvasHeight: number;
  loading: boolean;
  error: string | null;
  libraryEmpty: boolean;
  overlayOpen: boolean;
  panelY: number;
  listY: number;
  board: {
    toggleY: number;
    leaderboardY: number;
    leaderboardHeight: number;
    count: number;
    scrollOffset: number;
    sortOpen: boolean;
  };
  mapper: {
    map: { mapper?: string } | null;
    hasDifficulty: boolean;
    showDifficultyStats: boolean;
    measure: ((text: string) => number) | null;
  };
  sortOpen: boolean;
  collectionOpen: boolean;
  collectionCount: number;
  list: {
    filteredMaps: readonly ListRowSource[];
    selectedMapId: string | null;
    scrollOffset: number;
    cardHeight: number;
    difficultyHeight: number;
  };
}

// -1 if there's nothing
const optionAt = (dropdown: Pick<Rect, 'x' | 'width'>, optionsY: number, optionHeight: number, count: number, x: number, y: number): number => {
  if (x < dropdown.x || x > dropdown.x + dropdown.width) return -1;
  if (y < optionsY || y > optionsY + count * optionHeight) return -1;

  const index = Math.floor((y - optionsY) / optionHeight);
  return index >= 0 && index < count ? index : -1;
};

const leftPanelElementAt = (x: number, y: number, view: HitTestView): HoverId | null => {
  const { s, board, mapper } = view;
  let hovered: HoverId | null = null;

  const leftChrome = leftPanelChrome({ toggleY: board.toggleY, s });
  if (x < leftChrome.x || x > leftChrome.x + leftChrome.width) return null;

  if (inRect(leftChrome.toggles.global, x, y)) {
    hovered = 'leaderboard-global';
  } else if (inRect(leftChrome.toggles.local, x, y)) {
    hovered = 'leaderboard-local';
  } else if (inRect(leftChrome.boardSort.dropdown, x, y)) {
    hovered = 'board-sort-dropdown';
  } else if (inRect(leftChrome.modsOnly, x, y)) {
    hovered = 'board-mods-toggle';
  }

  // Goes down the panel the same way the renderer does
  if (mapper.measure && mapper.map) {
    const { mapperY } = leftPanelFlow({
      panelY: view.panelY, hasDifficulty: mapper.hasDifficulty,
      showDifficultyStats: mapper.showDifficultyStats, s
    });
    const link = mapperLink({
      x: leftChrome.x, padding: leftChrome.padding, mapperY, mapperName: mapperNameOf(mapper.map), s,
      measure: mapper.measure,
    });
    if (inRect(link.rect, x, y)) hovered = 'mapper';
  }

  if (y >= board.leaderboardY && y < board.leaderboardY + board.leaderboardHeight) {
    const { rows } = leaderboardRows({
      count: board.count, panelX: leftChrome.x, panelWidth: leftChrome.width,
      leaderboardY: board.leaderboardY, leaderboardHeight: board.leaderboardHeight,
      scrollOffset: board.scrollOffset, s
    });
    const index = hitTestLeaderboard(rows, x, y);
    if (index !== -1) hovered = `leaderboard-${index}`;
  }

  // The open sort options are drawn on top of the board, so they take priority
  if (board.sortOpen) {
    const { dropdown, optionsY, optionHeight } = leftChrome.boardSort;
    const index = optionAt(dropdown, optionsY, optionHeight, BOARD_SORT_OPTIONS.length, x, y);
    if (index !== -1) hovered = `board-sort-option-${index}`;
  }

  return hovered;
};

const rightPanelElementAt = (x: number, y: number, view: HitTestView): HoverId | null => {
  const { s, canvasWidth, canvasHeight, panelY, listY, list } = view;
  const { x: panelX, width: panelWidth } = rightPanelRect({ canvasWidth, s });

  if (x < panelX || x > canvasWidth || y < panelY) return null;

  const { search, sort, collection, upload, optionHeight, optionsY } = rightPanelChrome({ panelX, panelY, s });

  if (inRect(search, x, y)) return 'search';

  // The dropdowns and the upload button are on the same row
  if (y >= sort.y && y <= sort.y + sort.height) {
    if (inRect(sort, x, y)) return 'sort-dropdown';
    if (inRect(collection, x, y)) return 'collection-dropdown';
    if (inRect(upload, x, y)) return 'uploadRtm';
    return null;
  }

  if (view.sortOpen) {
    const index = optionAt(sort, optionsY, optionHeight, SORT_OPTIONS.length, x, y);
    return index !== -1 ? `sort-option-${index}` : null;
  }

  if (view.collectionOpen) {
    const count = view.collectionCount + 1;
    const index = optionAt(collection, optionsY, optionHeight, count, x, y);
    return index !== -1 ? `collection-option-${index}` : null;
  }

  if (x <= panelX + panelWidth && y >= listY) {
    const rows = listRows({
      filteredMaps: list.filteredMaps, selectedMapId: list.selectedMapId, listTop: listY,
      scrollOffset: list.scrollOffset, cardHeight: list.cardHeight,
      difficultyHeight: list.difficultyHeight
    });
    const hit = hitTestList(rows, { x, y, panelX, panelWidth, listTop: listY, listHeight: canvasHeight - listY });
    if (hit?.type === 'difficulty') return `difficulty-${hit.filteredIndex}-${hit.diffIndex}`;
    if (hit?.type === 'map') return `map-${hit.filteredIndex}`;
  }

  return null;
};

// view.overlayOpen means a DOM panel covers the canvas
// Without view.mapper.measure, the mapper link can't be hovered or clicked
export const elementAt = (x: number, y: number, view: HitTestView): HoverTarget | null => {
  const { s, canvasWidth, canvasHeight, loading, error } = view;
  let hovered: HoverTarget | null = null;

  if (error) {
    if (inRect(errorRetryButton({ canvasWidth, canvasHeight }), x, y)) hovered = 'retry-button';
  }

  if (!loading && !error && view.libraryEmpty) {
    if (inRect(emptyLibraryBrowseButton({ canvasWidth, canvasHeight, s }), x, y)) {
      hovered = { type: 'no-maps-browse-button' };
    }
  }

  // Nothing else counts while loading, in the error state, or under an open panel
  if (loading || error || view.overlayOpen) return hovered;

  hovered = leftPanelElementAt(x, y, view) ?? hovered;

  const hitBottomBar = bottomBarButtons({ canvasHeight, s }).find((b) => inRect(b, x, y));
  if (hitBottomBar) hovered = hitBottomBar.id;

  return rightPanelElementAt(x, y, view) ?? hovered;
};
