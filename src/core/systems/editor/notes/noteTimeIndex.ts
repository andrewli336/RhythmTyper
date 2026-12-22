// Finds the notes overlapping a time range, using a sorted copy of each notes array
// Notes arrays are never changed in place, so the copy stays valid
// The search starts `maxHoldLength` before `from` so long holds still get found

import { bisect } from '../../../../lib/utils/bisect';

// What the index reads from a note: a hold's end is its endTime
export interface TimedNote {
  type?: string;
  startTime: number;
  endTime?: number;
}

interface NoteIndex<N> {
  sorted: readonly N[];
  maxHoldLength: number;
}

// A hold's end, otherwise its start
export const noteEnd = (note: TimedNote): number => (note.type === 'hold' ? note.endTime! : note.startTime);

const cache = new WeakMap<readonly TimedNote[], NoteIndex<TimedNote>>();

const buildIndex = <N extends TimedNote>(notes: readonly N[]): NoteIndex<N> => {
  let sorted = notes;
  for (let i = 1; i < notes.length; i++) {
    if (notes[i].startTime < notes[i - 1].startTime) {
      sorted = [...notes].sort((a, b) => a.startTime - b.startTime);
      break;
    }
  }
  let maxHoldLength = 0;
  for (const note of sorted) {
    if (note.type === 'hold') maxHoldLength = Math.max(maxHoldLength, note.endTime! - note.startTime);
  }
  return { sorted, maxHoldLength };
};

const indexOf = <N extends TimedNote>(notes: readonly N[]): NoteIndex<N> => {
  let index = cache.get(notes) as NoteIndex<N> | undefined;
  if (!index) {
    index = buildIndex(notes);
    cache.set(notes, index);
  }
  return index;
};

export const notesInRange = <N extends TimedNote>(notes: readonly N[] | null | undefined, from: number, to: number): N[] => {
  const result: N[] = [];
  forEachNoteInRange(notes, from, to, note => { result.push(note); });
  return result;
};

// notesInRange without building the array, for ranges that cover most of the map
export const forEachNoteInRange = <N extends TimedNote>(
  notes: readonly N[] | null | undefined, from: number, to: number, fn: (note: N) => void
): void => {
  if (!notes || notes.length === 0) return;
  const { sorted, maxHoldLength } = indexOf(notes);
  for (let i = bisect(sorted, note => note.startTime < from - maxHoldLength); i < sorted.length; i++) {
    const note = sorted[i];
    if (note.startTime > to) break;
    if (noteEnd(note) >= from) fn(note);
  }
};

// Caches a function's result per array, by the array's reference
// Any extra arguments must also be identical for the cached result to be reused
export const memoByArray = <A extends object | null | undefined, R extends unknown[], V>(
  fn: (array: A, ...rest: R) => V
): ((array: A, ...rest: R) => V) => {
  const results = new WeakMap<object, { rest: R; value: V }>();
  return (array: A, ...rest: R): V => {
    if (!array) return fn(array, ...rest);
    const hit = results.get(array);
    if (hit && hit.rest.length === rest.length && hit.rest.every((v, i) => v === rest[i])) return hit.value;
    const value = fn(array, ...rest);
    results.set(array, { rest, value });
    return value;
  };
};
