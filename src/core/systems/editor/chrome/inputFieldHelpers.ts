// Typing into the Setup tab's OD box
// It's the only text field drawn on the canvas, the others open an HTML input

import type { EditorMapData } from '../editorDocument';

type InputFieldKeyResult =
  | { handled: false }
  | { handled: true; action: 'cancel' | 'none' }
  | { handled: true; action: 'submit' | 'backspace' | 'append'; value: string | undefined };

interface InputFieldUpdates {
  overallDifficulty?: number;
}

const MAX_STRING_LENGTH = 1000;

export function handleInputFieldKey(key: string, inputFocus: string, inputValues: Record<string, string | undefined>): InputFieldKeyResult {
  if (key === 'Enter') {
    return { handled: true, action: 'submit', value: inputValues[inputFocus] };
  } else if (key === 'Escape') {
    return { handled: true, action: 'cancel' };
  } else if (key === 'Backspace') {
    return {
      handled: true,
      action: 'backspace',
      value: (inputValues[inputFocus] || '').slice(0, -1)
    };
  } else if (key.length === 1) {
    const currentValue = inputValues[inputFocus] || '';
    if (currentValue.length >= MAX_STRING_LENGTH) {
      return { handled: true, action: 'none' };
    }
    return {
      handled: true,
      action: 'append',
      value: currentValue + key
    };
  }

  return { handled: false };
}

export function applyInputFieldValue(inputFocus: string, value: string): InputFieldUpdates {
  const updates: InputFieldUpdates = {};

  if (inputFocus === 'od') {
    const od = parseFloat(value);
    if (!isNaN(od) && od >= 0 && od <= 9) {
      updates.overallDifficulty = Math.round(od * 10) / 10;
    }
  }

  return updates;
}

// Never writes in place, because `prev` is also the undo history's snapshot
export function applyInputFieldUpdates(prev: EditorMapData, updates: InputFieldUpdates): EditorMapData {
  if (updates.overallDifficulty !== undefined) {
    // The editor keys difficulties by id (`{ easy_0: {...} }`), not by index
    const id = prev.currentDifficulty;
    return {
      ...prev,
      difficulties: {
        ...prev.difficulties,
        [id]: { ...prev.difficulties[id], overallDifficulty: updates.overallDifficulty },
      },
    };
  }
  return prev;
}
