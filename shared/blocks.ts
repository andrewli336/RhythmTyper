// A block is a group of notes at the same time that share a `block` id
// Hitting one is enough, and the group is judged as one note
// So anything counting judgments or feeding a formula must read countedNotes
//
// `bridges` are joins drawn between members, only for looks
// Mines are handled here too, because they never count

import { isBurst } from './bursts';
import type { BlockId } from './types';

// Loosely typed because the same code reads both ms (server) and seconds (client)
export interface BlockNote {
  type?: string;
  key?: unknown;
  startTime?: number;
  time?: number;
  endTime?: number;
  block?: unknown;
  bridges?: unknown;
}

// Wider than the 1ms grid so ms and seconds agree
// A 1ms gap can come out just above or below 0.001 in floating point
const TOLERANCE_MS = 1.5;
const MAX_ID_LENGTH = 64;

const isBlockId = (id: unknown): id is BlockId => (typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH)
  || (typeof id === 'number' && Number.isFinite(id));

// A tap's or catch's start can be `time`, as in .rtm files, or `startTime`
// A hold's start is always `startTime`
const startOf = (note: BlockNote): number => Number(note.startTime ?? note.time);
const keyOf = (note: BlockNote): string => String(note.key).toLowerCase();
// unitsPerSecond is 1 for seconds and 1000 for ms
const toleranceIn = (unitsPerSecond: number): number => TOLERANCE_MS * unitsPerSecond / 1000;

const isMine = (note: BlockNote | null | undefined): boolean => !!note && note.type === 'mine';

// Taps and catches can mix, holds only go with holds that end together, and mines never fit
const fitsWith = (a: BlockNote, b: BlockNote, tolerance: number): boolean => !isMine(a) && !isMine(b)
  && (a.type === 'hold') === (b.type === 'hold')
  && Math.abs(startOf(a) - startOf(b)) <= tolerance
  && (a.type !== 'hold' || Math.abs(Number(a.endTime) - Number(b.endTime)) <= tolerance);

// Whether these notes could make one block
function canFormBlock(notes: readonly BlockNote[] | null | undefined, unitsPerSecond: number): boolean {
  if (!notes || notes.length < 2) return false;
  const tolerance = toleranceIn(unitsPerSecond);
  const first = notes[0];
  return notes.every(note => fitsWith(first, note, tolerance))
    && new Set(notes.map(keyOf)).size === notes.length;
}

// For each block id, the largest set of notes that still fits keeps it, or the first one on a tie
function strayBlockNotes<T extends BlockNote>(notes: readonly T[], unitsPerSecond: number): Set<T> {
  const tolerance = toleranceIn(unitsPerSecond);
  const strays = new Set<T>();
  const byId = new Map<BlockId, T[]>();
  for (const note of notes) {
    if (note.block === undefined) continue;
    // A burst is already a group of keys, so it's never in a block
    if (!isBlockId(note.block) || isMine(note) || isBurst(note)) strays.add(note);
    else byId.set(note.block, [...(byId.get(note.block) || []), note]);
  }

  for (const members of byId.values()) {
    // Groups of members that fit together, each one a key -> note map
    const groups: Map<string, T>[] = [];
    for (const note of members) {
      const group = groups.find(g => fitsWith(g.values().next().value!, note, tolerance));
      if (!group) groups.push(new Map([[keyOf(note), note]]));
      else if (group.has(keyOf(note))) strays.add(note);
      else group.set(keyOf(note), note);
    }
    const kept = groups.reduce((best, g) => (g.size > best.size ? g : best));
    for (const group of groups) {
      if (group !== kept || group.size < 2) group.forEach(note => strays.add(note));
    }
  }
  return strays;
}

function withoutBlock<T extends BlockNote>(note: T): Omit<T, 'block' | 'bridges'> {
  const { block: _block, bridges: _bridges, ...rest } = note;
  return rest;
}

const sameList = (a: unknown, b: readonly string[]): boolean => Array.isArray(a) && a.length === b.length && a.every((k, i) => k === b[i]);

// Each note whose `bridges` change, mapped to its cleaned-up list
// undefined means the note's bridges are removed
function bridgeFixes<T extends BlockNote>(notes: readonly T[], unitsPerSecond: number): Map<T, string[] | undefined> {
  const strays = strayBlockNotes(notes, unitsPerSecond);
  const fixes = new Map<T, string[] | undefined>();
  const byId = new Map<unknown, T[]>();
  for (const note of notes) {
    if (note.block === undefined || strays.has(note)) {
      if (note.bridges !== undefined) fixes.set(note, undefined);
    } else {
      byId.set(note.block, [...(byId.get(note.block) || []), note]);
    }
  }
  for (const members of byId.values()) {
    const partners = new Map(members.map(m => [keyOf(m), new Set<string>()]));
    for (const m of members) {
      if (!Array.isArray(m.bridges)) continue;
      for (const other of m.bridges) {
        const k = typeof other === 'string' ? other.toLowerCase() : null;
        if (k === null || k === keyOf(m) || !partners.has(k)) continue;
        partners.get(keyOf(m))!.add(k);
        partners.get(k)!.add(keyOf(m));
      }
    }
    for (const m of members) {
      const list = [...partners.get(keyOf(m))!].sort();
      if (list.length === 0) {
        if (m.bridges !== undefined) fixes.set(m, undefined);
      } else if (!sameList(m.bridges, list)) {
        fixes.set(m, list);
      }
    }
  }
  return fixes;
}

// Drops invalid blocks and normalizes `bridges`, returning the same array if nothing changes
function normalizeBlocks<T extends BlockNote>(notes: T[], unitsPerSecond: number): T[] {
  const strays = strayBlockNotes(notes, unitsPerSecond);
  const fixes = bridgeFixes(notes, unitsPerSecond);
  if (strays.size === 0 && fixes.size === 0) return notes;
  return notes.map(note => {
    if (strays.has(note)) return withoutBlock(note) as T;
    if (!fixes.has(note)) return note;
    const bridges = fixes.get(note);
    if (bridges) return { ...note, bridges };
    const { bridges: _bridges, ...rest } = note;
    return rest as T;
  });
}

// Keeps one note per block, the first, and returns the same array if there are no blocks
function collapseBlocks<T extends BlockNote>(notes: T[]): T[];
function collapseBlocks<T extends BlockNote>(notes: T[] | null | undefined): T[] | null | undefined;
function collapseBlocks<T extends BlockNote>(notes: T[] | null | undefined): T[] | null | undefined {
  if (!notes || !notes.some(n => n.block !== undefined)) return notes;
  const seen = new Set();
  return notes.filter(note => {
    if (note.block === undefined) return true;
    if (seen.has(note.block)) return false;
    seen.add(note.block);
    return true;
  });
}

// The notes a play judges, one per block and no mines
// Every count and formula must read these
function countedNotes<T extends BlockNote>(notes: T[]): T[];
function countedNotes<T extends BlockNote>(notes: T[] | null | undefined): T[] | null | undefined;
function countedNotes<T extends BlockNote>(notes: T[] | null | undefined): T[] | null | undefined {
  const collapsed = collapseBlocks(notes);
  return collapsed && collapsed.some(isMine) ? collapsed.filter(n => !isMine(n)) : collapsed;
}

// A pressed mine is an extra miss, so a play's judgments can exceed the difficulty's by this many
function mineCount(notes: readonly BlockNote[] | null | undefined): number {
  return (notes || []).filter(isMine).length;
}

export { bridgeFixes, canFormBlock, countedNotes, isMine, mineCount, normalizeBlocks, strayBlockNotes, withoutBlock };
