// Song select's right panel: search, the sort and collection dropdowns, Upload and the map list
// The rects come from layout.ts

import { listRows, rightPanelRect, rightPanelChrome } from './layout';
import { drawText } from './DrawingUtils';
import { s, sf, getPanelYPosition, getCardHeight, getDifficultyHeight } from '../../uiScaling';
import { drawRoundedRect } from '../../../core/rendering/canvasDrawing';
import { truncateText } from '../../../core/rendering/textFit';
import { drawIcon } from '../../../core/rendering/canvasIcons';
import { getThemeColor } from '../../../core/rendering/themeColors';
import { getMapId } from './selectionHelpers';
import { controlColors, drawDropdownOptions } from './panelChrome';
import type { Rect } from '../../../constants/ui/editorElements';
import type { Collection } from '../../../core/managers/collectionsManager';
import { SORT_OPTIONS } from './selectionConstants';
import type { MapSortBy } from './selectionConstants';
import type { HoverTarget } from './hitTest';
import type { ListEntry } from '../../../hooks/selection/useMapSorting';
import type { DrawMapCard } from './MapCardRenderer';

interface RightPanelDeps {
  ctx: CanvasRenderingContext2D | null;
  canvas: HTMLCanvasElement | null;
  searchQuery: string;
  hoveredElement: HoverTarget | null;
  sortBy: MapSortBy;
  showSortDropdown: boolean;
  getListYPosition: () => number;
  scrollOffset: number;
  filteredMaps: readonly ListEntry[];
  selectedMapId: string | null;
  selectedDifficulty: number;
  drawMapCard: DrawMapCard;
  selectedCollection: string | null;
  showCollectionDropdown: boolean;
  collections: readonly Collection[];
}

const drawDropdownBox = (ctx: CanvasRenderingContext2D, box: Rect, label: string, open: boolean, hovered: boolean, labelY: number) => {
  const { bg, border } = controlColors(hovered);
  drawRoundedRect(ctx, box.x, box.y, box.width, box.height, s(6), bg, border);
  drawText(ctx, label, box.x + s(10), labelY, sf(13), '#ffffff', 'left', 'middle');
  drawIcon(ctx, open ? 'chevron-up' : 'chevron-down', box.x + box.width - s(15), labelY, s(13), '#aaaaaa');
};

// deps.selectedDifficulty is an index into the rendered difficulty list
export const createDrawRightPanel = (deps: RightPanelDeps): (() => void) => {
  const {
    ctx, canvas, searchQuery, hoveredElement, sortBy, showSortDropdown,
    getListYPosition, scrollOffset, filteredMaps, selectedMapId, selectedDifficulty,
    drawMapCard, selectedCollection, showCollectionDropdown, collections
  } = deps;

  return () => {
    if (!ctx || !canvas) return;

    const { x, width: panelWidth } = rightPanelRect({ canvasWidth: canvas.offsetWidth, s });
    const y = getPanelYPosition();

    // The hit-tester uses this too
    const chrome = rightPanelChrome({ panelX: x, panelY: y, s });
    const { search, sort, collection, upload } = chrome;
    const rowMidY = sort.y + sort.height / 2;

    drawRoundedRect(ctx, x, y, panelWidth, chrome.panelHeight, [s(12), 0, 0, s(12)], getThemeColor('--bg-secondary'), getThemeColor('--border-subtle'));

    // Always uses the focused style, since typing always goes into search
    drawRoundedRect(ctx, search.x, search.y, search.width, search.height, s(8),
      'rgba(255, 255, 255, 0.15)', 'rgba(255, 255, 255, 0.4)');
    drawText(ctx, searchQuery || 'Search maps', search.x + s(15), search.y + search.height / 2, sf(14),
      searchQuery ? '#ffffff' : '#aaaaaa', 'left', 'middle');

    drawText(ctx, 'Sort by:', chrome.labelX, rowMidY, sf(14), '#ffffff', 'left', 'middle');
    const currentSortLabel = SORT_OPTIONS.find(option => option.value === sortBy)?.label || 'Name';
    drawDropdownBox(ctx, sort, currentSortLabel, showSortDropdown, hoveredElement === 'sort-dropdown', rowMidY);

    drawText(ctx, 'Collection:', chrome.collectionLabelX, rowMidY, sf(14), '#ffffff', 'left', 'middle');
    const currentCollectionLabel = selectedCollection
      ? (collections.find(c => c.id === selectedCollection)?.name || 'None')
      : 'None';
    ctx.font = sf(13);
    const collectionLabel = truncateText(ctx, currentCollectionLabel, collection.width - s(25), sf(13), '…');
    drawDropdownBox(ctx, collection, collectionLabel, showCollectionDropdown, hoveredElement === 'collection-dropdown', rowMidY);

    const uploadColors = controlColors(hoveredElement === 'uploadRtm');
    drawRoundedRect(ctx, upload.x, upload.y, upload.width, upload.height, s(6), uploadColors.bg, uploadColors.border);
    drawText(ctx, 'Upload', upload.x + upload.width / 2, upload.y + upload.height / 2, sf(13), '#ffffff', 'center', 'middle');

    const listY = getListYPosition();
    const listHeight = canvas.offsetHeight - listY;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, listY, panelWidth, listHeight);
    ctx.clip();

    if (filteredMaps.length === 0) {
      drawText(ctx, 'No results found', x + panelWidth / 2, listY + listHeight / 2, sf(18), '#aaaaaa', 'center', 'middle');
    }

    // Uses the hit-tester's geometry, so a click lands on whatever is drawn there
    const cardHeight = getCardHeight();
    const rows = listRows({
      filteredMaps,
      selectedMapId,
      listTop: listY,
      scrollOffset,
      cardHeight,
      difficultyHeight: getDifficultyHeight()
    });

    const viewportTop = listY - cardHeight;
    const viewportBottom = listY + listHeight + cardHeight;

    rows.forEach((row) => {
      if (row.y + row.height <= viewportTop || row.y >= viewportBottom) return;

      const map = filteredMaps[row.filteredIndex];
      const isSelected = row.isDifficultyCard
        ? getMapId(map) === selectedMapId &&
          map._difficultyIndex === selectedDifficulty
        : row.difficulties.length > 0;

      drawMapCard(x, row.y, panelWidth, row.cardHeight, map, row.filteredIndex, isSelected);
    });

    ctx.restore();

    if (searchQuery) {
      const resultText = `${filteredMaps.length} result${filteredMaps.length !== 1 ? 's' : ''}`;
      drawText(ctx, resultText, x + panelWidth - s(15), search.y + search.height / 2, sf(12), '#aaaaaa', 'right', 'middle');
    }

    // Drawn last so it's on top
    const { optionHeight, optionsY } = chrome;
    if (showSortDropdown) {
      drawDropdownOptions(ctx, {
        box: sort,
        optionsY,
        optionHeight,
        options: SORT_OPTIONS.map(option => ({ label: option.label, selected: option.value === sortBy })),
        hoverPrefix: 'sort-option-',
        hoveredElement,
        font: sf(13)
      });
    }

    if (showCollectionDropdown) {
      drawDropdownOptions(ctx, {
        box: collection,
        optionsY,
        optionHeight,
        options: [{ id: null, name: 'None' }, ...collections]
          .map(option => ({ label: option.name, selected: option.id === selectedCollection })),
        hoverPrefix: 'collection-option-',
        hoveredElement,
        font: sf(13)
      });
    }
  };
};
