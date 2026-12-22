// The map plus its undo and redo history, with the session's UI state bundled alongside
// Every edit must go through the tracked setter, because useUndoRedo snapshots mapData
// `setMapDataRaw` skips the history and is only for opening a map in edit mode
import { useEditorMap } from './useEditorMap';
import { useUndoRedo } from './useUndoRedo';
import { useEditorSession } from './useEditorSession';
import type { SessionUser } from '../../core/services/auth';
import type { Selection, SetSelection } from '../../core/systems/editor/editorDocument';

interface EditorDocumentOptions {
  user: SessionUser | null | undefined;
  compose: {
    selectedNotes: Selection;
    setSelectedNotes: SetSelection;
    selectedTypingSections: Selection;
    setSelectedTypingSections: SetSelection;
  };
}

export function useEditorDocument({ user, compose }: EditorDocumentOptions) {
  const { mapData, setMapData: setMapDataRaw, timingPoints } = useEditorMap(user);
  const session = useEditorSession();

  const { setMapDataWithHistory, handleUndo, handleRedo } = useUndoRedo(
    mapData, setMapDataRaw, compose.setSelectedNotes, compose.setSelectedTypingSections,
    compose.selectedNotes, compose.selectedTypingSections,
  );

  return {
    ...session,
    mapData,
    timingPoints,
    setMapData: setMapDataWithHistory,
    setMapDataRaw,
    handleUndo,
    handleRedo,
  };
}

// The `doc` bundle the editor's hooks get
export type EditorDoc = ReturnType<typeof useEditorDocument>;
