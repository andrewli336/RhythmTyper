// Which hitsound the compose tab's hitsound panel shows for the selected notes

import { createDefaultTapHitsound, createDefaultHoldHitsound, isHoldHitsound } from '../../../../constants/hitsoundConstants';
import type { MapNote, NoteHitsound } from '../../../../types/notes';
import type { ObjectId } from '../editorDocument';

// The tap-like part of a hitsound, so a hold is compared by its start section
const comparableHitsound = (hs: NoteHitsound): Pick<NoteHitsound, 'sampleSet' | 'volume' | 'sounds'> => (isHoldHitsound(hs)
  ? { sampleSet: hs.sampleSet, volume: hs.start.volume, sounds: hs.start.sounds }
  : { sampleSet: hs.sampleSet, volume: hs.volume, sounds: hs.sounds });

function areHitsoundsEqual(hitsound1: NoteHitsound | null | undefined, hitsound2: NoteHitsound | null | undefined): boolean {
  if (!hitsound1 || !hitsound2) return false;

  const a = comparableHitsound(hitsound1);
  const b = comparableHitsound(hitsound2);
  if (a.sampleSet !== b.sampleSet || a.volume !== b.volume) return false;

  const sounds1: Record<string, boolean> = a.sounds || {};
  const sounds2: Record<string, boolean> = b.sounds || {};
  const soundKeys = new Set([...Object.keys(sounds1), ...Object.keys(sounds2)]);
  for (const key of soundKeys) {
    if (sounds1[key] !== sounds2[key]) return false;
  }
  return true;
}

// Null leaves the panel as it is
// With any hold selected it shows a hold's hitsound, so editing can't put a tap hitsound on a hold
export function hitsoundForSelection(
  selectedNotes: ReadonlySet<ObjectId>, composedNotes: readonly Pick<MapNote, 'id' | 'type' | 'hitsound'>[], defaultHitsound: Pick<NoteHitsound, 'sampleSet'>
): NoteHitsound | null {
  if (selectedNotes.size === 1) {
    const selectedNote = composedNotes.find(note => selectedNotes.has(note.id));
    return selectedNote?.hitsound || null;
  }

  const selectedNotesList = composedNotes.filter(note => selectedNotes.has(note.id));
  if (selectedNotesList.some(note => note.type === 'hold')) {
    const firstHoldNote = selectedNotesList.find(note => note.type === 'hold');
    return firstHoldNote?.hitsound || createDefaultHoldHitsound(defaultHitsound.sampleSet || 'normal');
  }

  const firstHitsound = selectedNotesList[0]?.hitsound;
  const allEqual = firstHitsound && selectedNotesList.every(note =>
    note.hitsound && areHitsoundsEqual(firstHitsound, note.hitsound)
  );
  return allEqual ? firstHitsound : createDefaultTapHitsound();
}
