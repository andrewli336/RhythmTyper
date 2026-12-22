// The editor's note transforms (mirror, reverse, randomise, drag) and the Random mod's seeded layout

import { checkTapNoteConflict, checkHoldNoteOverlap } from '../notes/noteValidationHelpers';
import { NOTE_TIME_EPSILON } from '../../../constants/gameplayConstants';
import { CORE_KEY_LIST, NUMBER_ROW_KEY_LIST } from '../../../../shared/keys';
import { indexNotesByKey, sameKeyNotesNear } from '../editor/compose/keyboardInputHelpers';
import type { MapNote } from '../../../types/notes';

// The parts of a note the transforms read; ids are only compared, so any id type works
type MirrorNote = Pick<MapNote, 'type' | 'key' | 'startTime' | 'endTime'> & { id?: string | number };

type SelectedNoteIds = ReadonlySet<string | number | undefined>;

type MirrorMap = ReadonlyMap<string, string>;

// Row -1 is the number row, and 3 is the spacebar
interface KeyGridPosition {
  row: number;
  col: number;
  isSpacebar?: boolean;
}

// The three rows of ten, top to bottom
const ROWS = [0, 10, 20].map(i => CORE_KEY_LIST.slice(i, i + 10));

const reversed = <T>(row: readonly T[]): T[] => [...row].reverse();

function createHorizontalMirrorMap(): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of [...ROWS, NUMBER_ROW_KEY_LIST]) {
    reversed(row).forEach((target, col) => map.set(row[col], target));
  }
  map.set(' ', ' ');
  return map;
}

// With 3 rows, row 0 swaps with row 2
// With the number row, the number row swaps with zxcv, and qwerty with asdf
function createVerticalMirrorMap(numberRowEnabled = false): Map<string, string> {
  const swaps = numberRowEnabled
    ? [[NUMBER_ROW_KEY_LIST, ROWS[2]], [ROWS[0], ROWS[1]]]
    : [[ROWS[0], ROWS[2]], [ROWS[1], ROWS[1]], [NUMBER_ROW_KEY_LIST, NUMBER_ROW_KEY_LIST]];
  const map = new Map<string, string>();
  for (const [a, b] of swaps) {
    a.forEach((key, col) => {
      map.set(key, b[col]);
      map.set(b[col], key);
    });
  }
  map.set(' ', ' ');
  return map;
}

const horizontalMap = createHorizontalMirrorMap();
const verticalMap3Row = createVerticalMirrorMap(false);
const verticalMap4Row = createVerticalMirrorMap(true);

export function getHorizontalMirrorMap(): Map<string, string> {
  return horizontalMap;
}

export function getVerticalMirrorMap(numberRowEnabled = false): Map<string, string> {
  return numberRowEnabled ? verticalMap4Row : verticalMap3Row;
}

const endOf = (note: MirrorNote): number => note.type === 'hold' ? note.endTime! : note.startTime;

// Inclusive, so notes that only touch end to start still collide
const spansTouch = (a: MirrorNote, b: MirrorNote): boolean =>
  a.startTime <= endOf(b) + NOTE_TIME_EPSILON && endOf(a) >= b.startTime - NOTE_TIME_EPSILON;

// Same-key collisions between selected and unselected notes, through the key index so big maps stay fast
function selectedCollide(
  notes: readonly MirrorNote[], selectedNoteIds: SelectedNoteIds, collides: (note: MirrorNote, existing: MirrorNote) => boolean
): boolean {
  const nonSelected = indexNotesByKey(notes.filter(n => !selectedNoteIds.has(n.id)));
  return notes.some(note => selectedNoteIds.has(note.id)
    && sameKeyNotesNear(nonSelected, note, note.startTime, endOf(note))
      .some((existing: MirrorNote) => existing.key === note.key && collides(note, existing)));
}

// Returns a new notes array, or null if there's a conflict
export function mirrorSelectedNotes<N extends MirrorNote>(
  selectedNoteIds: SelectedNoteIds, composedNotes: readonly N[], mirrorMap: MirrorMap
): N[] | null {
  const mirroredNotes: N[] = [];
  for (const note of composedNotes) {
    if (!selectedNoteIds.has(note.id)) {
      mirroredNotes.push(note);
      continue;
    }
    const mirroredKey = mirrorMap.get(note.key);
    if (mirroredKey === undefined) return null;
    mirroredNotes.push({ ...note, key: mirroredKey });
  }

  return selectedCollide(mirroredNotes, selectedNoteIds, spansTouch) ? null : mirroredNotes;
}

// Reverses the selected notes' key order without changing timing, or null on a conflict
export function reverseSelectedNotes<N extends MirrorNote>(selectedNoteIds: SelectedNoteIds, composedNotes: readonly N[]): N[] | null {
  const selectedSorted = composedNotes
    .filter(n => selectedNoteIds.has(n.id))
    .sort((a, b) => a.startTime - b.startTime);

  if (selectedSorted.length < 2) return null;

  const reversedKeys = reversed(selectedSorted.map(n => n.key));
  const keyMap = new Map(selectedSorted.map((n, i) => [n.id, reversedKeys[i]]));
  const newNotes = composedNotes.map(note => keyMap.has(note.id) ? { ...note, key: keyMap.get(note.id)! } : note);

  // The selected notes swap keys with each other, so they can collide with each other too
  const conflict = newNotes.some(note => selectedNoteIds.has(note.id) && newNotes.some(other =>
    other.id !== note.id && other.key === note.key && spansTouch(note, other)));
  return conflict ? null : newNotes;
}

// mulberry32, so a Random replay's seed rebuilds its layout
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleArray<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const shuffled = [...arr];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const r = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[r]] = [shuffled[r], shuffled[i]];
  }
  return shuffled;
}

// Pass seededRandom(seed) as rng when the layout has to be rebuildable (replays)
function randomizeNotePlacement<N extends MirrorNote>(
  notesToRandomize: readonly N[], existingNotes: readonly MirrorNote[], allowedKeys: readonly string[], rng: () => number = Math.random
): N[] {
  const sorted = [...notesToRandomize].sort((a, b) => a.startTime - b.startTime);
  const placed: MirrorNote[] = [...existingNotes];

  for (const note of sorted) {
    const assignedKey = shuffleArray(allowedKeys, rng).find(candidateKey => note.type === 'hold'
      ? !checkHoldNoteOverlap(note.startTime, note.endTime!, candidateKey, placed)
      : !checkTapNoteConflict(note.startTime, candidateKey, placed));
    placed.push({ ...note, key: assignedKey ?? note.key });
  }

  return placed.slice(existingNotes.length) as N[];
}

// Must place notes exactly like randomizeNotePlacement(notes, [], keys, rng), but in one pass
// because the server runs it too, where the quadratic version would block the event loop
export function randomizeLayout<N extends MirrorNote>(notes: readonly N[], allowedKeys: readonly string[], rng: () => number): N[] {
  const sorted = [...notes].sort((a, b) => a.startTime - b.startTime);
  const busyUntil = new Map<string, number>();
  return sorted.map(note => {
    const assignedKey = shuffleArray(allowedKeys, rng)
      .find(key => !((busyUntil.get(key) as number) > note.startTime - NOTE_TIME_EPSILON)) ?? note.key;
    busyUntil.set(assignedKey, Math.max(busyUntil.get(assignedKey) ?? -Infinity, endOf(note)));
    return { ...note, key: assignedKey };
  });
}

export function randomizeSelectedNotes<N extends MirrorNote>(
  selectedNoteIds: SelectedNoteIds, composedNotes: readonly N[], numberRowEnabled = false, spacebarEnabled = false
): N[] | null {
  if (selectedNoteIds.size === 0) return null;

  const allowedKeys: string[] = [...CORE_KEY_LIST];
  if (numberRowEnabled) allowedKeys.push(...NUMBER_ROW_KEY_LIST);
  if (spacebarEnabled) allowedKeys.push(' ');

  const nonSelected = composedNotes.filter(n => !selectedNoteIds.has(n.id));
  const selected = composedNotes.filter(n => selectedNoteIds.has(n.id));
  const randomizedById = new Map(randomizeNotePlacement(selected, nonSelected, allowedKeys).map(n => [n.id, n]));

  return composedNotes.map(n => randomizedById.get(n.id) ?? n);
}

// Rows from top to bottom, with row -1 the number row
const ALL_ROWS = [NUMBER_ROW_KEY_LIST, ...ROWS];

const keyPositionMap = new Map<string, KeyGridPosition>();
ALL_ROWS.forEach((keys, i) => keys.forEach((key, col) => keyPositionMap.set(key, { row: i - 1, col })));
keyPositionMap.set(' ', { row: 3, col: 0, isSpacebar: true });

export function getKeyPosition(key: string): KeyGridPosition | null {
  return keyPositionMap.get(key) || null;
}

// row -1 is the number row; null if out of bounds
export function getKeyAtPosition(row: number, col: number): string | null {
  return ALL_ROWS[row + 1]?.[col] ?? null;
}

// Moves the selected notes by startKey→endKey, or null if any would leave bounds or overlap
export function calculateRelativeMove<N extends MirrorNote>(
  selectedNoteIds: SelectedNoteIds, composedNotes: readonly N[], startKey: string, endKey: string, numberRowEnabled = false
): N[] | null {
  const startPos = getKeyPosition(startKey);
  const endPos = getKeyPosition(endKey);
  if (!startPos || !endPos || startPos.isSpacebar || endPos.isSpacebar) return null;

  const deltaRow = endPos.row - startPos.row;
  const deltaCol = endPos.col - startPos.col;
  if (deltaRow === 0 && deltaCol === 0) return null;

  const movedNotes: N[] = [];
  for (const note of composedNotes) {
    if (!selectedNoteIds.has(note.id)) {
      movedNotes.push(note);
      continue;
    }

    const pos = getKeyPosition(note.key);
    if (!pos) return null;

    // Spacebar notes stay where they are during relative moves
    if (pos.isSpacebar) {
      movedNotes.push(note);
      continue;
    }

    const targetKey = getKeyAtPosition(pos.row + deltaRow, pos.col + deltaCol);
    // The number row counts as out of bounds when it isn't part of the active layout
    if (targetKey === null || (!numberRowEnabled && NUMBER_ROW_KEY_LIST.includes(targetKey))) return null;

    movedNotes.push({ ...note, key: targetKey });
  }

  const near = (a: number, b: number): boolean => Math.abs(a - b) < NOTE_TIME_EPSILON;
  const collides = (moved: MirrorNote, existing: MirrorNote): boolean => {
    const movedEnd = endOf(moved);
    const existingEnd = endOf(existing);
    if (near(moved.startTime, existing.startTime) || near(moved.startTime, existingEnd)
      || near(movedEnd, existing.startTime) || near(movedEnd, existingEnd)) return true;
    return (moved.type === 'hold' || existing.type === 'hold')
      && moved.startTime < existingEnd && movedEnd > existing.startTime;
  };
  return selectedCollide(movedNotes, selectedNoteIds, collides) ? null : movedNotes;
}
