// Block notes (shared/blocks.ts) on the client, where notes are in seconds
import * as shared from '../../../../shared/blocks';
import type { BlockId, Note } from '../../../../shared/types';

// The parts of a note these read
type BridgedNote = Pick<Note, 'key' | 'bridges'>;
interface CatchableNote {
  type?: string;
  catchStart?: unknown;
  catchEnd?: unknown;
}

export const countedNotes = shared.countedNotes;
export const isMine = shared.isMine;
export const withoutBlock = shared.withoutBlock;
export const normalizeBlocks = <T extends shared.BlockNote>(notes: T[]): T[] => shared.normalizeBlocks(notes, 1);
export const canFormBlock = (notes: readonly shared.BlockNote[] | null | undefined): boolean => shared.canFormBlock(notes, 1);

// A block's saved bridges as unique key pairs, or null to bridge automatically
export function bridgePairs(members: readonly BridgedNote[]): [string, string][] | null {
  const pairs: [string, string][] = [];
  for (const m of members) {
    for (const other of m.bridges || []) if (m.key < other) pairs.push([m.key, other]);
  }
  return pairs.length ? pairs : null;
}

// Notes grouped by block id in order, leaving out notes in no block
export function groupBlocks<T extends { block?: BlockId }>(notes: readonly T[]): Map<BlockId, T[]> {
  const blocks = new Map<BlockId, T[]>();
  for (const note of notes) {
    if (note.block === undefined) continue;
    const members = blocks.get(note.block);
    if (members) members.push(note);
    else blocks.set(note.block, [note]);
  }
  return blocks;
}

// Judged by a held key instead of a press, at its start or at its end
export const isCatchAtStart = (note: CatchableNote): boolean => note.type === 'catch' || (note.type === 'hold' && !!note.catchStart);
export const isCatchAtEnd = (note: CatchableNote): boolean => note.type === 'hold' && !!note.catchEnd;

// Whether `note` is the member a lapsed block is judged through (a note in no block always is)

// As a catch: the member whose key is held, or the first one if every member is
// a catch and none of them are held (a catch miss)
export function judgesBlockCatch<N>(
  note: N, members: readonly N[] | null, isCatch: (note: N) => boolean, isHeld: (note: N) => boolean
): boolean {
  if (!members) return true;
  const held = members.find(m => isCatch(m) && isHeld(m));
  return held ? held === note : members.every(isCatch) && members[0] === note;
}

// As a plain miss: the first member that isn't a catch
export function judgesBlockMiss<N>(note: N, members: readonly N[] | null, isCatch: (note: N) => boolean): boolean {
  return !members || members.find(m => !isCatch(m)) === note;
}
