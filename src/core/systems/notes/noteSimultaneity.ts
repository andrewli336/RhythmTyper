// Which notes happen at the same time, the one version both renderers use

import { NOTE_TIME_EPSILON } from '../../../constants/gameplayConstants';
import { kindOf } from '../../../../shared/noteKinds';
import { getColorSkin } from '../../rendering/colorSkinManager';
import { DEFAULT_COLOR_SKIN } from '../../../constants/defaultColorSkin';
import type { Note } from '../../../../shared/types';
import { bisect } from '../../../lib/utils/bisect';

// Whether a time is part of a chord
export interface SimultaneityIndex {
  has(time: number | null | undefined): boolean;
}

// The parts of a note the index reads
type ChordNote = Pick<Note, 'type' | 'key' | 'startTime' | 'endTime' | 'block'>;

// With "ignore simultaneous for hold notes" turned on, holds don't make any events at all
function isIgnoreHoldNotesForSimultaneity(): boolean {
  return (getColorSkin()?.ignoreSimultaneousForHoldNotes ?? DEFAULT_COLOR_SKIN.ignoreSimultaneousForHoldNotes) === true;
}

// The index for a list with nothing simultaneous, also used before initialize runs
const EMPTY_SIMULTANEITY_INDEX: SimultaneityIndex = { has: () => false };

// `has(time)` over sorted cluster bounds that don't overlap
function createIndex(lo: readonly number[], hi: readonly number[]): SimultaneityIndex {
  return {
    has(time) {
      if (time == null) return false;
      const found = bisect(lo, start => start <= time) - 1;
      return found >= 0 && time <= hi[found];
    }
  };
}

// Events cluster within NOTE_TIME_EPSILON of the cluster's first event, so near-ties can't creep
// Rounding instead would split chords that straddle a 1ms boundary
// Pass the full list, since simultaneity is global
function computeSimultaneityIndex(
  notes: readonly ChordNote[] | null | undefined, ignoreHoldNotes: boolean = isIgnoreHoldNotesForSimultaneity()
): SimultaneityIndex {
  if (!notes || notes.length === 0) return EMPTY_SIMULTANEITY_INDEX;

  const events: { time: number; key: string }[] = [];
  notes.forEach(note => {
    if (ignoreHoldNotes && note.type === 'hold') return;
    // A mine isn't a note you hit, so it doesn't make a chord (noteKinds `chord`)
    if (!kindOf(note)?.chord) return;
    const startTime = note.startTime;
    const key = note.block === undefined ? note.key : `block:${note.block}`;
    if (startTime != null) events.push({ time: startTime, key });
    if (note.type === 'hold' && note.endTime != null) {
      events.push({ time: note.endTime, key });
    }
  });
  if (events.length < 2) return EMPTY_SIMULTANEITY_INDEX;

  events.sort((a, b) => a.time - b.time);

  const lo: number[] = [];
  const hi: number[] = [];
  let clusterStart = events[0].time;
  let clusterEnd = events[0].time;
  let clusterKeys = new Set([events[0].key]);

  const flushCluster = () => {
    if (clusterKeys.size > 1) {
      lo.push(clusterStart);
      hi.push(clusterEnd);
    }
  };

  for (let i = 1; i < events.length; i++) {
    const { time, key } = events[i];
    if (time - clusterStart <= NOTE_TIME_EPSILON) {
      clusterEnd = time;
      clusterKeys.add(key);
    } else {
      flushCluster();
      clusterStart = time;
      clusterEnd = time;
      clusterKeys = new Set([key]);
    }
  }
  flushCluster();

  return lo.length === 0 ? EMPTY_SIMULTANEITY_INDEX : createIndex(lo, hi);
}

// Keyed by the notes array itself (edits replace it), then by the ignore-holds flag
const _cache = new WeakMap<readonly ChordNote[], Map<boolean, SimultaneityIndex>>();

export function getSimultaneityIndexCached(
  notes: readonly ChordNote[] | null | undefined, ignoreHoldNotes: boolean = isIgnoreHoldNotesForSimultaneity()
): SimultaneityIndex {
  if (!notes) return EMPTY_SIMULTANEITY_INDEX;
  let byFlag = _cache.get(notes);
  if (!byFlag) {
    byFlag = new Map();
    _cache.set(notes, byFlag);
  }
  let index = byFlag.get(ignoreHoldNotes);
  if (!index) {
    index = computeSimultaneityIndex(notes, ignoreHoldNotes);
    byFlag.set(ignoreHoldNotes, index);
  }
  return index;
}

export function isNoteSimultaneous(
  noteTime: number | null | undefined, allNotes: readonly ChordNote[] | null | undefined,
  ignoreHoldNotes: boolean = isIgnoreHoldNotesForSimultaneity()
): boolean {
  if (noteTime == null || !allNotes) return false;
  return getSimultaneityIndexCached(allNotes, ignoreHoldNotes).has(noteTime);
}
