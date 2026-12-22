// Where the keyboard's keys go: custom key sets get parsed into rows, and
// computeKeyboardLayout is the one place every renderer gets key positions from
import { KEYBOARD_LAYOUT } from '../../../constants/uiConstants';
import { KEYBOARD_LAYOUTS, getLayout, mapLayoutToPhysicalKey, numberRowOf, numberDisplayRowOf } from './keyboardLayouts';
import { NUMBER_ROW_KEY_LIST } from '../../../../shared/keys';
import type { KeyboardLayout, KeyRows } from './keyboardLayouts';

// The player's keyboard settings (keyboard.* in the settings schema)
export interface KeyboardSettings {
  size: number;
  spacing: number;
  rowSpacing: number;
  // In key spacings
  offsetX: number;
  offsetY: number;
  // For each standard row, in key spacings
  rowOffsets: readonly number[];
  split: number;
  layout: string;
  // Experimental, gameplay only
  anchorOn30k?: boolean;
}

// A difficulty's layout flags
export interface CustomKeysConfig {
  customKeysEnabled?: boolean;
  numberRowEnabled?: boolean;
  spacebarEnabled?: boolean;
}

type KeyboardContext = 'editor' | 'gameplay';

type KeyRowType = 'number' | 'qwerty' | 'asdf' | 'zxcv' | 'spacebar';

interface KeyRowMeta {
  type: KeyRowType;
  originalIndices: number[];
  offset: number;
}

interface ParsedCustomKeys {
  rows: string[][];
  displayRows: string[][];
  rowMeta: KeyRowMeta[];
}

// A key's top-left corner (or its centre, if it came from getKeyCenter)
export interface KeyPosition {
  x: number;
  y: number;
  isSpacebar: boolean;
}

export interface ComputedKeyboard {
  keySize: number;
  keySpacing: number;
  rowSpacing: number;
  spaceWidth: number;
  spaceHeight: number;
  allKeys: KeyRows;
  displayKeys: KeyRows;
  getKeyPosition(keyIndex: number, rowIndex: number): KeyPosition;
  getKeyCenter(key: string): KeyPosition | null;
  getPhysicalKey(keyIndex: number, rowIndex: number): string;
}

// The parts of a keyboard keyCenters reads
export type KeyCentersSource = Pick<ComputedKeyboard, 'allKeys' | 'getKeyPosition' | 'keySize' | 'spaceWidth' | 'spaceHeight'>;

interface LayoutAdjustment {
  scale: number;
  offsetX: number;
  offsetY: number;
}

// Row stagger matching a real ANSI/ISO keyboard (Tab 1.5u / Caps 1.75u / Shift 2.25u, +0.25)
const ROW_OFFSETS: Record<KeyRowType, number> = {
  number: 1.25,
  qwerty: 1.75,
  asdf: 2.0,
  zxcv: 2.5,
  spacebar: 3.0
};

type LayoutRows = 'standard' | 'numberRow' | 'spacebar' | 'numberAndSpace';

// Gameplay's are tuned separately from the editor's
// Offsets are in key spacings, where positive is right or down
const LAYOUT_ADJUSTMENTS: Record<KeyboardContext, Record<LayoutRows, LayoutAdjustment>> = {
  editor: {
    standard:       { scale: 1.0,  offsetX: 0.05, offsetY: 0 },
    numberRow:      { scale: 0.85, offsetX: 0.25, offsetY: 0.5 },
    spacebar:       { scale: 0.92, offsetX: 0.15, offsetY: 0.6 },
    numberAndSpace: { scale: 0.75, offsetX: 0, offsetY: 1 },
  },
  gameplay: {
    standard:       { scale: 1.0,  offsetX: 0.05, offsetY: 0 },
    numberRow:      { scale: 0.95, offsetX: 0.25, offsetY: 0 },
    spacebar:       { scale: 1, offsetX: 0.10, offsetY: 0.1 },
    numberAndSpace: { scale: 0.9, offsetX: 0.27, offsetY: 0 },
  },
};

function getLayoutAdjustment(context: KeyboardContext, numberRowEnabled: boolean, spacebarEnabled: boolean): LayoutAdjustment {
  const rows: LayoutRows = numberRowEnabled
    ? (spacebarEnabled ? 'numberAndSpace' : 'numberRow')
    : (spacebarEnabled ? 'spacebar' : 'standard');
  return LAYOUT_ADJUSTMENTS[context][rows];
}

function getDisplayLabel(key: string): string {
  if (key === ' ') return ' ';
  if (key === ';' || key === ',' || key === '.' || key === '/') return key;
  return key.toUpperCase();
}

// Each physical key's compose-keyboard label (not what it types), built once per layout object
const keyLabelIndexes = new WeakMap<KeyboardLayout, Map<string, string>>();
function keyLabelIndex(layout: KeyboardLayout): Map<string, string> {
  let labels = keyLabelIndexes.get(layout);
  if (!labels) {
    const physical = [...KEYBOARD_LAYOUTS.qwerty.rows.flat(), ...NUMBER_ROW_KEY_LIST];
    const shown = [
      ...(layout.displayRows || layout.rows).flat().map(getDisplayLabel),
      ...numberDisplayRowOf(layout).map(getDisplayLabel),
    ];
    labels = new Map(physical.map((key, i) => [key, shown[i] ?? getDisplayLabel(key)]));
    keyLabelIndexes.set(layout, labels);
  }
  return labels;
}

// A physical key's compose-keyboard label in the player's layout, with the spacebar as ␣
export function physicalKeyLabel(physicalKey: string, layoutId: string): string {
  const key = String(physicalKey).toLowerCase();
  if (key === ' ') return '␣';
  return keyLabelIndex(getLayout(layoutId) || KEYBOARD_LAYOUTS.qwerty).get(key) ?? getDisplayLabel(key);
}

const ROW_TYPE_TO_OFFSET_INDEX: Partial<Record<KeyRowType, number>> = { qwerty: 0, asdf: 1, zxcv: 2 };

export function parseCustomKeys(numberRowEnabled: boolean, spacebarEnabled: boolean, layoutId = 'qwerty'): ParsedCustomKeys {
  const selectedLayout = getLayout(layoutId) || KEYBOARD_LAYOUTS.qwerty;
  const layoutRows = selectedLayout.rows;
  const layoutDisplayRows = selectedLayout.displayRows;

  const rows: string[][] = [];
  const displayRows: string[][] = [];
  const rowMeta: KeyRowMeta[] = [];

  // 1-0, unless the layout types something else there (its optional numberRow)
  if (numberRowEnabled) {
    const numberRow = numberRowOf(selectedLayout);
    const indices = numberRow.map((_, i) => i);
    rows.push([...numberRow]);
    displayRows.push(numberDisplayRowOf(selectedLayout).map(getDisplayLabel));
    rowMeta.push({ type: 'number', originalIndices: indices, offset: ROW_OFFSETS.number });
  }

  const standardRows: { keys: readonly string[]; display: readonly string[]; type: KeyRowType; offset: number }[] = [
    { keys: layoutRows[0], display: layoutDisplayRows[0], type: 'qwerty', offset: ROW_OFFSETS.qwerty },
    { keys: layoutRows[1], display: layoutDisplayRows[1], type: 'asdf', offset: ROW_OFFSETS.asdf },
    { keys: layoutRows[2], display: layoutDisplayRows[2], type: 'zxcv', offset: ROW_OFFSETS.zxcv },
  ];

  for (const rowDef of standardRows) {
    const indices = rowDef.keys.map((_, i) => i);
    rows.push([...rowDef.keys]);
    displayRows.push([...rowDef.display]);
    rowMeta.push({ type: rowDef.type, originalIndices: indices, offset: rowDef.offset });
  }

  if (spacebarEnabled) {
    rows.push([' ']);
    displayRows.push([' ']);
    rowMeta.push({ type: 'spacebar', originalIndices: [0], offset: ROW_OFFSETS.spacebar });
  }

  return { rows, displayRows, rowMeta };
}

export function computeKeyboardLayout({ settings, customKeysConfig = null, context = 'gameplay' }: {
  settings: KeyboardSettings;
  customKeysConfig?: CustomKeysConfig | null;
  context?: KeyboardContext;
}): ComputedKeyboard {
  const { keySize: baseKeySize, keySpacing: baseKeySpacing, rowSpacing: baseRowSpacing, baseX, baseY } = KEYBOARD_LAYOUT;

  const customEnabled = customKeysConfig?.customKeysEnabled || false;
  const numberRowEnabled = customKeysConfig?.numberRowEnabled || false;
  const spacebarEnabled = customKeysConfig?.spacebarEnabled || false;

  // Experimental: keep the 30k's size and positions, adding rows above and below rather than rescaling
  const anchored = settings.anchorOn30k && context === 'gameplay' && customEnabled
    && (numberRowEnabled || spacebarEnabled);

  const layoutAdj = anchored
    ? getLayoutAdjustment(context, false, false)
    : getLayoutAdjustment(context, customEnabled && numberRowEnabled, customEnabled && spacebarEnabled);

  const parsedCustom = customEnabled ? parseCustomKeys(numberRowEnabled, spacebarEnabled, settings.layout) : null;
  const customScale = layoutAdj.scale;

  const keySize = baseKeySize * settings.size * customScale;
  const keySpacing = baseKeySpacing * settings.spacing * customScale;
  const rowSpacing = baseRowSpacing * settings.rowSpacing * customScale;

  const extraRows = parsedCustom ? Math.max(0, parsedCustom.rows.length - 3) : 0;
  const effectiveBaseY = anchored
    ? baseY - (numberRowEnabled ? rowSpacing : 0) + (layoutAdj.offsetY * keySpacing)
    : baseY - (extraRows * rowSpacing) / 2 + (layoutAdj.offsetY * keySpacing);
  const effectiveBaseX = baseX + (baseKeySpacing * settings.spacing) * (1 - customScale) * 6.5 + (layoutAdj.offsetX * keySpacing);

  const spaceWidth = keySpacing * 3 + keySize;
  const spaceHeight = keySize * 0.6;

  const selectedLayout = getLayout(settings.layout) || KEYBOARD_LAYOUTS.qwerty;
  const allKeys = parsedCustom ? parsedCustom.rows : selectedLayout.rows;
  const displayKeys = parsedCustom ? parsedCustom.displayRows : selectedLayout.displayRows;

  // A key's x from its row's stagger and its index in the row, with the two halves split apart
  const keyX = (rowOffset: number, index: number): number =>
    effectiveBaseX + keySpacing * (rowOffset + settings.offsetX) + index * keySpacing
    + (index >= 5 ? 1 : -1) * (settings.split * keySpacing) / 2;

  const getKeyPosition = (keyIndex: number, rowIndex: number): KeyPosition => {
    const y = effectiveBaseY + (rowIndex * rowSpacing) + (settings.offsetY * keySpacing);
    if (!parsedCustom) return { x: keyX(settings.rowOffsets[rowIndex], keyIndex), y, isSpacebar: false };

    const meta = parsedCustom.rowMeta[rowIndex];
    if (meta.type === 'spacebar') {
      return { x: effectiveBaseX + keySpacing * (ROW_OFFSETS.asdf + settings.offsetX) + (3 * keySpacing), y, isSpacebar: true };
    }
    const offsetIndex = ROW_TYPE_TO_OFFSET_INDEX[meta.type];
    const rowOffset = offsetIndex !== undefined ? settings.rowOffsets[offsetIndex] : meta.offset;
    return { x: keyX(rowOffset, meta.originalIndices[keyIndex]), y, isSpacebar: false };
  };

  // The physical key at a position, since layouts map to QWERTY by position
  const getPhysicalKey = (keyIndex: number, rowIndex: number): string => {
    if (!parsedCustom) return KEYBOARD_LAYOUTS.qwerty.rows[rowIndex][keyIndex];
    const meta = parsedCustom.rowMeta[rowIndex];
    if (meta.type === 'spacebar') return ' ';
    const originalIndex = meta.originalIndices[keyIndex];
    if (meta.type === 'number') return NUMBER_ROW_KEY_LIST[originalIndex];
    return KEYBOARD_LAYOUTS.qwerty.rows[ROW_TYPE_TO_OFFSET_INDEX[meta.type]!][originalIndex];
  };

  const getKeyCenter = (key: string): KeyPosition | null => {
    for (let rowIndex = 0; rowIndex < allKeys.length; rowIndex++) {
      for (let keyIndex = 0; keyIndex < allKeys[rowIndex].length; keyIndex++) {
        if (allKeys[rowIndex][keyIndex].toLowerCase() === key.toLowerCase()) {
          const pos = getKeyPosition(keyIndex, rowIndex);
          if (pos.isSpacebar) {
            return { x: pos.x + spaceWidth / 2, y: pos.y + spaceHeight / 2, isSpacebar: true };
          }
          return { x: pos.x + keySize / 2, y: pos.y + keySize / 2, isSpacebar: false };
        }
      }
    }
    return null;
  };

  return {
    keySize, keySpacing, rowSpacing, spaceWidth, spaceHeight, allKeys, displayKeys,
    getKeyPosition, getKeyCenter, getPhysicalKey
  };
}

// Each key's centre by the physical key notes are stored under
// Cached per layout object, which is made once a frame, rather than worked out for every note drawn
const centersByKeyboard = new WeakMap<KeyCentersSource, { layoutId: string; centers: Map<string, { x: number; y: number }> }>();
export function keyCenters(kb: KeyCentersSource, layoutId: string): Map<string, { x: number; y: number }> {
  let hit = centersByKeyboard.get(kb);
  if (!hit || hit.layoutId !== layoutId) {
    hit = { layoutId, centers: computeKeyCenters(kb, layoutId) };
    centersByKeyboard.set(kb, hit);
  }
  return hit.centers;
}

function computeKeyCenters({ allKeys, getKeyPosition, keySize, spaceWidth, spaceHeight }: KeyCentersSource, layoutId: string): Map<string, { x: number; y: number }> {
  const centers = new Map<string, { x: number; y: number }>();
  allKeys.forEach((rowKeys, rowIndex) => rowKeys.forEach((inputKey, keyIndex) => {
    const { x, y, isSpacebar } = getKeyPosition(keyIndex, rowIndex);
    const physicalKey = inputKey === ' ' ? ' ' : mapLayoutToPhysicalKey(inputKey.toLowerCase(), layoutId);
    centers.set(physicalKey, {
      x: x + (isSpacebar ? spaceWidth : keySize) / 2,
      y: y + (isSpacebar ? spaceHeight : keySize) / 2,
    });
  }));
  return centers;
}
