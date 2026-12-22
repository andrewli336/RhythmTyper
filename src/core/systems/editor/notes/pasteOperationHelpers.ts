// Copy and paste helpers for the map editor: cloning, paste offsets and validation

import { generateUniqueId } from '../../../../lib/utils/idGenerator';
import { formatTime } from '../../../../lib/utils/ui/formatTime';
import {
  checkNoteMoveOverlap, checkTypingSectionBoundary, checkTypingSectionNoteOverlap, checkTypingSectionOverlap, indexNotesByKey, sameKeyNotesNear,
} from '../compose/keyboardInputHelpers';
import { NOTE_TIME_EPSILON } from '../../../../constants/gameplayConstants';
import { findActiveTimingPoint, snapToNearestBeat } from '../timing/timingHelpers';
import { CORE_KEYS } from '../../../../../shared/keys';
import { noteEnd } from './noteTimeIndex';
import type { MapNote, MapTypingSection } from '../../../../types/notes';
import type { EditorBurst, EditorDifficulty, ObjectId } from '../editorDocument';
import type { TimingGrid } from '../timing/timingHelpers';

// What Copy keeps for Paste (useSelectionEditing)
export interface EditorClipboard {
  notes: MapNote[];
  bursts: EditorBurst[];
  typingSections: MapTypingSection[];
}

const stamp = (seconds: number): string => formatTime(seconds, { ms: true });

// Short clipboard text: a chord as [WIO], a hold start as +W and a hold release as -W
// Each has its time, or a "start - end" range, in front
function formatNotesForClipboard(notes: readonly MapNote[]): string {
  if (notes.length === 0) return '';

  const getKeyPosition = (key: string): number => {
    const pos = CORE_KEYS.indexOf(key.replace(/^[+-]/, '').toLowerCase());
    return pos === -1 ? 999 : pos;
  };

  const events: { time: number; key: string }[] = [];
  for (const note of notes) {
    const key = note.key.toUpperCase();
    if (note.type === 'hold') {
      events.push({ time: note.startTime, key: `+${key}` });
      events.push({ time: note.endTime!, key: `-${key}` });
    } else {
      events.push({ time: note.startTime, key });
    }
  }

  events.sort((a, b) => a.time - b.time);

  const groups: { time: number; keys: string[] }[] = [];
  let currentGroup: { time: number; keys: string[] } | null = null;

  for (const event of events) {
    if (!currentGroup || Math.abs(event.time - currentGroup.time) > NOTE_TIME_EPSILON) {
      currentGroup = { time: event.time, keys: [] };
      groups.push(currentGroup);
    }
    currentGroup.keys.push(event.key);
  }

  const notesStr = groups.map(({ keys }) => (keys.length === 1
    ? keys[0]
    : `[${keys.sort((a, b) => getKeyPosition(a) - getKeyPosition(b)).join('')}]`)).join('');

  const firstTime = groups[0].time;
  const lastTime = groups[groups.length - 1].time;
  return Math.abs(firstTime - lastTime) < NOTE_TIME_EPSILON
    ? `${stamp(firstTime)} ${notesStr}`
    : `${stamp(firstTime)} - ${stamp(lastTime)} ${notesStr}`;
}

// Notes in compact form; each section as "start - end (text)"
export function buildClipboardText(notes: readonly MapNote[], sections: readonly MapTypingSection[]): string {
  const clipboardItems = notes.length > 0 ? [formatNotesForClipboard(notes)] : [];
  for (const section of [...sections].sort((a, b) => a.startTime - b.startTime)) {
    clipboardItems.push(`${stamp(section.startTime)} - ${stamp(section.endTime)} (${section.text})`);
  }
  return clipboardItems.join('\n');
}

export function removeSelectedFromDifficulty<D extends EditorDifficulty>(
  difficulty: D, selectedNoteIds: ReadonlySet<ObjectId>, selectedSectionIds: ReadonlySet<ObjectId>
): D {
  return {
    ...difficulty,
    composedNotes: (difficulty.composedNotes || []).filter(note => !selectedNoteIds.has(note.id)),
    typingSections: (difficulty.typingSections || []).filter(section => !selectedSectionIds.has(section.id)),
    // A selected burst's id is in the note selection
    ...(difficulty.bursts ? { bursts: difficulty.bursts.filter(burst => !selectedNoteIds.has(burst.id)) } : {})
  };
}

// Cleans up the tiny sub-millisecond error a paste offset leaves behind
// It only moves times within NOTE_TIME_EPSILON of a grid line, because re-snapping everything
// would bend rhythms finer than the current snap
function correctGridResidual<T extends number | null | undefined>(time: T, timingPoints: readonly TimingGrid[] | null | undefined, snapInterval: number | null | undefined): T | number {
  if (time == null || !timingPoints || !snapInterval) return time;
  const timing = findActiveTimingPoint(timingPoints, time);
  if (!timing) return time;
  const snapped = snapToNearestBeat(time, timing, snapInterval);
  return Math.abs(snapped - time) < NOTE_TIME_EPSILON ? snapped : time;
}

export function cloneNoteWithOffset<N extends MapNote>(
  note: N, timeOffset: number, targetLayerId: string | null | undefined, timingPoints: readonly TimingGrid[] | null | undefined, snapInterval: number | null | undefined
): N & { id: string } {
  // Deep clone: hitsound objects must not be shared
  const cloned = structuredClone(note);
  const correct = (time: number): number => correctGridResidual(time, timingPoints, snapInterval);
  return {
    ...cloned,
    id: generateUniqueId(),
    startTime: correct(note.startTime + timeOffset),
    ...(note.type === 'hold' ? { endTime: correct(note.endTime! + timeOffset) } : {}),
    ...(targetLayerId ? { layer: targetLayerId } : {})
  };
}

// Like a note, a pasted burst gets a new id and both of its ends move by the offset
export function cloneBurstWithOffset<B extends EditorBurst>(
  burst: B, timeOffset: number, targetLayerId: string | null | undefined, timingPoints: readonly TimingGrid[] | null | undefined, snapInterval: number | null | undefined
): B & { id: string } {
  const correct = (time: number): number => correctGridResidual(time, timingPoints, snapInterval);
  return {
    ...structuredClone(burst),
    id: generateUniqueId(),
    startTime: correct(burst.startTime + timeOffset),
    endTime: correct(burst.endTime + timeOffset),
    ...(targetLayerId ? { layer: targetLayerId } : {})
  };
}

export function cloneTypingSectionWithOffset<S extends MapTypingSection>(section: S, timeOffset: number, targetLayerId: string | null | undefined): S & { id: string } {
  const cloned = structuredClone(section);
  return {
    ...cloned,
    id: generateUniqueId(),
    startTime: section.startTime + timeOffset,
    endTime: section.endTime + timeOffset,
    ...(targetLayerId ? { layer: targetLayerId } : {})
  };
}

// Bursts go in with the notes, since only their start times matter here
export function calculatePasteOffset<T>(
  clipboardNotes: readonly Pick<MapNote, 'startTime'>[], clipboardSections: readonly MapTypingSection[], currentTime: number,
  snapFn: (time: number, timing: T) => number, timing: T
): number {
  // A loop, not Math.min(...times): spreading a large clipboard overflows the stack
  let earliestTime = Infinity;
  for (const item of clipboardNotes) earliestTime = Math.min(earliestTime, item.startTime);
  for (const item of clipboardSections) earliestTime = Math.min(earliestTime, item.startTime);
  const snappedTime = snapFn(currentTime, timing);
  return snappedTime - earliestTime;
}

export function validatePastedNotes(
  pastedNotes: readonly MapNote[], existingNotes: readonly MapNote[], typingSections: readonly MapTypingSection[], duration: number
): boolean {
  const byKey = indexNotesByKey(existingNotes);
  return pastedNotes.every(note => {
    if (note.startTime < 0 || note.startTime > duration) return false;
    if (note.type === 'hold' && note.endTime! > duration) return false;
    const near = sameKeyNotesNear(byKey, note, note.startTime, noteEnd(note));
    return !checkNoteMoveOverlap(note, note.startTime, note.endTime, near)
      && !checkTypingSectionBoundary(note, note.startTime, note.endTime, typingSections);
  });
}

// Bursts may overlap anything, so they only have to fit in the song
export function validatePastedBursts(pastedBursts: readonly Pick<EditorBurst, 'startTime' | 'endTime'>[], duration: number): boolean {
  return pastedBursts.every(burst => burst.startTime >= 0 && burst.endTime <= duration && burst.endTime > burst.startTime);
}

export function validatePastedSections(
  pastedSections: readonly MapTypingSection[], existingSections: readonly MapTypingSection[], allNotes: readonly MapNote[], duration: number
): boolean {
  return pastedSections.every(section => section.startTime >= 0 && section.endTime <= duration
    && !checkTypingSectionOverlap(section, section.startTime, section.endTime, existingSections)
    && !checkTypingSectionNoteOverlap(section.startTime, section.endTime, allNotes));
}
