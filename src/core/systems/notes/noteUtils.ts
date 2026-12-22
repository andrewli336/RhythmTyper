// Helpers for note keys

import type { Note } from '../../../../shared/types';

type TimedNote = Pick<Note, 'key' | 'startTime' | 'endTime'>;

export function getHoldNoteKey(note: TimedNote): string {
  return `${note.key}|${note.startTime}|${note.endTime}`;
}

// The id a hold's loop is registered under, which start and stop must share
export function holdLoopKey(note: TimedNote): string {
  return `${note.key}_${note.startTime}`;
}
