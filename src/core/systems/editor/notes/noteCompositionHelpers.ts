// Placing notes in the editor: validation and turning holds into taps

import { validateNotePlacement, checkNoteOverlapsTypingSection } from '../../notes/noteValidationHelpers';
import { createHitsoundForNoteType, createNote, addNoteToComposedNotes } from './noteCreationHelpers';
import { findActiveTimingPoint } from '../timing/timingHelpers';
import { NOTE_TIME_EPSILON } from '../../../../constants/gameplayConstants';
import { DEFAULT_LAYER_ID } from '../compose/layerHelpers';
import { hasTapHitsound } from '../../../../../shared/noteKinds';
import type { NoteType } from '../../../../../shared/types';
import type { MapNote, NoteHitsound, TimingPoint } from '../../../../types/notes';
import { updateOpenDifficulty } from '../editorDocument';
import type { EditorDifficulty, EditorMapData, SetMapData } from '../editorDocument';

// Snaps a time to the editor's snap interval, from a timing point
export type SnapToBeat = (time: number, timing: TimingPoint) => number;

// A hold whose start and end snap to the same tick becomes a tap
function determineFinalNoteType(
  noteType: NoteType, startTime: number, endTime: number | null | undefined, snapToNearestBeat: SnapToBeat, timing: TimingPoint | null | undefined
): { finalNoteType: NoteType; finalEndTime: number } {
  let finalNoteType = noteType;
  let finalEndTime = endTime || startTime;

  if (noteType === 'hold' && endTime && timing) {
    const snappedStart = snapToNearestBeat(startTime, timing);
    const snappedEnd = snapToNearestBeat(endTime, timing);

    if (Math.abs(snappedStart - snappedEnd) < NOTE_TIME_EPSILON) {
      finalNoteType = 'tap';
      finalEndTime = startTime;
    }
  }

  return { finalNoteType, finalEndTime };
}

// Null if the note overlaps a typing section
function createAndValidateNote(
  key: string, startTime: number, finalEndTime: number, finalNoteType: NoteType, noteHitsound: NoteHitsound,
  difficulty: EditorDifficulty, layer = DEFAULT_LAYER_ID
): MapNote | null {
  const newNote = createNote({
    key, startTime, endTime: finalEndTime, type: finalNoteType, hitsound: noteHitsound,
    layer
  });

  return checkNoteOverlapsTypingSection(newNote, difficulty.typingSections || []) ? null : newNote;
}

function playNotePlacementFeedback(finalNoteType: NoteType, inputHitsoundsEnabled: boolean | undefined, noteHitsound: NoteHitsound): void {
  if (hasTapHitsound({ type: finalNoteType }) && inputHitsoundsEnabled && noteHitsound) {
    import('../../../managers/hitsoundManager').then(({ default: hitsoundManager }) => {
      hitsoundManager.playTapNote(noteHitsound);
    }).catch((error) => console.error(error));
  }
}

export function saveNoteToData(
  {
    key, startTime, endTime, noteType, showTestGameplay, mapData, snapToNearestBeat,
    defaultHitsound, inputHitsoundsEnabled, setMapData,
    activeLayerId = DEFAULT_LAYER_ID
  }: {
    key: string;
    startTime: number;
    endTime?: number | null;
    noteType: NoteType;
    showTestGameplay?: boolean;
    mapData: EditorMapData;
    snapToNearestBeat: SnapToBeat;
    defaultHitsound: NoteHitsound | null | undefined;
    inputHitsoundsEnabled?: boolean;
    setMapData: SetMapData;
    activeLayerId?: string;
  }
): void {
  if (showTestGameplay) {
    return;
  }

  const normalizedKey = key.toLowerCase();

  const currentDifficulty = mapData.difficulties[mapData.currentDifficulty];
  const existingNotes = currentDifficulty?.composedNotes || [];
  const typingSections = currentDifficulty?.typingSections || [];

  if (!validateNotePlacement({ startTime, endTime, key: normalizedKey, type: noteType, existingNotes, typingSections }).valid) return;

  // Snap relative to the timing point active at the note's start (or the first one)
  const timing = findActiveTimingPoint(currentDifficulty.timingPoints, startTime)
    || currentDifficulty.timingPoints?.[0];
  const { finalNoteType, finalEndTime } = determineFinalNoteType(
    noteType, startTime, endTime, snapToNearestBeat, timing
  );

  const noteHitsound = createHitsoundForNoteType(finalNoteType, defaultHitsound);

  const newNote = createAndValidateNote(
    normalizedKey, startTime, finalEndTime, finalNoteType, noteHitsound, currentDifficulty, activeLayerId
  );
  if (!newNote) return;

  // Checked outside the updater because StrictMode runs updaters twice
  // The updater checks again itself and stays pure
  playNotePlacementFeedback(finalNoteType, inputHitsoundsEnabled, noteHitsound);
  setMapData(prev => updateOpenDifficulty(prev, difficulty =>
    checkNoteOverlapsTypingSection(newNote, difficulty.typingSections || []) ? null : addNoteToComposedNotes(difficulty, newNote)
  ));
}
