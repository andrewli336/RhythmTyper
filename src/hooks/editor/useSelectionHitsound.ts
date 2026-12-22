// Keeps the compose tab's hitsound panel in step with the selection
// defaultHitsound only changes in event handlers, because setting it in an effect here loops
import { useEffect } from 'react';
import { createDefaultTapHitsound, createDefaultHoldHitsound, isHoldHitsound } from '../../constants/hitsoundConstants';
import { hitsoundForSelection } from '../../core/systems/editor/compose/selectionHitsound';
import type { ComposeModeId } from '../../core/systems/editor/compose/composeMode';
import type { EditorMapData, Selection, StateSetter } from '../../core/systems/editor/editorDocument';
import type { NoteHitsound } from '../../types/notes';

interface SelectionHitsoundOptions {
  mapData: EditorMapData;
  composeMode: ComposeModeId;
  selectedNotes: Selection;
  defaultHitsound: NoteHitsound;
  setDefaultHitsound: StateSetter<NoteHitsound>;
  setEditorHitsound: StateSetter<NoteHitsound | null>;
}

export function useSelectionHitsound({
  mapData, composeMode, selectedNotes,
  defaultHitsound, setDefaultHitsound, setEditorHitsound,
}: SelectionHitsoundOptions) {
  useEffect(() => {
    if (selectedNotes.size === 0) {
      setEditorHitsound(defaultHitsound);
      return;
    }
    const composedNotes = mapData.difficulties?.[mapData.currentDifficulty]?.composedNotes;
    if (!composedNotes) return;
    const hitsound = hitsoundForSelection(selectedNotes, composedNotes, defaultHitsound);
    if (hitsound) setEditorHitsound(hitsound);
  }, [selectedNotes, defaultHitsound, mapData.currentDifficulty, mapData.difficulties, setEditorHitsound]);

  // With nothing selected, the default hitsound's shape follows the compose mode
  useEffect(() => {
    if (selectedNotes.size !== 0) return;
    const shouldBeHoldHitsound = composeMode === 'hold';
    if (isHoldHitsound(defaultHitsound) === shouldBeHoldHitsound) return;

    const next = shouldBeHoldHitsound
      ? createDefaultHoldHitsound(defaultHitsound.sampleSet || 'normal')
      : createDefaultTapHitsound();
    setDefaultHitsound(next);
    setEditorHitsound(next);
  }, [composeMode, selectedNotes, defaultHitsound, setDefaultHitsound, setEditorHitsound]);
}
