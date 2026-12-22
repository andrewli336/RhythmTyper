// Keyboard layouts map physical keys (by QWERTY position) to the characters they type

import settingsManager from '../../managers/settingsManager';
import { BUILT_IN_LAYOUTS } from '../../../constants/keyboardLayoutData';
import { NUMBER_ROW_KEY_LIST } from '../../../../shared/keys';

// Three rows of ten, top to bottom, in physical order
export type KeyRows = readonly (readonly string[])[];

export interface KeyboardLayout {
  name: string;
  description: string;
  // What each physical key types (lower case, where the script has case)
  rows: KeyRows;
  // What's printed on the key
  displayRows: KeyRows;
  // Only for custom layouts, since built-in ones type the digits
  numberRow?: readonly string[];
  numberDisplayRow?: readonly string[];
}

interface CustomKeyboardLayout extends KeyboardLayout {
  created: number;
  isCustom: true;
}

// What createLayoutFromKeys builds out of the typed characters
type LayoutKeys = Pick<KeyboardLayout, 'rows' | 'displayRows' | 'numberRow' | 'numberDisplayRow'>;

export type CustomLayouts = Record<string, CustomKeyboardLayout>;

type BuiltInLayoutId = keyof typeof BUILT_IN_LAYOUTS;

interface LayoutOption {
  value: string;
  label: string;
}

interface LayoutKeyIndex {
  keys: string[];
  indexOf: Map<string, number>;
}

export const KEYBOARD_LAYOUTS: Readonly<Record<BuiltInLayoutId, KeyboardLayout>> = BUILT_IN_LAYOUTS;
// The same table, looked up by an id that might not be a built-in one
const BUILT_IN_BY_ID: Readonly<Partial<Record<string, KeyboardLayout>>> = KEYBOARD_LAYOUTS;

// A custom layout's `numberRow` can remap the number row's physical keys
// For example, Czech types "+ěščřžýáíé" there
// The spacebar always types ' '

export const numberRowOf = (layout: KeyboardLayout | null | undefined): readonly string[] => layout?.numberRow || NUMBER_ROW_KEY_LIST;
export const numberDisplayRowOf = (layout: KeyboardLayout | null | undefined): readonly string[] => layout?.numberDisplayRow || layout?.numberRow || NUMBER_ROW_KEY_LIST;

// Every key a layout types, with its first position
// Cached per layout object because rebuilding it every frame was half of gameplay's allocations
// That's safe because saving a layout makes a new object
const layoutKeyIndexes = new WeakMap<KeyboardLayout, LayoutKeyIndex>();
function layoutKeyIndex(layout: KeyboardLayout): LayoutKeyIndex {
  let entry = layoutKeyIndexes.get(layout);
  if (!entry) {
    const keys = [...layout.rows.flat(), ...numberRowOf(layout)];
    const indexOf = new Map<string, number>();
    keys.forEach((key, i) => { if (!indexOf.has(key)) indexOf.set(key, i); });
    entry = { keys, indexOf };
    layoutKeyIndexes.set(layout, entry);
  }
  return entry;
}

const layoutKeyIndexFor = (layoutId: string): LayoutKeyIndex => layoutKeyIndex(getLayout(layoutId) || KEYBOARD_LAYOUTS.qwerty);
const physicalKeyIndex = () => layoutKeyIndex(KEYBOARD_LAYOUTS.qwerty);

export function mapPhysicalToLayoutKey(physicalKey: string, layoutId: string): string {
  const index = physicalKeyIndex().indexOf.get(physicalKey.toLowerCase());
  if (index === undefined) return physicalKey;

  return layoutKeyIndexFor(layoutId).keys[index] || physicalKey;
}

export function mapLayoutToPhysicalKey(layoutKey: string, layoutId: string): string {
  const index = layoutKeyIndexFor(layoutId).indexOf.get(layoutKey.toLowerCase());
  if (index === undefined) return layoutKey;

  return physicalKeyIndex().keys[index] || layoutKey;
}

export function loadCustomLayouts(): CustomLayouts {
  try {
    return settingsManager.get('layouts', 'customLayouts') || {};
  } catch (error) {
    console.error(error);
  }
  return {};
}

// Count characters, not UTF-16 units, so an astral-plane character only counts once
const chars = (s: string | null | undefined): string[] => Array.from(s || '');

// Builds a layout from 30 typed characters, plus optional display characters and number row
// Returns null unless every typed character is unique
export function createLayoutFromKeys(
  inputKeys: string, displayKeys?: string | null, numberKeys: string | null = null, numberDisplayKeys: string | null = null,
): LayoutKeys | null {
  const input = chars(inputKeys);
  const display = displayKeys ? chars(displayKeys) : input;
  if (input.length !== 30 || display.length !== 30) return null;

  const numbers = numberKeys ? chars(numberKeys) : null;
  const numberDisplay = numberKeys ? (numberDisplayKeys ? chars(numberDisplayKeys) : numbers) : null;
  if (numbers && (numbers.length !== 10 || numberDisplay!.length !== 10)) return null;

  const allInput = numbers ? [...input, ...numbers] : input;
  if (new Set(allInput.map(c => c.toLowerCase())).size !== allInput.length) return null;

  const toRows = (list: string[]): string[][] => [list.slice(0, 10), list.slice(10, 20), list.slice(20, 30)];

  return {
    rows: toRows(input),
    displayRows: toRows(display),
    ...(numbers && { numberRow: numbers, numberDisplayRow: numberDisplay! })
  };
}

export function saveCustomLayout(
  id: string, name: string, inputKeys: string, displayKeys?: string | null,
  numberKeys: string | null = null, numberDisplayKeys: string | null = null,
): boolean {
  const layoutStructure = createLayoutFromKeys(inputKeys, displayKeys, numberKeys, numberDisplayKeys);
  if (!layoutStructure) return false;

  const layouts = loadCustomLayouts();
  layouts[id] = {
    name,
    description: `Custom layout: ${name}`,
    ...layoutStructure,
    created: Date.now(),
    isCustom: true
  };
  try {
    settingsManager.set('layouts', 'customLayouts', layouts);
  } catch (error) {
    console.error(error);
  }
  return true;
}

export function getLayout(layoutId: string): KeyboardLayout | null {
  return BUILT_IN_BY_ID[layoutId] || loadCustomLayouts()[layoutId] || null;
}

export function getLayoutOptions(): LayoutOption[] {
  const customLayouts = loadCustomLayouts();
  const customOptions = Object.entries(customLayouts)
    .map(([id, layout]) => ({
      value: id,
      label: `${layout.name} ⭐`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const builtInOptions = Object.entries(KEYBOARD_LAYOUTS)
    .map(([id, layout]) => ({
      value: id, label: layout.name
    }))
    .sort((a, b) => {
      if (a.value === 'qwerty') return -1;
      if (b.value === 'qwerty') return 1;
      return a.label.localeCompare(b.label);
    });

  return [...customOptions, ...builtInOptions];
}

// Shifted punctuation → the unshifted key it's on (for when the player is holding Shift)
const SHIFTED_TO_BASE_CHAR: Readonly<Record<string, string>> = {
  ':': ';',
  '<': ',',
  '>': '.',
  '?': '/',
  '!': '1',
  '@': '2',
  '#': '3',
  '$': '4',
  '%': '5',
  '^': '6',
  '&': '7',
  '*': '8',
  '(': '9',
  ')': '0',
};

// Doesn't normalise the char if it's its own key in the layout (':' on French AZERTY)
export function normalizeShiftedChar(char: string, layoutId?: string | null): string {
  const base = SHIFTED_TO_BASE_CHAR[char];
  if (!base) return char;
  if (layoutId && layoutKeyIndexFor(layoutId).indexOf.has(char.toLowerCase())) return char;
  return base;
}