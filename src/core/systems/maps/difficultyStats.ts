// A parsed difficulty's counts and how long it plays for (seconds)

import { countedNotes } from '../notes/blocks';
import type { MapNote, MapTypingSection } from '../../../types/notes';

export interface DifficultyStats {
  tapCount: number;
  catchCount: number;
  holdCount: number;
  typingCount: number;
  length: number;
}

// Old note shapes this still counts: osu-style 'click'/'circle' taps, and 'slider' holds with a duration
type StatsNote = Omit<MapNote, 'type' | 'key'> & { type: string; key?: string; duration?: number };

export function calculateDifficultyStats(notes: readonly StatsNote[], typingSections: readonly MapTypingSection[]): DifficultyStats {
  let tapCount = 0;
  let catchCount = 0;
  let holdCount = 0;
  let firstNoteTime = Infinity;
  let lastNoteTime = 0;
  const span = (start: number, end: number) => {
    firstNoteTime = Math.min(firstNoteTime, start);
    lastNoteTime = Math.max(lastNoteTime, end);
  };

  countedNotes(notes as StatsNote[]).forEach(note => {
    const noteTime = typeof note.startTime === 'number' ? note.startTime : 0;

    if (note.type === 'catch') {
      catchCount++;
      span(noteTime, noteTime);
    } else if (note.type === 'tap' || note.type === 'click' || note.type === 'circle') {
      tapCount++;
      span(noteTime, noteTime);
    } else if (note.type === 'hold' || note.type === 'slider') {
      holdCount++;
      span(noteTime, note.endTime || (noteTime + (note.duration || 0)));
    }
  });

  typingSections.forEach(section => {
    if (section.startTime !== undefined) firstNoteTime = Math.min(firstNoteTime, section.startTime);
    if (section.endTime !== undefined) lastNoteTime = Math.max(lastNoteTime, section.endTime);
  });

  const length = firstNoteTime !== Infinity && lastNoteTime > firstNoteTime ? lastNoteTime - firstNoteTime : 0;
  return { tapCount, catchCount, holdCount, typingCount: typingSections.length, length: isNaN(length) ? 0 : length };
}
