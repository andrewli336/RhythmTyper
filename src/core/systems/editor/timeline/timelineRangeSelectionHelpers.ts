// Right-click drag selection on the timeline
// Its edges are deliberately inclusive, unlike the exclusive overlap checks elsewhere

import type { MapNote, MapTypingSection } from '../../../../types/notes';
import type { EditorBurst, ObjectId } from '../editorDocument';

type Spanned = { startTime: number; endTime?: number };

const inRange = (t: number, startTime: number, endTime: number): boolean => t >= startTime && t <= endTime;

// Whether a span (a hold or a burst) overlaps [startTime, endTime]
const spanInRange = (item: Spanned, startTime: number, endTime: number): boolean =>
  item.startTime <= endTime && item.endTime! >= startTime;

// Taps in the range and holds overlapping it
// With `skipHoldBodies`, from Ctrl/Cmd, only holds whose start or end is in the range, so you can
// select the notes under a long hold on their own
export function getNotesInTimeRange<N extends Pick<MapNote, 'type' | 'startTime' | 'endTime'>>(
  composedNotes: readonly N[] | null | undefined, startTime: number, endTime: number, { skipHoldBodies = false }: { skipHoldBodies?: boolean } = {}
): N[] {
  return (composedNotes || []).filter(note => {
    if (note.type !== 'hold') return inRange(note.startTime, startTime, endTime);
    return skipHoldBodies
      ? inRange(note.startTime, startTime, endTime) || inRange(note.endTime!, startTime, endTime)
      : spanInRange(note, startTime, endTime);
  });
}

// Bursts overlapping the range, selected through selectedNotes like notes
export function getBurstsInTimeRange<B extends Pick<EditorBurst, 'startTime' | 'endTime'>>(bursts: readonly B[] | null | undefined, startTime: number, endTime: number): B[] {
  return (bursts || []).filter(burst => spanInRange(burst, startTime, endTime));
}

export function getSectionsInTimeRange<S extends Pick<MapTypingSection, 'startTime' | 'endTime'>>(typingSections: readonly S[] | null | undefined, startTime: number, endTime: number): S[] {
  return (typingSections || []).filter(section =>
    (section.startTime >= startTime && section.startTime <= endTime) ||
    (section.endTime >= startTime && section.endTime <= endTime) ||
    (section.startTime <= startTime && section.endTime >= endTime)
  );
}

// baseSet = null replaces the selection, and a snapshot Set adds to it
export function buildSelectionSet(baseSet: ReadonlySet<ObjectId> | null | undefined, items: readonly { id?: ObjectId }[] | null | undefined): Set<ObjectId> {
  const result = new Set(baseSet ?? null);
  (items || []).forEach(item => result.add(item.id));
  return result;
}
