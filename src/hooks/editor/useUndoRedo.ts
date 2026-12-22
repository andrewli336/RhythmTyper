import { useCallback, useRef } from 'react';
import { settleBlocks } from '../../core/systems/editor/notes/blockEditing';
import { emptyHistory, record, travel, selectionIn } from '../../core/systems/editor/editorHistory';
import type { EditorMapData, Selection, SetMapData, SetSelection, StateSetter } from '../../core/systems/editor/editorDocument';
import type { HistoryDirection } from '../../core/systems/editor/editorHistory';

// Undo and redo over editorHistory
// It's kept in a ref because nothing draws from it, and as state it re-created
// handleUndo and handleRedo on every edit
export function useUndoRedo(
  mapData: EditorMapData, setMapData: StateSetter<EditorMapData>, setSelectedNotes: SetSelection,
  setSelectedTypingSections: SetSelection, selectedNotes: Selection, selectedTypingSections: Selection
) {
  const historyRef = useRef(emptyHistory());

  // The latest state, ahead of React's, so two edits in one tick build on each other
  // Undo and redo start from it too
  const latestRef = useRef(mapData);
  latestRef.current = mapData;

  const selectionRef = useRef({ notes: selectedNotes, sections: selectedTypingSections });
  selectionRef.current = { notes: selectedNotes, sections: selectedTypingSections };

  // skipHistory 'merge' folds the change into the last edit, for a drag that's still going
  const setMapDataWithHistory: SetMapData = useCallback((updater, skipHistory = false) => {
    if (skipHistory && skipHistory !== 'merge') {
      // Not tracked, so it clears both histories
      historyRef.current = emptyHistory();
      setMapData(updater);
      return;
    }

    // Undo and redo restore through the raw setMapData, never through here
    const before = latestRef.current;
    const next = settleBlocks(typeof updater === 'function' ? updater(before) : updater, before);

    // An updater that didn't change anything isn't an edit (and shouldn't clear redo)
    if (next === before) return;
    latestRef.current = next;
    if (skipHistory !== 'merge') historyRef.current = record(historyRef.current, before);
    setMapData(next);
  }, [setMapData]);

  const move = useCallback((direction: HistoryDirection) => {
    const step = travel(historyRef.current, latestRef.current, direction);
    if (!step) return;
    historyRef.current = step.history;
    // An edit later in this tick chains on from the restored state
    latestRef.current = step.state;
    setMapData(step.state);
    const { notes, sections } = selectionRef.current;
    // A selected burst's id is in the note selection
    setSelectedNotes(new Set([...selectionIn(step.state, notes, 'composedNotes'), ...selectionIn(step.state, notes, 'bursts')]));
    setSelectedTypingSections(selectionIn(step.state, sections, 'typingSections'));
  }, [setMapData, setSelectedNotes, setSelectedTypingSections]);

  const handleUndo = useCallback(() => move('undo'), [move]);
  const handleRedo = useCallback(() => move('redo'), [move]);

  return {
    setMapDataWithHistory, handleUndo, handleRedo
  };
}
