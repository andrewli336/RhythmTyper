import { KEYBOARD_LAYOUTS, getLayout } from './keyboardLayouts';
import settingsManager from "../../managers/settingsManager";
import { computeKeyboardLayout, parseCustomKeys } from './customKeyboardLayout';
import type { KeyboardSettings } from './customKeyboardLayout';
import type { EditorMapData } from '../editor/editorDocument';

// The player's keyboard settings, in the shape computeKeyboardLayout takes
export function keyboardLayoutSettings(): KeyboardSettings {
  return {
    size: settingsManager.get('keyboard.size') as number,
    spacing: settingsManager.get('keyboard.spacing') as number,
    rowSpacing: settingsManager.get('keyboard.rowSpacing') as number,
    offsetX: settingsManager.get('keyboard.offsetX') as number || 0,
    offsetY: settingsManager.get('keyboard.offsetY') as number || 0,
    rowOffsets: settingsManager.get('keyboard.rowOffsets') as number[],
    split: settingsManager.get('keyboard.split') as number || 0,
    layout: settingsManager.get('keyboard.layout') as string
  };
}

export function getKeyBounds(
  key: string, customKeysEnabled = false, numberRowEnabled = false, spacebarEnabled = false
): { x: number; y: number; width: number; height: number } | null {
  const kb = computeKeyboardLayout({
    settings: keyboardLayoutSettings(),
    customKeysConfig: { customKeysEnabled, numberRowEnabled, spacebarEnabled },
    context: 'editor'
  });

  const center = kb.getKeyCenter(key);
  if (!center) return null;

  if (center.isSpacebar) {
    return { x: center.x - kb.spaceWidth / 2, y: center.y - kb.spaceHeight / 2, width: kb.spaceWidth, height: kb.spaceHeight };
  }
  return { x: center.x - kb.keySize / 2, y: center.y - kb.keySize / 2, width: kb.keySize, height: kb.keySize };
}

export function getSupportedKeys(): string[] {
  const currentLayoutKey = settingsManager.get('keyboard.layout') as string;
  const selectedLayout = getLayout(currentLayoutKey) || KEYBOARD_LAYOUTS.qwerty;
  return selectedLayout.rows.flat().map(key => key.toLowerCase());
}

// Every key the editor draws: the custom key rows if turned on, else the layout's three rows
export function editorKeys(mapData: EditorMapData | null | undefined, layoutKey: string = settingsManager.get('keyboard.layout') as string): string[] {
  const diff = mapData?.difficulties?.[mapData?.currentDifficulty as string];
  if (diff?.customKeysEnabled) {
    return parseCustomKeys(diff.numberRowEnabled || false, diff.spacebarEnabled || false, layoutKey).rows.flat();
  }
  return (getLayout(layoutKey) || KEYBOARD_LAYOUTS.qwerty).rows.flat() as string[];
}
