// Finishing a left-drag note move
import { calculateRelativeMove } from '../../keyboard/noteMirrorHelpers';
import { moveBurstKeys } from './burstEditing';
import { updateOpenDifficulty } from '../editorDocument';
import type { EditorBurst, ObjectId, SetMapData } from '../editorDocument';
import type { EditorRuntimeState } from '../editorState';

// Every selected note shifts by as much as the dragged note moved
// If any would go out of bounds or overlap, none of them move
// Changes and then clears `noteMove`
export function commitNoteMove({ noteMove, selectedNotes, setMapData }: {
  noteMove: EditorRuntimeState['drag']['noteMove']; selectedNotes: ReadonlySet<ObjectId>; setMapData: SetMapData;
}): void {
  if (!noteMove.active) return;

  const { startKey, hoverKey } = noteMove;
  if (hoverKey && startKey && hoverKey !== startKey) {
    setMapData(prev => updateOpenDifficulty(prev, currentDiff => {
      const composedNotes = currentDiff.composedNotes || [];
      const numberRowEnabled = currentDiff.customKeysEnabled && currentDiff.numberRowEnabled;
      const anyNoteSelected = composedNotes.some(n => selectedNotes.has(n.id));
      const result = anyNoteSelected
        ? calculateRelativeMove(selectedNotes, composedNotes, startKey, hoverKey, numberRowEnabled)
        : composedNotes;
      if (!result) return null;

      // Selected bursts move with the notes, and one that can't refuses the whole move
      let bursts = currentDiff.bursts;
      if (bursts?.some(b => selectedNotes.has(b.id))) {
        const moved = bursts.map(b => (selectedNotes.has(b.id) ? moveBurstKeys(b, startKey, hoverKey, numberRowEnabled) : b));
        if (moved.includes(null)) return null;
        bursts = moved as EditorBurst[];
      }
      if (result === composedNotes && bursts === currentDiff.bursts) return null;

      return { ...currentDiff, composedNotes: result, ...(bursts ? { bursts } : {}) };
    }));
  }

  noteMove.active = false;
  noteMove.startKey = null;
  noteMove.hoverKey = null;
}
