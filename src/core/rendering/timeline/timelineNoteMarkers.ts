// The classic timeline's note ticks, a full-height line per note, shown instead of the key badges
import { getNoteColor } from '../noteColorManager';
import { isSimultaneousEnabled } from '../noteSkinPalette';
import { NoteElement } from '../noteElements';
import { getSimultaneityIndexCached } from '../../systems/notes/noteSimultaneity';
import { isPointNote } from '../../../../shared/noteKinds';
import { forEachNoteInRange } from '../../systems/editor/notes/noteTimeIndex';
import type { SkinColors } from '../skinParser';
import type { Rect } from '../../../constants/ui/editorElements';
import type { Note } from '../../../../shared/types';
import type { TimingPoint } from '../../../types/notes';

// The parts of a note the markers read, with selection by id
type MarkerNote = Pick<Note, 'type' | 'key' | 'startTime' | 'endTime' | 'catchStart' | 'catchEnd' | 'block'> & { id?: unknown };

interface TimelineMarker<N extends MarkerNote = MarkerNote> {
  note: N;
  isSelected: boolean;
  startX: number;
  endX: number;
  drawStart: boolean;
  drawEnd: boolean;
  drawBody: boolean;
}

interface TimelineNoteMarkersOptions {
  timeline: Rect;
  startTime: number;
  endTime: number;
  notes: readonly MarkerNote[] | null | undefined;
  skinColors?: SkinColors;
  selectedNotes?: ReadonlySet<unknown>;
  timingPoints?: readonly TimingPoint[];
}

// A marker is skipped when one of the same kind is already drawn in its pixel column
// That skips most of a dense map when zoomed out
const SOLID = 0, DASHED = 1;
type MarkerKind = typeof SOLID | typeof DASHED;

// Which markers to draw, with selected notes last so they're on top
// It's cached across frames, since it doesn't depend on colours or settings
const planTimelineMarkers = <N extends MarkerNote>(
  notes: readonly N[], startTime: number, endTime: number, timelineX: number, timelineWidth: number,
  selectedNotes: ReadonlySet<unknown> | null | undefined
): TimelineMarker<N>[] => {
  const visibleDuration = endTime - startTime;
  const xOf = (time: number) => timelineX + timelineWidth * ((time - startTime) / visibleDuration);

  // Two slots per pixel column, one for solid markers and one for dashed
  // Selected notes and notes outside the timeline don't use them
  const columns = Math.ceil(timelineWidth) + 1;
  const drawnColumns = new Uint8Array(columns * 2);
  const covered = (x: number, kind: MarkerKind) => {
    const column = Math.round(x - timelineX);
    if (column < 0 || column >= columns) return false;
    const slot = column * 2 + kind;
    if (drawnColumns[slot]) return true;
    drawnColumns[slot] = 1;
    return false;
  };

  const plan: TimelineMarker<N>[] = [];
  const add = (note: N, isSelected: boolean) => {
    const startX = xOf(note.startTime);
    if (isPointNote(note)) {
      if (isSelected || !covered(startX, note.type === 'catch' ? DASHED : SOLID)) {
        plan.push({ note, isSelected, startX, endX: startX, drawStart: true, drawEnd: false, drawBody: false });
      }
    } else if (note.type === 'hold') {
      const endX = xOf(note.endTime!);
      const clampedStartX = Math.max(timelineX, Math.min(startX, timelineX + timelineWidth));
      const clampedEndX = Math.max(timelineX, Math.min(endX, timelineX + timelineWidth));
      const drawStart = isSelected || !covered(startX, note.catchStart ? DASHED : SOLID);
      const drawEnd = isSelected || !covered(endX, note.catchEnd ? DASHED : SOLID);
      const drawBody = isSelected || clampedEndX - clampedStartX >= 1;
      if (drawStart || drawEnd || drawBody) {
        plan.push({ note, isSelected, startX, endX, drawStart, drawEnd, drawBody });
      }
    }
  };

  const selection = selectedNotes?.size ? selectedNotes : null;
  const selectedVisible: N[] = [];
  forEachNoteInRange(notes, startTime, endTime, (note: N) => {
    if (selection?.has(note.id)) selectedVisible.push(note);
    else add(note, false);
  });
  for (const note of selectedVisible) add(note, true);
  return plan;
};

let lastPlan: { args: Parameters<typeof planTimelineMarkers<MarkerNote>>; plan: TimelineMarker[] } | null = null;
const cachedPlan = (...args: Parameters<typeof planTimelineMarkers<MarkerNote>>): TimelineMarker[] => {
  if (!lastPlan || lastPlan.args.some((v, i) => v !== args[i])) {
    lastPlan = { args, plan: planTimelineMarkers(...args) };
  }
  return lastPlan.plan;
};

export const drawTimelineNoteMarkers = (ctx: CanvasRenderingContext2D, {
  timeline,
  startTime,
  endTime,
  notes,
  skinColors = {},
  selectedNotes = new Set(),
  timingPoints = [],
}: TimelineNoteMarkersOptions) => {
  if (!notes || notes.length === 0) return;

  ctx.save();

  // Simultaneity is worked out over ALL notes, not just the visible window
  const simultaneityIndex = getSimultaneityIndexCached(notes);
  // A full-height line, dashed for a catch
  const strokeTick = (x: number, color: string, width: number, dashed: boolean | undefined) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dashed) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(x, timeline.y);
    ctx.lineTo(x, timeline.y + timeline.height);
    ctx.stroke();
    if (dashed) ctx.setLineDash([]);
  };
  const onTimeline = (x: number) => x >= timeline.x && x <= timeline.x + timeline.width;

  const plan = cachedPlan(notes, startTime, endTime, timeline.x, timeline.width, selectedNotes);
  for (const { note, isSelected, startX, endX, drawStart, drawEnd, drawBody } of plan) {
    const noteTime = note.startTime;
    const isSimultaneous = simultaneityIndex.has(noteTime);

    if (isPointNote(note)) {
      const color = getNoteColor({
        element: NoteElement.TIMELINE_TAP, noteType: note.type, key: note.key, noteTime,
        timingPoints, allNotes: notes, isSelected, isSimultaneous, skinColors
      });

      strokeTick(startX, color, isSelected ? 6 : 4, note.type === 'catch');

      // A mine's spike points up, since the timeline is flush with the screen's bottom
      if (note.type === 'mine') {
        const spike = 9;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(startX - spike, timeline.y);
        ctx.lineTo(startX, timeline.y - spike * 1.4);
        ctx.lineTo(startX + spike, timeline.y);
        ctx.fill();
      }
    } else if (note.type === 'hold') {
      const clampedStartX = Math.max(timeline.x, Math.min(startX, timeline.x + timeline.width));
      const clampedEndX = Math.max(timeline.x, Math.min(endX, timeline.x + timeline.width));

      const isEndSimultaneous = simultaneityIndex.has(note.endTime);
      const startColor = getNoteColor({
        element: NoteElement.TIMELINE_HOLD_START, key: note.key, noteTime: note.startTime,
        noteEndTime: note.endTime, timingPoints, allNotes: notes, isSelected,
        isSimultaneous, skinColors
      });
      const endColor = getNoteColor({
        element: NoteElement.TIMELINE_HOLD_END, key: note.key, noteTime: note.startTime,
        noteEndTime: note.endTime, timingPoints, allNotes: notes, isSelected,
        isSimultaneous: isEndSimultaneous, skinColors
      });
      // The body is simultaneous only when BOTH ends are, as in compose and gameplay
      const bothSimultaneous = isSimultaneous && isEndSimultaneous && isSimultaneousEnabled(skinColors);
      const connectingColor = bothSimultaneous
        ? startColor
        : getNoteColor({
            element: NoteElement.TIMELINE_HOLD_CONNECTING, key: note.key,
            noteTime: note.startTime, noteEndTime: note.endTime, timingPoints,
            allNotes: notes, isSelected, skinColors
          });

      const markerWidth = isSelected ? 6 : 4;
      if (drawStart && onTimeline(startX)) strokeTick(startX, startColor, markerWidth, note.catchStart);
      if (drawEnd && onTimeline(endX)) strokeTick(endX, endColor, markerWidth, note.catchEnd);

      if (drawBody) {
        ctx.strokeStyle = connectingColor;
        ctx.lineWidth = markerWidth;
        ctx.beginPath();
        ctx.moveTo(clampedStartX, timeline.y + markerWidth / 2);
        ctx.lineTo(clampedEndX, timeline.y + markerWidth / 2);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
};
