// Checks where the editor lets you place notes: overlaps on the same key, and typing section boundaries

import { NOTE_TIME_EPSILON } from '../../../constants/gameplayConstants';
import { isPointNote } from '../../../../shared/noteKinds';
import type { Note, NoteType, TypingSection } from '../../../../shared/types';

type PlacedNote = Pick<Note, 'type' | 'key' | 'startTime' | 'endTime'>;

interface PlacementCheck {
  valid: boolean;
  reason?: string;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < NOTE_TIME_EPSILON;
const strictlyInside = (t: number, start: number, end: number): boolean =>
  t > start + NOTE_TIME_EPSILON && t < end - NOTE_TIME_EPSILON;

// Whether the span [startTime, endTime] touches or overlaps `note`: it shares an
// edge with it, overlaps a hold, or has the note's start inside it
export function spanOverlapsNote(startTime: number, endTime: number, note: PlacedNote): boolean {
  if (near(note.startTime, startTime) || near(note.startTime, endTime)) return true;
  if (note.type === 'hold') {
    if (near(note.endTime!, startTime) || near(note.endTime!, endTime)) return true;
    if (startTime < note.endTime! && endTime > note.startTime) return true;
  }
  return strictlyInside(note.startTime, startTime, endTime);
}

export function checkTapNoteConflict(startTime: number, key: string, existingNotes: readonly PlacedNote[]): boolean {
  return existingNotes.some((note) => {
    if (note.key !== key) return false;
    if (isPointNote(note)) return near(note.startTime, startTime);
    return note.type === 'hold' && (near(note.startTime, startTime) || near(note.endTime!, startTime)
      || strictlyInside(startTime, note.startTime, note.endTime!));
  });
}

export function checkHoldNoteOverlap(
  startTime: number, endTime: number, key: string, existingNotes: readonly PlacedNote[]
): boolean {
  return existingNotes.some((note) => note.key === key && spanOverlapsNote(startTime, endTime, note));
}

export function checkNoteOverlapsTypingSection(note: PlacedNote, typingSections: readonly TypingSection[]): boolean {
  return typingSections.some((section) => (note.type === 'hold'
    ? note.startTime < section.endTime && note.endTime! > section.startTime
    : note.startTime >= section.startTime && note.startTime < section.endTime));
}

// Catch notes are checked the same way as taps
export function validateNotePlacement({ startTime, endTime, key, type, existingNotes, typingSections }: {
  startTime: number;
  endTime?: number | null;
  key: string;
  type: NoteType;
  existingNotes: readonly PlacedNote[];
  typingSections: readonly TypingSection[];
}): PlacementCheck {
  if (type === 'hold' && endTime) {
    if (checkHoldNoteOverlap(startTime, endTime, key, existingNotes)) {
      return { valid: false, reason: 'Hold note overlaps with existing note' };
    }
    const crossesBoundary = typingSections.some((section) =>
      strictlyInside(section.startTime, startTime, endTime) || strictlyInside(section.endTime, startTime, endTime));
    if (crossesBoundary) return { valid: false, reason: 'Hold note crosses typing section boundary' };
    return { valid: true };
  }
  if (checkTapNoteConflict(startTime, key, existingNotes)) {
    return { valid: false, reason: 'Tap note conflicts with existing note' };
  }
  if (typingSections.some((section) => near(section.startTime, startTime) || near(section.endTime, startTime))) {
    return { valid: false, reason: 'Tap note at typing section boundary' };
  }
  return { valid: true };
}
