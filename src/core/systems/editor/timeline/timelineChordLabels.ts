// The key badges along the bottom of the editor timeline, one per note
// Each chord stacks upward in rows, and a hold keeps its row until it ends
// A column that doesn't fit gets squished
// chordLabelAt hit-tests the same positions, so a click lands on what's drawn
import { forEachNoteInRange } from '../notes/noteTimeIndex';
import { kindOf } from '../../../../../shared/noteKinds';
import { isBurst } from '../../../../../shared/bursts';
import { isCatchAtStart, isCatchAtEnd, isMine } from '../../notes/blocks';
import { CORE_KEYS, NUMBER_ROW_KEYS } from '../../../../../shared/keys';
import type { Point, Rect } from '../../../../constants/ui/editorElements';
import type { BlockId, Note } from '../../../../../shared/types';
import type { ChordLabelMetrics } from './timelineLayout';
import { bisect } from '../../../../lib/utils/bisect';

// What the badges read from a note
export type BadgeNote = Pick<Note, 'type' | 'key' | 'startTime' | 'endTime' | 'block' | 'catchStart' | 'catchEnd'>;

// A badge circle's outline, matching how gameplay draws that end of the note
export type BadgeOutlineStyle = 'solid' | 'catch' | 'mine';

// A badge from planChordLabels, where dy is its centre's distance from the timeline's top
interface PlannedBadge<N> {
  note: N;
  time: number;
  dy: number;
}

interface ChordLabelPlan<N> {
  badges: PlannedBadge<N>[];
  reachAfter: number;
}

// A badge from placeChordLabels, centred on x and y
export interface PlacedBadge<N> {
  note: N;
  time: number;
  x: number;
  y: number;
  // A hold's end, even when it's past the timeline (the drawer clips it)
  holdEndX: number | null;
  startStyle: BadgeOutlineStyle;
  endStyle: BadgeOutlineStyle;
  // The drawer joins a block's members at one time
  block: BlockId | null;
}

// A fill from chordLabelFills
export interface ChordLabelFill<N> {
  // The block's members, and the one whose colour it's filled with
  notes: N[];
  note: N;
  time: number;
  rect: Rect;
  slab: boolean;
}

interface Chord<N> {
  time: number;
  notes: N[];
}

const SAME_TIME = 0.001; // Seconds, closer than the editor's snaps ever put two chords

// A chord reads in keyboard order (number row, then the rows top to bottom, then
// the spacebar), the same every frame no matter what order its notes were placed in
const KEY_ORDER = NUMBER_ROW_KEYS + CORE_KEYS + ' ';
const keyRank = (key: string): number => {
  const i = KEY_ORDER.indexOf(String(key).toLowerCase());
  return i === -1 ? KEY_ORDER.length : i;
};

// Keyboard order, but with a block's members kept together (where its lowest key
// would sort), so the drawer can join them with one fill
const chordOrder = <N extends BadgeNote>(notes: N[]): N[] => {
  const blockRank = new Map<BlockId, number>();
  for (const note of notes) {
    if (note.block === undefined) continue;
    blockRank.set(note.block, Math.min(blockRank.get(note.block) ?? Infinity, keyRank(note.key)));
  }
  const rankOf = (note: N): number => (note.block === undefined ? keyRank(note.key) : blockRank.get(note.block)!);
  // On a tie, when a block's lowest key is also a loose note's, each block's members stay together
  // They're grouped by block id, with loose notes first
  const groupOf = (note: N): string => (note.block === undefined ? '' : String(note.block));
  return notes.sort((a, b) => rankOf(a) - rankOf(b)
    || groupOf(a).localeCompare(groupOf(b))
    || keyRank(a.key) - keyRank(b.key));
};

// A chord's notes, in its order, as the units that take rows: a block's members
// together, and every other note on its own
const chordUnits = <N extends BadgeNote>(notes: readonly N[]): N[][] => {
  const units: N[][] = [];
  for (const note of notes) {
    const last = units[units.length - 1];
    if (note.block !== undefined && last && last[0].block === note.block) last.push(note);
    else units.push([note]);
  }
  return units;
};

// How a circle's outline is drawn, matching how gameplay draws that end of the note
const outlineStyle = (note: BadgeNote, isCatch: boolean): BadgeOutlineStyle => (isMine(note) ? 'mine' : isCatch ? 'catch' : 'solid');

const groupChords = <N extends BadgeNote>(notes: readonly N[]): Chord<N>[] => {
  const chords: Chord<N>[] = [];
  forEachNoteInRange(notes, -Infinity, Infinity, (note) => {
    // Every kind of note gets a badge except a burst, which has its own bar (burstTimeline.ts)
    if (!kindOf(note) || isBurst(note)) return;
    const time = note.startTime;
    const last = chords[chords.length - 1];
    if (last && Math.abs(time - last.time) < SAME_TIME) last.notes.push(note);
    else chords.push({ time, notes: [note] });
  });
  for (const chord of chords) chordOrder(chord.notes);
  return chords;
};

// Where every badge goes, worked out from the notes and timeline height only, never the window,
// so badges don't move while the timeline scrolls
// reachAfter is how far the longest hold reaches in seconds, for culling
const planChordLabels = <N extends BadgeNote>(
  notes: readonly N[] | null | undefined, { size, gap, pad = 0 }: Pick<ChordLabelMetrics, 'size' | 'gap' | 'pad'>, height: number
): ChordLabelPlan<N> => {
  const badges: PlannedBadge<N>[] = [];
  let reachAfter = 0;
  if (!notes || notes.length === 0) return { badges, reachAfter };

  const bottom = height - pad - size / 2; // The bottom row's centre
  const top = pad + size / 2; // The highest a centre can go
  const pitch = size + gap; // Centre to centre, when not squished

  // `held` is the holds that are still held, each with its row and height, until its end
  let held: { row: number; dy: number; until: number }[] = [];
  for (const chord of groupChords(notes)) {
    held = held.filter(h => h.until >= chord.time);

    // Rows: the lowest free ones, with a block's members on rows next to each
    // other (for the fill that joins them)
    const taken = new Set(held.map(h => h.row));
    const column: { note: N; row: number; dy?: number }[] = [];
    for (const unit of chordUnits(chord.notes)) {
      let row = 0;
      while (unit.some((_, i) => taken.has(row + i))) row++;
      unit.forEach((note, i) => {
        taken.add(row + i);
        column.push({ note, row: row + i });
      });
    }

    // Heights: the held holds keep theirs, and each run of this column's badges
    // between them is spaced as far apart as fits, up to the pitch
    const slice: { row: number; dy?: number }[] = [...held.map(h => ({ row: h.row, dy: h.dy })), ...column].sort((a, b) => a.row - b.row);
    for (let i = 0; i < slice.length;) {
      if (slice[i].dy !== undefined) { i++; continue; }
      let j = i;
      while (j < slice.length && slice[j].dy === undefined) j++;
      const below = i > 0 ? slice[i - 1].dy! : null;
      const above = j < slice.length ? slice[j].dy! : null;
      const n = j - i;
      // From the bottom row, or one step above the badge below; up to the top,
      // or one step below the badge above
      const from = below === null ? bottom : below;
      const span = (above === null ? top : above) - from; // Negative means upward
      const steps = (below === null ? n - 1 : n) + (above === null ? 0 : 1);
      const step = steps > 0 ? Math.max(span / steps, -pitch) : 0;
      for (let k = 0; k < n; k++) slice[i + k].dy = from + (below === null ? k : k + 1) * step;
      i = j;
    }

    for (const { note, row, dy } of column) {
      badges.push({ note, time: chord.time, dy: dy! });
      if (kindOf(note)?.point === false) {
        held.push({ row, dy: dy!, until: note.endTime! + SAME_TIME });
        reachAfter = Math.max(reachAfter, note.endTime! - chord.time);
      }
    }
  }
  return { badges, reachAfter };
};

// The plan's badges between startTime and endTime, in draw order
// Leaves out any badge a later one hides completely, so a zoomed-out song draws about one per pixel
// Holds are never left out, since their bars show
const placeChordLabels = <N extends BadgeNote>(
  plan: ChordLabelPlan<N>, startTime: number, endTime: number, timeline: Rect, size: number
): PlacedBadge<N>[] => {
  const visibleDuration = endTime - startTime;
  if (!(visibleDuration > 0)) return [];
  const xOf = (time: number): number => timeline.x + timeline.width * ((time - startTime) / visibleDuration);
  const radiusSec = (size / 2) * (visibleDuration / timeline.width);
  const from = startTime - Math.max(plan.reachAfter, radiusSec) - radiusSec;
  const to = endTime + radiusSec;

  const placed: PlacedBadge<N>[] = [];
  for (let i = bisect(plan.badges, badge => badge.time < from); i < plan.badges.length; i++) {
    const { note, time, dy } = plan.badges[i];
    if (time > to) break;
    const isHold = kindOf(note)?.point === false;
    placed.push({
      note,
      time,
      x: xOf(time),
      y: timeline.y + dy,
      holdEndX: isHold ? xOf(note.endTime!) : null,
      startStyle: outlineStyle(note, isCatchAtStart(note)),
      endStyle: outlineStyle(note, isCatchAtEnd(note)),
      block: note.block ?? null,
    });
  }

  // Walking back from the top of the draw order, a slot that's already taken
  // means a later badge covers this one
  const taken = new Set<string>();
  const shown: PlacedBadge<N>[] = [];
  for (let i = placed.length - 1; i >= 0; i--) {
    const badge = placed[i];
    const slot = `${Math.round(badge.x)}|${Math.round(badge.y)}`;
    if (taken.has(slot) && badge.holdEndX === null) continue;
    taken.add(slot);
    shown.push(badge);
  }
  return shown.reverse();
};

// The plan, kept while the notes and the timeline's height stay the same
let lastPlan: { args: Parameters<typeof planChordLabels<BadgeNote>>; plan: ChordLabelPlan<BadgeNote> } | null = null;
export const cachedChordLabels = <N extends BadgeNote>(
  notes: readonly N[], startTime: number, endTime: number, timeline: Rect, metrics: ChordLabelMetrics
): PlacedBadge<N>[] => {
  const args: Parameters<typeof planChordLabels<N>> = [notes, metrics, timeline.height];
  if (!lastPlan || lastPlan.args.some((v, i) => v !== args[i])) {
    lastPlan = { args, plan: planChordLabels(...args) };
  }
  // The plan was made from these same notes
  return placeChordLabels(lastPlan.plan as ChordLabelPlan<N>, startTime, endTime, timeline, metrics.size);
};

// The fills that join each block's members, which the drawer paints and chordLabelAt hit-tests
// A block of holds gets a slab to its end, because its holds' own bars aren't drawn
export const chordLabelFills = <N extends BadgeNote>(
  badges: readonly PlacedBadge<N>[], { size, ring }: Pick<ChordLabelMetrics, 'size' | 'ring'>
): ChordLabelFill<N>[] => {
  const band = size - 2 * ring;
  const spans = new Map<string, { badge: PlacedBadge<N>; notes: N[]; top: number; bottom: number }>();
  for (const badge of badges) {
    if (badge.block === null) continue;
    const key = `${badge.block}|${badge.time}`;
    const span = spans.get(key);
    if (!span) spans.set(key, { badge, notes: [badge.note], top: badge.y, bottom: badge.y });
    else {
      span.notes.push(badge.note);
      span.top = Math.min(span.top, badge.y);
      span.bottom = Math.max(span.bottom, badge.y);
    }
  }
  const fills: ChordLabelFill<N>[] = [];
  for (const { badge, notes, top, bottom } of spans.values()) {
    if (notes.length < 2) continue;
    const { note, time, x, holdEndX } = badge;
    const slab = holdEndX !== null;
    const rect = slab
      ? { x, y: top - band / 2, width: Math.max(0, holdEndX - x), height: bottom - top + band }
      : { x: x - band / 2, y: top, width: band, height: bottom - top };
    fills.push({ notes, note, time, rect, slab });
  }
  return fills;
};

// The notes under `point` in the drawer's stacking order (start badge, hold end, hold bar,
// then a block's fill), or null
export const chordLabelAt = <N extends BadgeNote>(
  point: Point, badges: readonly PlacedBadge<N>[], fills: readonly ChordLabelFill<N>[], { size }: Pick<ChordLabelMetrics, 'size'>
): N[] | null => {
  const r = size / 2;
  const inCircle = (x: number, y: number): boolean => (point.x - x) ** 2 + (point.y - y) ** 2 <= r * r;
  for (let i = badges.length - 1; i >= 0; i--) {
    if (inCircle(badges[i].x, badges[i].y)) return [badges[i].note];
  }
  for (let i = badges.length - 1; i >= 0; i--) {
    const { note, y, holdEndX } = badges[i];
    if (holdEndX !== null && inCircle(holdEndX, y)) return [note];
  }
  const inSlab = new Set(fills.filter(f => f.slab).flatMap(f => f.notes));
  for (let i = badges.length - 1; i >= 0; i--) {
    const { note, x, y, holdEndX } = badges[i];
    if (holdEndX === null || inSlab.has(note)) continue;
    if (point.x >= x && point.x <= holdEndX && Math.abs(point.y - y) <= r) return [note];
  }
  for (let i = fills.length - 1; i >= 0; i--) {
    const { rect, notes } = fills[i];
    if (point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height) return notes;
  }
  return null;
};
