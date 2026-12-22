// The compose tab's mouse-down
// The caller checks the Layers panel first, because core/systems can't import ui/features
// The key layout is deliberately worked out twice, each reading getCurrentTime(), so don't merge them
import settingsManager from '../../../managers/settingsManager';
import { audioManager } from '../../../managers/audioManager';
import { UI_ELEMENTS, CANVAS_WIDTH } from '../../../../constants/uiConstants';
import { isHoldHitsound } from '../../../../constants/hitsoundConstants';
import { editorKeys } from '../../keyboard/keyboardLayoutHelpers';
import { isInsideElement } from '../../../rendering/canvasUtility';
import { getHitsoundPanelLayout } from './hitsoundPanelLayout';
import { findNoteAtClickPosition } from '../notes/noteClickHelpers';
import { visibleDifficultyObjects } from './layerHelpers';
import { hitTest } from '../scene';
import { currentComposeScene } from './composeClickHandler';
import { handleBurstMouseDown } from '../notes/burstMouse';
import { shiftClickStack } from './stackSelection';
import type { Point } from '../../../../constants/ui/editorElements';
import type { MapNote, NoteHitsound } from '../../../../types/notes';
import type { EditorTabId } from '../chrome/editorChrome';
import { toggleId, updateOpenDifficulty } from '../editorDocument';
import type { EditorAudioState, EditorMapData, EditorMouseEvent, ObjectId, SetMapData, SetSelection } from '../editorDocument';
import type { EditorRef } from '../editorState';
import type { KeyBoundsOf } from '../notes/noteClickHelpers';
import type { SelectableNotesAtKey } from '../notes/noteDragMoveHandlers';

interface ComposeMouseDownContext {
  editorRef: EditorRef;
  activeTab: EditorTabId;
  mapData: EditorMapData;
  hiddenLayerIds: ReadonlySet<string> | null | undefined;
  audioState: Pick<EditorAudioState, 'duration'>;
  // The hitsound the panel shows, or null while it's hidden
  editorHitsound: NoteHitsound | null | undefined;
  selectedNotes: ReadonlySet<ObjectId>;
  setSelectedNotes: SetSelection;
  setSelectedTypingSections: SetSelection;
  setMapData: SetMapData;
  getKeyBounds: KeyBoundsOf;
  findSelectableNotesAtKey: SelectableNotesAtKey;
}

export function handleComposeMouseDown(coords: Point, event: EditorMouseEvent, {
  editorRef, activeTab, mapData, hiddenLayerIds, audioState, editorHitsound,
  selectedNotes, setSelectedNotes, setSelectedTypingSections, setMapData,
  getKeyBounds, findSelectableNotesAtKey,
}: ComposeMouseDownContext): boolean {
  if (event.button === 2) {
    const currentLayoutKey = settingsManager.get('keyboard.layout');
    const allKeys = editorKeys(mapData, currentLayoutKey);
    const currentDifficulty = mapData.difficulties?.[mapData.currentDifficulty];
    const composedNotes = visibleDifficultyObjects(currentDifficulty, 'composedNotes', hiddenLayerIds);
    const currentTime = audioManager.getCurrentTime();
    const approachTime = settingsManager.get('visual.approachRate');

    let clickedNote: MapNote | null = null;

    for (const key of allKeys) {
      const bounds = getKeyBounds(key);
      if (bounds && isInsideElement(coords, bounds)) {
        const notesAtKey = findSelectableNotesAtKey(key);
        if (notesAtKey.length > 0) {
          clickedNote = notesAtKey[0];
          break;
        }
      }
    }

    clickedNote ??= findNoteAtClickPosition(
      coords, composedNotes, currentTime, approachTime, getKeyBounds, currentLayoutKey, currentDifficulty?.timingPoints
    );

    if (clickedNote) {
      setSelectedNotes(new Set());
      setSelectedTypingSections(new Set());

      setMapData(prev => updateOpenDifficulty(prev, difficulty =>
        ({ ...difficulty, composedNotes: (difficulty.composedNotes || []).filter(note => note.id !== clickedNote.id) })));
      return true;
    }
  }

  // Check for a click in the hitsound panel before deselecting anything
  if (editorHitsound && audioState.duration > 0) {
    const { panel } = getHitsoundPanelLayout(CANVAS_WIDTH, isHoldHitsound(editorHitsound));
    if (isInsideElement(coords, panel)) return true;
  }

  // The catch toggles and block button act on the selection, so pressing one shouldn't clear it
  const button = hitTest(currentComposeScene({ mapData, audioState, selectedNotes }), coords);
  if (button?.toggle || button?.id === 'block-toggle') return true;

  // A burst's counter, or painting the keys of a selected burst
  if (handleBurstMouseDown(coords, event, {
    editorRef, mapData, hiddenLayerIds, selectedNotes, setSelectedNotes, setSelectedTypingSections,
    setMapData, getKeyBounds,
  })) return true;

  const isShift = event.shiftKey;

  // Shift toggles the note
  // A plain click replaces the selection, unless the note is already in it, so you can drag several
  const applyNoteClickSelection = (clickedNote: MapNote): void => {
    if (isShift) {
      setSelectedNotes(prev => toggleId(prev, clickedNote.id));
    } else if (!selectedNotes.has(clickedNote.id)) {
      setSelectedNotes(new Set([clickedNote.id]));
    }
    setSelectedTypingSections(new Set());
  };

  const currentLayoutKey = settingsManager.get('keyboard.layout');
  const allKeys = editorKeys(mapData, currentLayoutKey);
  const currentDifficulty = mapData.difficulties?.[mapData.currentDifficulty];
  const composedNotes = visibleDifficultyObjects(currentDifficulty, 'composedNotes', hiddenLayerIds);
  const currentTime = audioManager.getCurrentTime();
  const approachTime = settingsManager.get('visual.approachRate');

  let foundNoteOnKey = false;
  let clickedNoteForDrag: MapNote | null = null;

  for (const key of allKeys) {
    const bounds = getKeyBounds(key);
    if (bounds && isInsideElement(coords, bounds)) {
      const notesAtKey = findSelectableNotesAtKey(key);
      if (notesAtKey.length > 0) {
        foundNoteOnKey = true;
        const clickedNote = notesAtKey[0];
        clickedNoteForDrag = clickedNote;
        if (isShift) {
          // Steps outward through the notes stacked on the key (stackSelection.ts)
          setSelectedNotes(prev => shiftClickStack(prev, notesAtKey).selection);
          setSelectedTypingSections(new Set());
        } else {
          applyNoteClickSelection(clickedNote);
        }
        break;
      }
      // A key with no notes falls through to the approach circles
      break;
    }
  }

  // Empty keys with overlapping circles, or empty space
  if (!foundNoteOnKey) {
    const clickedNote = findNoteAtClickPosition(
      coords, composedNotes, currentTime, approachTime, getKeyBounds, currentLayoutKey, currentDifficulty?.timingPoints
    );

    if (clickedNote) {
      clickedNoteForDrag = clickedNote;
      applyNoteClickSelection(clickedNote);
    }
  }

  if (clickedNoteForDrag) {
    if (isShift) {
      editorRef.current.drag.noteSelection.active = true;
      editorRef.current.pointer.draggedOverKeys = new Set();
      // So the note you clicked doesn't get selected again
      editorRef.current.pointer.draggedOverKeys.add(clickedNoteForDrag.key);
    } else {
      editorRef.current.drag.noteMove.active = true;
      editorRef.current.drag.noteMove.startKey = clickedNoteForDrag.key;
      editorRef.current.drag.noteMove.hoverKey = clickedNoteForDrag.key;
    }
    return true;
  } else if (isShift && activeTab === 'compose') {
    editorRef.current.drag.noteSelection.active = true;
    editorRef.current.pointer.draggedOverKeys = new Set();
    return true;
  }

  // Clicking empty space clears the selection (except on the timeline)
  if (!isShift && !isInsideElement(coords, UI_ELEMENTS.timeline)) {
    setSelectedNotes(new Set());
    setSelectedTypingSections(new Set());
  }
  return false;
}
