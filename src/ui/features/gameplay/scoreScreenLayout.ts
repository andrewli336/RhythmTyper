// Where things sit on the results screen, like the buttons and key heatmap
// Drawing and the mouse handlers share it

import { KEYBOARD_LAYOUT } from '../../../constants/uiConstants';
import settingsManager from '../../../core/managers/settingsManager';
import { computeKeyboardLayout, type CustomKeysConfig } from '../../../core/systems/keyboard/customKeyboardLayout';
import { keyboardLayoutSettings } from '../../../core/systems/keyboard/keyboardLayoutHelpers';
import { resultButtons } from './resultButtonsLayout';
import { keyHeatmapLayout, type KeyHeatmapLayout } from './keyHeatmap';
import type { Rect } from '../../../constants/ui/editorElements';

// The points on the canvas the results screen is laid out around
interface ScreenPositions {
  center: { x: number; y: number };
}

// Gets pushed below the unranked mods list when the list would run into it
const KEY_HEATMAP_PANEL = { x: 30, y: 430, width: 520, height: 220 };
const KEY_HEATMAP_PADDING = 16;

// The left column's unranked mods list: a heading, then a row per mod
export const UNRANKED_LIST_TOP = 280;
export const UNRANKED_FIRST_ROW = 44;
export const UNRANKED_ROW_HEIGHT = 40;

// The smallest heatmap key, as a fraction of key spacing, where the default keyboard is 0.9
// Smaller keys are enlarged to this, since they left only a sliver of colour
const KEY_HEATMAP_MIN_KEY_FILL = 0.8;

export const scoreScreenSlideOffset = (animation: number): number => (1 - animation) * 50;

export const scoreScreenButtons = (positions: ScreenPositions, slideOffset: number, multiplayer: boolean) => resultButtons({
  centerX: positions.center.x,
  buttonY: 820 + slideOffset * 0.1,
  multiplayer,
});

// The play's keyboard, worked out as gameplay does, with small keys enlarged
export const keyHeatmapAt = (customKeysConfig: CustomKeysConfig | null | undefined, unrankedCount: number, slideOffset: number): { panel: Rect; layout: KeyHeatmapLayout } => {
  const keyboard = keyboardLayoutSettings();
  const { keySize, keySpacing } = KEYBOARD_LAYOUT;
  const minSize = KEY_HEATMAP_MIN_KEY_FILL * keySpacing * keyboard.spacing / keySize;
  const kb = computeKeyboardLayout({
    settings: {
      ...keyboard,
      size: Math.max(keyboard.size, minSize),
      anchorOn30k: settingsManager.get('keyboard.anchorExtendedLayouts')
    },
    customKeysConfig,
    context: 'gameplay'
  });
  // Far enough down to clear the descenders on the list's last row
  const listBottom = unrankedCount > 0
    ? UNRANKED_LIST_TOP + UNRANKED_FIRST_ROW + (unrankedCount - 1) * UNRANKED_ROW_HEIGHT + 30
    : 0;
  const panel = { ...KEY_HEATMAP_PANEL, y: Math.max(KEY_HEATMAP_PANEL.y, listBottom) + slideOffset * 0.4 };
  const layout = keyHeatmapLayout({
    kb,
    x: panel.x + KEY_HEATMAP_PADDING,
    y: panel.y + KEY_HEATMAP_PADDING,
    width: panel.width - KEY_HEATMAP_PADDING * 2,
    height: panel.height - KEY_HEATMAP_PADDING * 2
  });
  return { panel, layout };
};
