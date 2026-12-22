// Mouse moves for the compose tab's two note drags
// Each does its own setup, because sharing it would add a getCurrentTime() call to the drag
// that doesn't need one
import settingsManager from '../../../managers/settingsManager';
import { audioManager } from '../../../managers/audioManager';
import { mapLayoutToPhysicalKey } from '../../keyboard/keyboardLayouts';
import { editorKeys } from '../../keyboard/keyboardLayoutHelpers';
import { isInsideElement } from '../../../rendering/canvasUtility';
import { findNoteAtClickPosition } from './noteClickHelpers';
import { visibleDifficultyObjects } from '../compose/layerHelpers';
import type { Point } from '../../../../constants/ui/editorElements';
import type { MapNote } from '../../../../types/notes';
import type { EditorTabId } from '../chrome/editorChrome';
import type { EditorMapData, SetSelection } from '../editorDocument';
import type { EditorRef } from '../editorState';
import type { KeyBoundsOf } from './noteClickHelpers';

// The notes on a display key that can be selected, nearest first
export type SelectableNotesAtKey = (key: string) => MapNote[];

interface NoteDragContext {
  editorRef: EditorRef;
  activeTab: EditorTabId;
  mapData: EditorMapData;
  getKeyBounds: KeyBoundsOf;
}

interface NoteSelectionDragContext extends NoteDragContext {
  hiddenLayerIds: ReadonlySet<string> | null | undefined;
  findSelectableNotesAtKey: SelectableNotesAtKey;
  setSelectedNotes: SetSelection;
  setSelectedTypingSections: SetSelection;
}

// Drag-select adds every note whose approach circle passes under the pointer
export function handleNoteSelectionDragMove(coords: Point, {
  editorRef, activeTab, mapData, hiddenLayerIds,
  getKeyBounds, findSelectableNotesAtKey, setSelectedNotes, setSelectedTypingSections,
}: NoteSelectionDragContext): boolean {
  if (!(editorRef.current.drag.noteSelection.active && activeTab === 'compose')) return false;

  const currentLayoutKey = settingsManager.get('keyboard.layout');
  const currentDifficulty = mapData.difficulties?.[mapData.currentDifficulty];
  const composedNotes = visibleDifficultyObjects(currentDifficulty, 'composedNotes', hiddenLayerIds);
  const currentTime = audioManager.getCurrentTime();
  const approachTime = settingsManager.get('visual.approachRate');

  const hoveredNote = findNoteAtClickPosition(
    coords, composedNotes, currentTime, approachTime, getKeyBounds, currentLayoutKey, currentDifficulty?.timingPoints
  );
  const draggedOverKeys = editorRef.current.pointer.draggedOverKeys;
  if (!hoveredNote || draggedOverKeys.has(hoveredNote.key)) return true;
  draggedOverKeys.add(hoveredNote.key);

  // Search every key the editor draws (custom-keys rows too), otherwise number row
  // and spacebar notes don't have a display key
  const displayKey = editorKeys(mapData, currentLayoutKey)
    .find(key => mapLayoutToPhysicalKey(key.toLowerCase(), currentLayoutKey) === hoveredNote.key);
  const notesAtKey = displayKey ? findSelectableNotesAtKey(displayKey) : [];
  if (notesAtKey.length > 0) {
    setSelectedNotes(prev => new Set([...prev, ...notesAtKey.map(note => note.id)]));
    setSelectedTypingSections(new Set());
  }
  return true;
}

// Tracks the hovered key for feedback, committing on mouse-up (commitNoteMove)
export function handleNoteMoveDragMove(coords: Point, { editorRef, activeTab, mapData, getKeyBounds }: NoteDragContext): boolean {
  if (!(editorRef.current.drag.noteMove.active && activeTab === 'compose')) return false;

  const currentLayoutKey = settingsManager.get('keyboard.layout');
  const hovered = editorKeys(mapData, currentLayoutKey).find(key => {
    const bounds = getKeyBounds(key);
    return bounds && isInsideElement(coords, bounds);
  });
  if (hovered) editorRef.current.drag.noteMove.hoverKey = mapLayoutToPhysicalKey(hovered.toLowerCase(), currentLayoutKey);
  return true;
}
