// Keyboard helpers for the editor: moving the selection with the arrow keys, and the
// overlap checks that moves and pastes are validated with

import { createTapHitsoundFromDefault, createHoldHitsoundFromTap } from '../notes/noteCreationHelpers';
import { findActiveTimingPoint, getSubdivisionDuration, snapToNearestBeat } from '../timing/timingHelpers';
import { NOTE_TIME_EPSILON } from '../../../../constants/gameplayConstants';
import { notesInRange } from '../notes/noteTimeIndex';
import { isPointNote } from '../../../../../shared/noteKinds';
import type { MapNote, MapTypingSection, NoteHitsound, TimingPoint } from '../../../../types/notes';
import type { ObjectId } from '../editorDocument';
import type { TimingGrid } from '../timing/timingHelpers';

// What the overlap checks read from a note
export type KeyedNote = Pick<MapNote, 'type' | 'key' | 'startTime' | 'endTime'>;
type SectionSpan = Pick<MapTypingSection, 'id' | 'startTime' | 'endTime'>;

// One selected note's arrow-key move, where Shift can turn a hold into a tap or back
export interface NoteMovement<N extends MapNote = MapNote> {
  note: N;
  newStartTime: number;
  // Null for a note that doesn't have an end
  newEndTime: number | null;
  convertToTap?: boolean;
  convertToHold?: boolean;
  newHitsound?: NoteHitsound;
}

export interface SectionMovement<S extends MapTypingSection = MapTypingSection> {
  section: S;
  newStartTime: number;
  newEndTime: number;
}

// Either the whole move is refused, or it's every selected item's move
type MoveResult<M> = { valid: false } | { valid: true; movements: M[] };

// Times from disk are whole ms, so a note can sit ~0.5ms off and every comparison needs an epsilon
const sameTime = (a: number, b: number): boolean => Math.abs(a - b) < NOTE_TIME_EPSILON;

// Strictly inside (lo, hi), so landing on either end doesn't count
const strictlyBetween = (t: number, lo: number, hi: number): boolean => t > lo + NOTE_TIME_EPSILON && t < hi - NOTE_TIME_EPSILON;

export function snapTimeToNextSubdivision(
  time: number, direction: number, timingPoints: readonly TimingGrid[] | null | undefined, snapInterval: number, defaultTiming: TimingGrid
): number {
  const timingPoint = findActiveTimingPoint(timingPoints, time) || defaultTiming;
  const subdivisionDuration = getSubdivisionDuration(timingPoint, snapInterval);
  const adjustedTime = time - timingPoint.time;
  const ratio = adjustedTime / subdivisionDuration;
  const nearestSubdiv = Math.round(ratio);

  // Off the grid, move to the next line in our direction (rounding first would skip a snap)
  const newSubdiv = sameTime(adjustedTime, nearestSubdiv * subdivisionDuration)
    ? nearestSubdiv + direction
    : (direction > 0 ? Math.ceil(ratio) : Math.floor(ratio));
  return timingPoint.time + (newSubdiv * subdivisionDuration);
}

// A hold end one subdivision after `baseTime`, snapped onto the grid so that extending
// a note and drawing a new one give the same float (simultaneity compares end times)
function snapHoldEndOneSubdivisionAfter(
  baseTime: number, subdivisionDuration: number, timingPoints: readonly TimingGrid[] | null | undefined, snapInterval: number, defaultTiming: TimingGrid
): number {
  const target = baseTime + subdivisionDuration;
  const endTiming = findActiveTimingPoint(timingPoints, target) || defaultTiming;
  return snapToNearestBeat(target, endTiming, snapInterval);
}

// Groups notes by key so the overlap checks only look at neighbours on the same key
// Checking every note made nudging a big selection on a big map hang
export function indexNotesByKey<N extends Pick<MapNote, 'key' | 'type' | 'startTime' | 'endTime'>>(notes: readonly N[]): Map<string, N[]> {
  const byKey = new Map<string, N[]>();
  for (const note of notes) {
    const key = note.key.toLowerCase();
    let list = byKey.get(key);
    if (!list) byKey.set(key, list = []);
    list.push(note);
  }
  return byKey;
}

export function sameKeyNotesNear<N extends Pick<MapNote, 'type' | 'startTime' | 'endTime'>>(
  byKey: ReadonlyMap<string, readonly N[]>, note: Pick<MapNote, 'key'>, from: number, to: number
): N[] {
  return notesInRange(byKey.get(note.key.toLowerCase()), Math.min(from, to) - NOTE_TIME_EPSILON, Math.max(from, to) + NOTE_TIME_EPSILON);
}

// newEndTime is only read for a hold
export function checkNoteMoveOverlap(
  selectedNote: KeyedNote, newStartTime: number, newEndTime: number | null | undefined, allNotes: readonly KeyedNote[]
): boolean {
  const key = selectedNote.key.toLowerCase();
  return allNotes.some(note => {
    if (note === selectedNote || note.key.toLowerCase() !== key) return false;
    const isHold = note.type === 'hold';

    if (selectedNote.type === 'hold') {
      return sameTime(note.startTime, newStartTime) || sameTime(note.startTime, newEndTime!)
        || (isHold && (sameTime(note.endTime!, newStartTime) || sameTime(note.endTime!, newEndTime!)
          || (newStartTime < note.endTime! && newEndTime! > note.startTime)))
        || strictlyBetween(note.startTime, newStartTime, newEndTime!);
    }
    if (isPointNote(note)) return sameTime(note.startTime, newStartTime);
    return isHold && (sameTime(note.startTime, newStartTime) || sameTime(note.endTime!, newStartTime)
      || strictlyBetween(newStartTime, note.startTime, note.endTime!));
  });
}

// A hold can't contain either edge of a typing section
const holdCrossesSection = (startTime: number, endTime: number, typingSections: readonly SectionSpan[]): boolean => typingSections.some(section =>
  strictlyBetween(section.startTime, startTime, endTime) || strictlyBetween(section.endTime, startTime, endTime));

export function checkTypingSectionBoundary(
  selectedNote: Pick<MapNote, 'type'>, newStartTime: number, newEndTime: number | null | undefined, typingSections: readonly SectionSpan[]
): boolean {
  if (selectedNote.type === 'hold') return holdCrossesSection(newStartTime, newEndTime!, typingSections);
  return typingSections.some(section =>
    sameTime(section.startTime, newStartTime) || sameTime(section.endTime, newStartTime)
    || strictlyBetween(newStartTime, section.startTime, section.endTime));
}

function checkHoldEndOverlap(selectedNote: KeyedNote, newEndTime: number, allNotes: readonly KeyedNote[]): boolean {
  const key = selectedNote.key.toLowerCase();
  return allNotes.some(note => {
    if (note === selectedNote || note.key.toLowerCase() !== key) return false;
    if (sameTime(note.startTime, newEndTime)) return true;
    if (note.type === 'hold' && (sameTime(note.endTime!, newEndTime)
      || (selectedNote.startTime < note.endTime! && newEndTime > note.startTime))) return true;
    return strictlyBetween(note.startTime, selectedNote.startTime, newEndTime);
  });
}

export function checkTypingSectionOverlap(
  selectedSection: { id?: ObjectId }, newStartTime: number, newEndTime: number, allTypingSections: readonly (SectionSpan & { id?: ObjectId })[]
): boolean {
  return allTypingSections.some(section => section.id !== selectedSection.id
    && newStartTime < section.endTime - NOTE_TIME_EPSILON && section.startTime < newEndTime - NOTE_TIME_EPSILON);
}

export function checkTypingSectionNoteOverlap(newStartTime: number, newEndTime: number, allNotes: readonly KeyedNote[]): boolean {
  const touches = (t: number): boolean => sameTime(t, newStartTime) || sameTime(t, newEndTime) || strictlyBetween(t, newStartTime, newEndTime);
  return allNotes.some(note => touches(note.startTime) || (note.type === 'hold' && touches(note.endTime!)));
}

export function moveMultipleNotes<N extends MapNote>({
  selectedNoteIds, allNotes, typingSections, audioStateDuration, isShiftHeld, direction,
  timingPoints, snapInterval, defaultTiming, defaultHitsound = null
}: {
  selectedNoteIds: ReadonlySet<ObjectId>;
  allNotes: readonly N[];
  typingSections: readonly SectionSpan[];
  audioStateDuration: number;
  isShiftHeld: boolean;
  // 1 is later, -1 is earlier
  direction: number;
  timingPoints: readonly TimingPoint[] | null | undefined;
  snapInterval: number;
  defaultTiming: TimingGrid;
  defaultHitsound?: NoteHitsound | null;
}): MoveResult<NoteMovement<N>> {
  const selectedNotesList = allNotes.filter(note => selectedNoteIds.has(note.id));
  if (selectedNotesList.length === 0) return { valid: false };

  // The selected notes all move together, so they can't collide with each other
  const nonSelectedNotes = indexNotesByKey(allNotes.filter(note => !selectedNoteIds.has(note.id)));
  const near = (note: N, from: number, to: number): N[] => sameKeyNotesNear(nonSelectedNotes, note, from, to);
  const snap = (time: number): number => snapTimeToNextSubdivision(time, direction, timingPoints, snapInterval, defaultTiming);
  const subdivisionAt = (time: number): number => getSubdivisionDuration(findActiveTimingPoint(timingPoints, time) || defaultTiming, snapInterval);
  const oneSubdivisionAfter = (time: number, subdivisionDuration: number): number =>
    snapHoldEndOneSubdivisionAfter(time, subdivisionDuration, timingPoints, snapInterval, defaultTiming);

  const movements: NoteMovement<N>[] = [];
  for (const note of selectedNotesList) {
    if (isShiftHeld && note.type === 'hold') {
      const snappedEndTime = snap(note.endTime!);

      if (snappedEndTime <= note.startTime + NOTE_TIME_EPSILON) {
        movements.push({
          note,
          newStartTime: note.startTime,
          newEndTime: note.startTime,
          convertToTap: true,
          newHitsound: createTapHitsoundFromDefault(note.hitsound)
        });
        continue;
      }

      const newEndTime = Math.max(snappedEndTime, oneSubdivisionAfter(note.startTime, subdivisionAt(note.endTime!)));
      if (newEndTime > audioStateDuration || checkHoldEndOverlap(note, newEndTime, near(note, note.startTime, newEndTime))
        || holdCrossesSection(note.startTime, newEndTime, typingSections)) {
        return { valid: false };
      }
      movements.push({ note, newStartTime: note.startTime, newEndTime });
    } else if (isShiftHeld && note.type === 'tap') {
      // Shift+ArrowUp extends a tap into a hold, and Shift+ArrowDown leaves it alone
      if (direction !== 1) continue;
      const newEndTime = oneSubdivisionAfter(note.startTime, subdivisionAt(note.startTime));
      if (newEndTime > audioStateDuration || checkHoldEndOverlap({ ...note, type: 'hold', endTime: newEndTime }, newEndTime, near(note, note.startTime, newEndTime))
        || holdCrossesSection(note.startTime, newEndTime, typingSections)) {
        return { valid: false };
      }
      movements.push({
        note,
        newStartTime: note.startTime,
        newEndTime,
        convertToHold: true,
        newHitsound: createHoldHitsoundFromTap(note.hitsound, defaultHitsound)
      });
    } else {
      // Shift on a catch note ends up here too, since a catch is never extended into a hold
      const newStartTime = snap(note.startTime);
      const newEndTime = note.type === 'hold' ? snap(note.endTime!) : null;

      if (newStartTime < 0 || (newEndTime && newEndTime > audioStateDuration)) return { valid: false };
      if (checkNoteMoveOverlap(note, newStartTime, newEndTime, near(note, newStartTime, newEndTime ?? newStartTime))
        || checkTypingSectionBoundary(note, newStartTime, newEndTime, typingSections)) {
        return { valid: false };
      }
      movements.push({ note, newStartTime, newEndTime });
    }
  }

  return { valid: true, movements };
}

export function moveMultipleTypingSections<S extends MapTypingSection>({
  selectedSectionIds, allTypingSections, allNotes, audioStateDuration, isShiftHeld,
  direction, timingPoints, snapInterval, defaultTiming
}: {
  selectedSectionIds: ReadonlySet<ObjectId>;
  allTypingSections: readonly S[];
  allNotes: readonly KeyedNote[];
  audioStateDuration: number;
  isShiftHeld: boolean;
  direction: number;
  timingPoints: readonly TimingPoint[] | null | undefined;
  snapInterval: number;
  defaultTiming: TimingGrid;
}): MoveResult<SectionMovement<S>> {
  const selectedSectionsList = allTypingSections.filter(section => selectedSectionIds.has(section.id));
  if (selectedSectionsList.length === 0) return { valid: false };

  // The selected sections all move together, so they can't collide with each other
  const nonSelectedSections = allTypingSections.filter(section => !selectedSectionIds.has(section.id));
  const snap = (time: number): number => snapTimeToNextSubdivision(time, direction, timingPoints, snapInterval, defaultTiming);

  const movements: SectionMovement<S>[] = [];
  for (const section of selectedSectionsList) {
    const newStartTime = isShiftHeld ? section.startTime : snap(section.startTime);
    const newEndTime = snap(section.endTime);

    // A shortened section still has to have a positive length
    const outOfBounds = isShiftHeld ? newEndTime <= section.startTime : newStartTime < 0;
    if (outOfBounds || newEndTime > audioStateDuration
      || checkTypingSectionOverlap(section, newStartTime, newEndTime, nonSelectedSections)
      || checkTypingSectionNoteOverlap(newStartTime, newEndTime, allNotes)) {
      return { valid: false };
    }

    movements.push({ section, newStartTime, newEndTime });
  }

  return { valid: true, movements };
}

export function applyNoteMovements<N extends MapNote>(composedNotes: readonly N[], movements: readonly NoteMovement<N>[]): N[] {
  const updatedNotes = [...composedNotes];
  const indexById = new Map(composedNotes.map((n, i) => [n.id, i]));

  for (const { note, newStartTime, newEndTime, convertToTap, convertToHold, newHitsound } of movements) {
    const noteIndex = indexById.get(note.id);
    if (noteIndex === undefined) continue;

    updatedNotes[noteIndex] = convertToTap || convertToHold
      ? {
        ...note,
        startTime: newStartTime,
        endTime: convertToTap ? newStartTime : newEndTime,
        type: convertToTap ? 'tap' : 'hold',
        hitsound: newHitsound
      }
      : { ...note, startTime: newStartTime, ...(note.type === 'hold' ? { endTime: newEndTime } : {}) };
  }

  return updatedNotes;
}

export function applyTypingSectionMovements<S extends MapTypingSection>(typingSections: readonly S[], movements: readonly SectionMovement<S>[]): S[] {
  const updatedSections = [...typingSections];

  for (const { section, newStartTime, newEndTime } of movements) {
    const sectionIndex = updatedSections.findIndex(s => s.id === section.id);
    if (sectionIndex !== -1) updatedSections[sectionIndex] = { ...section, startTime: newStartTime, endTime: newEndTime };
  }

  return updatedSections;
}
