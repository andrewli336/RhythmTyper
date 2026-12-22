// Making, bridging and deleting block notes from what's selected in the compose tab

import { generateUniqueId } from '../../../../lib/utils/idGenerator';
import { memoByArray } from './noteTimeIndex';
import { canFormBlock, normalizeBlocks, withoutBlock } from '../../notes/blocks';
import { drawnBridgesFor } from './editorBlockBridges';
import type { BlockId } from '../../../../../shared/types';
import type { MapNote } from '../../../../types/notes';
import type { EditorDifficulty, EditorMapData, ObjectId } from '../editorDocument';
import type { DrawnBridges } from './editorBlockBridges';

export type BlockAction = 'create' | 'bridge' | 'unbridge' | 'delete';
type KeyPair = [string, string];

// Decided from the bridges as drawn (`drawn`), so removing one bridge or adding to an
// automatically bridged block keeps every other bridge where it was
const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

// Two or three selected are bridged to each other; more, automatically among them
function selectionPairs(selected: readonly MapNote[], drawn: DrawnBridges): KeyPair[] {
  if (selected.length > 3) return drawn(selected.map(withoutBlock));
  return selected.flatMap((a, i) => selected.slice(i + 1).map((b): KeyPair => [a.key, b.key]));
}

// What the block button does: 'delete' a member or a whole block, 'unbridge' two bridged members,
// 'bridge' part of a block, or 'create' one block, joining any it touches
// Memoized on the notes array and selection Set because it runs every frame
const blockAction = memoByArray((composedNotes: readonly MapNote[], selectedNotes: ReadonlySet<ObjectId>, drawn: DrawnBridges): BlockAction | null => {
  const selected = composedNotes.filter(note => selectedNotes.has(note.id));
  if (selected.length === 0) return null;
  const touched = new Set(selected.filter(n => n.block !== undefined).map(n => n.block));
  const joined = composedNotes.filter(n => selectedNotes.has(n.id) || touched.has(n.block));

  if (touched.size === 1 && selected.every(n => n.block !== undefined)) {
    if (selected.length === 1 || selected.length === joined.length) return 'delete';
    if (selected.length === 2) {
      const pairs = new Set(drawn(joined).map(([a, b]) => pairKey(a, b)));
      if (pairs.has(pairKey(selected[0].key, selected[1].key))) return 'unbridge';
    }
    return 'bridge';
  }
  return canFormBlock(joined) ? 'create' : null;
});

// The action the visible button performs, null when it isn't drawn
export function visibleBlockAction(
  difficulty: EditorDifficulty | null | undefined, selectedNotes: ReadonlySet<ObjectId> | null | undefined
): BlockAction | null {
  if (!difficulty?.blockNotesEnabled || !selectedNotes?.size || !difficulty.composedNotes) return null;
  return blockAction(difficulty.composedNotes, selectedNotes, drawnBridgesFor(difficulty));
}

export const BLOCK_ACTION_LABELS: Record<BlockAction, string> = {
  create: 'Create block', bridge: 'Add bridge', unbridge: 'Cut bridge', delete: 'Delete block',
};

// Each note of `members` with `block` and the bridges `pairs` give it
function withBridges(members: readonly MapNote[], block: BlockId | undefined, pairs: readonly KeyPair[]): Map<ObjectId, MapNote> {
  const partners = new Map(members.map((m): [string, string[]] => [m.key, []]));
  for (const [a, b] of pairs) {
    if (!partners.has(a) || !partners.has(b) || a === b) continue;
    partners.get(a)!.push(b);
    partners.get(b)!.push(a);
  }
  return new Map(members.map((m): [ObjectId, MapNote] => {
    const { bridges: _old, ...rest } = m;
    const list = [...new Set(partners.get(m.key))].sort();
    return [m.id, { ...rest, block, ...(list.length ? { bridges: list } : {}) }];
  }));
}

// Splits the members wherever `pairs` leave them unconnected
// Each part with two or more notes becomes a block, and the first part keeps the id
// A note left on its own becomes a plain note again
function splitByBridges(members: readonly MapNote[], block: BlockId | undefined, pairs: readonly KeyPair[]): Map<ObjectId, MapNote> {
  const group = new Map(members.map((m): [string, string] => [m.key, m.key]));
  const root = (k: string): string => (group.get(k) === k ? k : root(group.get(k)!));
  for (const [a, b] of pairs) group.set(root(a), root(b));
  const parts = new Map<string, MapNote[]>();
  for (const m of members) parts.set(root(m.key), [...(parts.get(root(m.key)) || []), m]);
  const out = new Map<ObjectId, MapNote>();
  [...parts.values()].forEach((part, i) => {
    if (part.length < 2) out.set(part[0].id, withoutBlock(part[0]));
    else withBridges(part, i === 0 ? block : generateUniqueId(), pairs).forEach((n, id) => out.set(id, n));
  });
  return out;
}

// The notes after pressing the button, where deleting a block keeps its notes
export function applyBlockAction(composedNotes: MapNote[], selectedNotes: ReadonlySet<ObjectId>, drawn: DrawnBridges): MapNote[] {
  const action = blockAction(composedNotes, selectedNotes, drawn);
  if (!action) return composedNotes;

  const selected = composedNotes.filter(note => selectedNotes.has(note.id));
  const first = selected[0];
  const touched = new Set(selected.filter(n => n.block !== undefined).map(n => n.block));
  const replace = (changed: ReadonlyMap<ObjectId, MapNote>): MapNote[] => composedNotes.map(note => changed.get(note.id) ?? note);

  if (action === 'delete') {
    return composedNotes.map(note => (note.block === first.block ? withoutBlock(note) : note));
  }

  const members = composedNotes.filter(n => n.block === first.block);
  if (action === 'unbridge') {
    const removed = pairKey(selected[0].key, selected[1].key);
    return replace(splitByBridges(members, first.block, drawn(members).filter(([a, b]) => pairKey(a, b) !== removed)));
  }
  if (action === 'bridge') {
    return replace(withBridges(members, first.block, [...drawn(members), ...selectionPairs(selected, drawn)]));
  }

  // create: the selection and every block it touches, at exactly one time, so
  // saving can't round them to different milliseconds
  const joined = composedNotes.filter(n => selectedNotes.has(n.id) || touched.has(n.block)).map(note => {
    return { ...note, startTime: first.startTime, ...(note.type === 'hold' ? { endTime: first.endTime } : {}) };
  });
  const block = touched.size ? [...touched][0] : generateUniqueId();
  // The mapper picks the bridges when two or three notes are selected, or when a joined block
  // already had its own
  // Otherwise bridges are automatic, as for any new big block
  const explicit = selected.length <= 3 || joined.some(n => n.bridges);
  if (!explicit) return replace(new Map(joined.map(n => [n.id, { ...withoutBlock(n), block }])));
  const kept = [...touched].flatMap(id => drawn(composedNotes.filter(n => n.block === id)));
  return replace(withBridges(joined, block, [...kept, ...selectionPairs(selected, drawn)]));
}

// A block's bridges follow its notes when they move to other keys
// A moved member, found by id in `prevNotes`, gets its new key in its partners' lists
function rekeyBridges(notes: MapNote[], prevNotes: readonly MapNote[] | null | undefined): MapNote[] {
  if (!prevNotes || !notes.some(n => n.bridges)) return notes;
  const prevKeys = new Map(prevNotes.map(n => [n.id, n.key]));
  const renames = new Map<BlockId | undefined, Map<string, string>>();
  for (const n of notes) {
    const was = prevKeys.get(n.id);
    if (n.block === undefined || was === undefined || was === n.key) continue;
    if (!renames.has(n.block)) renames.set(n.block, new Map());
    renames.get(n.block)!.set(was, n.key);
  }
  if (renames.size === 0) return notes;
  return notes.map(n => {
    const rename = n.bridges && renames.get(n.block);
    return rename ? { ...n, bridges: n.bridges!.map(k => rename.get(k) ?? k) } : n;
  });
}

// Copies of notes get blocks of their own, not a share of the originals'
export function withFreshBlocks<N extends Pick<MapNote, 'block'>>(notes: readonly N[]): N[] {
  const fresh = new Map<BlockId, string>();
  return notes.map(note => {
    if (note.block === undefined) return note;
    if (!fresh.has(note.block)) fresh.set(note.block, generateUniqueId());
    return { ...note, block: fresh.get(note.block) };
  });
}

// Keeps every block valid after an edit
// Every tracked edit passes through here from useUndoRedo, so no edit has to think about blocks
export function settleBlocks(next: EditorMapData, prev: EditorMapData | null | undefined): EditorMapData {
  let difficulties: Record<string, EditorDifficulty> | null = null;
  for (const [id, diff] of Object.entries(next?.difficulties || {})) {
    if (!diff?.composedNotes || diff.composedNotes === prev?.difficulties?.[id]?.composedNotes) continue;
    const composedNotes = normalizeBlocks(rekeyBridges(diff.composedNotes, prev?.difficulties?.[id]?.composedNotes));
    if (composedNotes === diff.composedNotes) continue;
    difficulties ??= { ...next.difficulties };
    difficulties[id] = { ...diff, composedNotes };
  }
  return difficulties ? { ...next, difficulties } : next;
}
