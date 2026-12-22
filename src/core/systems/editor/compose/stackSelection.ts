// Shift-clicking a key with stacked notes steps outward, adding the innermost unselected one,
// and deselects the whole visible stack once it's all selected
import type { ObjectId } from '../editorDocument';

// `stack` is the key's visible notes, nearest first
// `note` is null when the click cleared the stack
export function shiftClickStack<N extends { id?: ObjectId }>(
  selected: Iterable<ObjectId> | null | undefined, stack: readonly N[]
): { selection: Set<ObjectId>; note: N | null } {
  const selection = new Set(selected);
  const next = stack.find(note => !selection.has(note.id));
  if (next) {
    selection.add(next.id);
    return { selection, note: next };
  }
  for (const note of stack) selection.delete(note.id);
  return { selection, note: null };
}
