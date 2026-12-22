// Burst notes in the editor, kept in `bursts` with times in seconds, apart from `composedNotes`
// That way nothing that edits taps and holds has to know about them
// They only rejoin the notes on export

import { BURST_MAX_COUNT, BURST_MIN_COUNT, burstCount, burstKeys, splitBursts } from '../../../../../shared/bursts';
import { generateUniqueId } from '../../../../lib/utils/idGenerator';
import { DEFAULT_LAYER_ID } from '../compose/layerHelpers';
import { NOTE_TIME_EPSILON } from '../../../../constants/gameplayConstants';
import { getKeyAtPosition, getKeyPosition } from '../../keyboard/noteMirrorHelpers';
import type { EditorBurst, ObjectId } from '../editorDocument';
import type { RtmFileNote } from '../../maps/rtmValidation';

// A burst the way a difficulty file saves it (ms)
interface BurstFileNote {
  type: 'burst';
  key: string;
  keys: string[];
  startTime: number;
  endTime: number;
  count: number;
  layer: string;
}

// A new burst asks for one press per 1/4 beat of its length
const PRESSES_PER_BEAT = 4;

// One press per 1/4 beat over the span, and at least one
export function defaultBurstCount(startTime: number, endTime: number, bpm: number): number {
  const beats = ((endTime - startTime) * (bpm > 0 ? bpm : 120)) / 60;
  return Math.min(BURST_MAX_COUNT, Math.max(BURST_MIN_COUNT, Math.round(beats * PRESSES_PER_BEAT)));
}

export function createBurst({ key, startTime, endTime, count, layer = DEFAULT_LAYER_ID }: {
  key: string; startTime: number; endTime: number; count: number; layer?: string;
}): EditorBurst & { id: string; layer: string } {
  const k = key.toLowerCase();
  return { id: generateUniqueId(), type: 'burst', key: k, keys: [k], startTime, endTime, count, layer };
}

const sameSpan = (a: Pick<EditorBurst, 'startTime' | 'endTime'>, b: Pick<EditorBurst, 'startTime' | 'endTime'>): boolean => Math.abs(a.startTime - b.startTime) < NOTE_TIME_EPSILON
  && Math.abs(a.endTime - b.endTime) < NOTE_TIME_EPSILON;

// Adds a one-key burst, or the key to a burst already at that time, so held keys make one burst
export function addBurst(bursts: readonly EditorBurst[], burst: EditorBurst): EditorBurst[] {
  const same = bursts.find(b => sameSpan(b, burst));
  if (!same) return [...bursts, burst].sort((a, b) => a.startTime - b.startTime);
  return bursts.map(b => (b === same ? withKeys(b, [...burstKeys(b), ...burstKeys(burst)]) : b));
}

// Sets its keys to `keys` with `key` first, and leaves it as it is if no keys would be left
function withKeys<B extends EditorBurst>(burst: B, keys: readonly string[]): B {
  const unique = [...new Set(keys.map(k => k.toLowerCase()))];
  if (unique.length === 0) return burst;
  return { ...burst, key: unique[0], keys: unique };
}

// Adds every key in `keys` to it, or takes them out with `remove`
export function paintBurstKeys<B extends EditorBurst>(burst: B, keys: readonly string[], remove = false): B {
  const set = new Set(keys.map(k => k.toLowerCase()));
  const current = burstKeys(burst);
  return withKeys(burst, remove ? current.filter(k => !set.has(k)) : [...current, ...set]);
}

// Shifts every key by the step from startKey to endKey, or null if one would leave the keyboard
// The spacebar stays put, as it does for notes
export function moveBurstKeys<B extends EditorBurst>(burst: B, startKey: string, endKey: string, numberRowEnabled: boolean | undefined = false): B | null {
  const from = getKeyPosition(startKey);
  const to = getKeyPosition(endKey);
  if (!from || !to || from.isSpacebar || to.isSpacebar) return null;
  const keys: string[] = [];
  for (const key of burstKeys(burst)) {
    const pos = getKeyPosition(key);
    if (!pos) return null;
    if (pos.isSpacebar) { keys.push(key); continue; }
    const moved = getKeyAtPosition(pos.row + to.row - from.row, pos.col + to.col - from.col);
    if (moved === null || (!numberRowEnabled && getKeyPosition(moved)!.row === -1)) return null;
    keys.push(moved);
  }
  return withKeys(burst, keys);
}

export function adjustBurstCount<B extends EditorBurst>(burst: B, delta: number): B {
  return { ...burst, count: burstCount({ count: burstCount(burst) + delta }) };
}

// Every burst in `ids` changed by `change`, or the same array if none is
export function updateBursts<B extends EditorBurst>(bursts: B[], ids: ReadonlySet<ObjectId>, change: (burst: B) => B): B[] {
  if (!bursts.some(b => ids.has(b.id))) return bursts;
  return bursts.map(b => (ids.has(b.id) ? change(b) : b));
}

// The arrow-key nudge, which moves only the end with `lengthen`
// Null if any burst would leave the song or end at or before its start
export function nudgeBursts<B extends EditorBurst>(
  bursts: B[] | null | undefined, ids: ReadonlySet<ObjectId>, direction: number, lengthen: boolean,
  step: (time: number, direction: number) => number, duration: number
): B[] | null | undefined {
  if (!bursts?.some(b => ids.has(b.id))) return bursts;
  const next: B[] = [];
  for (const b of bursts) {
    if (!ids.has(b.id)) { next.push(b); continue; }
    const startTime = lengthen ? b.startTime : step(b.startTime, direction);
    const endTime = step(b.endTime, direction);
    if (startTime < 0 || endTime <= startTime || endTime > duration) return null;
    next.push({ ...b, startTime, endTime });
  }
  return next;
}

// The bursts in a file's notes (ms), converted to the editor's seconds, each with an id
export function burstsFromFileNotes(notes: RtmFileNote[] | null | undefined): EditorBurst[] {
  return splitBursts(notes || []).bursts.map(b => ({
    ...b, id: b.id ?? generateUniqueId(), startTime: b.startTime / 1000, endTime: b.endTime / 1000,
  }) as EditorBurst);
}

// Its bursts as notes in a file (ms)
export function burstsToFileNotes(
  bursts: readonly EditorBurst[] | null | undefined, layerOf: (b: EditorBurst) => string = (b) => b.layer ?? DEFAULT_LAYER_ID
): BurstFileNote[] {
  return (bursts || []).map((b): BurstFileNote => {
    const keys = burstKeys(b);
    return {
      type: 'burst',
      // Undefined with no keys, filtered out below
      key: keys[0],
      keys,
      startTime: Math.round(b.startTime * 1000),
      endTime: Math.round(b.endTime * 1000),
      count: burstCount(b),
      layer: layerOf(b),
    };
  }).filter(n => n.key && n.endTime > n.startTime);
}
