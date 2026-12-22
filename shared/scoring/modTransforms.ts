// How rate mods change formula inputs, all in seconds
// The server converts its ms first with notesToSeconds
// Never divide by 1000 in here, or star ratings come out 1000x off

import * as od from './odCalculations';
import { normalizeBlocks } from '../blocks';
import { isBurst } from '../bursts';
import type { FileNote, TypingSection } from '../types';

const MS_PER_SECOND = 1000;

// The rate transforms keep every other field
type TimedNote = { type?: string; startTime: number; endTime?: number };

// OD after speed mods, clamped to [0, 11] before and after
function transformOD(baseOD: number, mods: unknown): number {
  const clamped = Math.max(0, Math.min(11, baseOD));
  return Math.max(0, Math.min(11, od.getEffectiveOD(clamped, mods || [])));
}

// Custom OD sets real-time windows, so no rate mod changes it, only clamping applies
function fixedOD(value: number): number {
  return Math.max(0, Math.min(11, value));
}

function transformODWithRate(baseOD: number, rate?: number): number {
  const clamped = Math.max(0, Math.min(11, baseOD));
  return Math.max(0, Math.min(11, od.getEffectiveODAtRate(clamped, rate === undefined ? 1.0 : rate)));
}

function transformDuration(duration: number, mods: unknown): number {
  return duration / od.getSpeedMultiplier(mods || []);
}

function transformDurationWithRate(duration: number, rate?: number): number {
  return duration / (rate === undefined ? 1.0 : rate);
}

// The formulas only know taps and holds, and the server's stored difficulties still hold bursts,
// so dropping them keeps both sides' inputs the same
function transformNotesWithRate<T extends TimedNote>(notes: readonly T[], rate?: number): T[] {
  const r = rate === undefined ? 1.0 : rate;
  const normalised = notes.filter(function (note) { return !isBurst(note); });

  if (r === 1.0) return normalised;

  return normalised.map(function (note) {
    const out: T = Object.assign({}, note, { startTime: note.startTime / r });
    if (note.endTime !== undefined) out.endTime = note.endTime / r;
    return out;
  });
}

function transformNotes<T extends TimedNote>(notes: readonly T[], mods: unknown): T[] {
  return transformNotesWithRate(notes, od.getSpeedMultiplier(mods || []));
}

function transformTypingSectionsWithRate<T extends TypingSection>(typingSections: T[] | null | undefined, rate?: number): T[] {
  if (!typingSections || typingSections.length === 0) return typingSections || [];
  const r = rate === undefined ? 1.0 : rate;
  if (r === 1.0) return typingSections;

  return typingSections.map(function (section) {
    return Object.assign({}, section, {
      startTime: section.startTime / r,
      endTime: section.endTime / r
    });
  });
}

function transformTypingSections<T extends TypingSection>(typingSections: T[] | null | undefined, mods: unknown): T[] {
  return transformTypingSectionsWithRate(typingSections, od.getSpeedMultiplier(mods || []));
}

// The one ms-to-seconds step, kept apart from the rate math

// A note in seconds, the way notesToSeconds gives it back
type NoteInSeconds<T extends FileNote> = Omit<T, 'time' | 'startTime'> & { startTime: number };

// `time` becomes `startTime` so a note has one start
// Invalid blocks are dropped the same way the upload drops them, so both sides judge alike
function notesToSeconds<T extends FileNote>(notes: readonly T[] | null | undefined): NoteInSeconds<T>[] {
  return normalizeBlocks((notes || []).map(function (note) {
    const { time, ...out } = note as T & { startTime?: number };
    const start = note.startTime ?? time;
    if (start !== undefined) out.startTime = parseFloat(String(start)) / MS_PER_SECOND;
    if (note.endTime !== undefined) out.endTime = parseFloat(String(note.endTime)) / MS_PER_SECOND;
    if (note.catchStart) out.catchStart = true;
    if (note.catchEnd) out.catchEnd = true;
    return out as unknown as NoteInSeconds<T>;
  }), 1);
}

// Each section gets an id if it doesn't have one, which the editor and gameplay key on
function typingSectionsToSeconds<T extends Partial<TypingSection> & { id?: string }>(
  typingSections: readonly T[] | null | undefined,
): (T & TypingSection & { id: string })[] {
  return (typingSections || []).map(function (section, index) {
    const out = Object.assign({}, section);
    if (!out.id) out.id = 'typing_' + index + '_' + section.startTime + '_' + section.endTime;
    if (section.startTime !== undefined) out.startTime = parseFloat(String(section.startTime)) / MS_PER_SECOND;
    if (section.endTime !== undefined) out.endTime = parseFloat(String(section.endTime)) / MS_PER_SECOND;
    return out as T & TypingSection & { id: string };
  });
}

export { fixedOD, notesToSeconds, transformDuration, transformDurationWithRate, transformNotes, transformNotesWithRate, transformOD, transformODWithRate, transformTypingSections, transformTypingSectionsWithRate, typingSectionsToSeconds };
