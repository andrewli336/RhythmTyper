// The editor's undo/redo history, pure, keeping states by reference so an entry only costs
// what its edit touched

import type { DifficultyObjectField, EditorMapData, ObjectId } from './editorDocument';

const HISTORY_LIMIT = 50;

// Undo entries are whole documents
interface History<S = EditorMapData> {
  past: S[];
  future: S[];
}

export type HistoryDirection = 'undo' | 'redo';

interface HistoryStep<S = EditorMapData> {
  state: S;
  history: History<S>;
}

export const emptyHistory = <S = EditorMapData>(): History<S> => ({ past: [], future: [] });

// After an edit away from `before`: `before` becomes undoable and redo is cleared
export function record<S>(history: History<S>, before: S): History<S> {
  return { past: [...history.past, before].slice(-HISTORY_LIMIT), future: [] };
}

// One step back or forward from `current`, or null if there's nowhere to go
export function travel<S>(history: History<S>, current: S, direction: HistoryDirection): HistoryStep<S> | null {
  const from = direction === 'undo' ? history.past : history.future;
  if (from.length === 0) return null;
  const state = from[from.length - 1];
  const rest = from.slice(0, -1);
  const to = direction === 'undo' ? history.future : history.past;
  return {
    state,
    history: direction === 'undo'
      ? { past: rest, future: [...to, current] }
      : { past: [...to, current], future: rest },
  };
}

// The ids in `selected` that still exist in `state`, since a restored state may have lost a
// selected note and the selection must never point at a missing one
export function selectionIn(
  state: EditorMapData | null | undefined, selected: ReadonlySet<ObjectId> | null | undefined, field: DifficultyObjectField
): Set<ObjectId> {
  if (!selected || selected.size === 0) return new Set();
  const items: readonly { id?: ObjectId }[] | undefined = state?.difficulties?.[state.currentDifficulty]?.[field];
  if (!items) return new Set();
  return new Set(items.filter(item => selected.has(item.id)).map(item => item.id));
}
