// Spans on the editor's bottom timeline: typing sections, breaks, and the
// time spacing labels between events that follow each other
import { getFont } from '../../../constants/fonts';
import { memoByArray } from '../../systems/editor/notes/noteTimeIndex';
import type { Rect } from '../../../constants/ui/editorElements';
import type { Note, TypingSection } from '../../../../shared/types';
import type { BurstBar } from '../../systems/editor/notes/burstTimeline';
import { bisect } from '../../../lib/utils/bisect';

// The parts of a note and a typing section these read
type SpanNote = Pick<Note, 'type' | 'startTime' | 'endTime'>;
type SpanSection = Pick<TypingSection, 'startTime' | 'endTime'>;

interface BreakSection {
  startTime: number;
  endTime: number;
  duration: number;
}

// Cached by array, since these sort every note each frame and an edit makes a new array
const cachedSpacingTimes = memoByArray((notes: readonly SpanNote[] | null | undefined, typingSections: readonly SpanSection[] | null | undefined) => spacingTimes(notes, typingSections));
const cachedBreakSections = memoByArray((notes: readonly SpanNote[] | null | undefined, typingSections: readonly SpanSection[] | null | undefined, threshold: number) => findBreakSections(notes, typingSections, threshold));

// The visible part of a span as timeline x positions, or null off screen
function spanX(timeline: Rect, startTime: number, endTime: number, span: SpanSection): [number, number] | null {
  if (span.endTime < startTime || span.startTime > endTime) return null;
  const x = (time: number) => timeline.x + timeline.width * (time - startTime) / (endTime - startTime);
  return [x(Math.max(span.startTime, startTime)), x(Math.min(span.endTime, endTime))];
}

export const drawTimelineTypingSections = (
  ctx: CanvasRenderingContext2D, timeline: Rect, startTime: number, endTime: number,
  typingSections: readonly (TypingSection & { id?: unknown })[] | null | undefined,
  selectedTypingSections: ReadonlySet<unknown> | null = null
) => {
  if (!typingSections || typingSections.length === 0) return;

  ctx.save();
  for (const section of typingSections) {
    const xs = spanX(timeline, startTime, endTime, section);
    if (xs) drawSectionSpan(ctx, timeline, xs[0], xs[1], section.text!, !!selectedTypingSections?.has(section.id));
  }

  ctx.restore();
};

// A span drawn like a typing section, a labelled band with both edges marked
function drawSectionSpan(ctx: CanvasRenderingContext2D, timeline: Rect, startX: number, endX: number, label: string, selected: boolean) {
  const width = endX - startX;
  ctx.fillStyle = selected ? 'rgba(251, 191, 36, 0.5)' : 'rgba(147, 197, 253, 0.3)';
  ctx.fillRect(startX, timeline.y + 2, width, timeline.height - 4);
  ctx.strokeStyle = selected ? '#f59e0b' : '#60a5fa';
  ctx.lineWidth = selected ? 2 : 1;
  ctx.strokeRect(startX, timeline.y + 2, width, timeline.height - 4);

  if (width > 50) {
    // Cut short to fit (about 10px per character at font size 18)
    let text = label;
    const maxChars = Math.floor(width / 10);
    if (text.length > maxChars) text = text.substring(0, Math.max(3, maxChars - 3)) + '...';
    ctx.font = getFont(18, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, startX + width / 2, timeline.y + timeline.height / 2);
  }

  ctx.strokeStyle = '#1e40af';
  ctx.lineWidth = 2;
  for (const x of [startX, endX]) {
    ctx.beginPath();
    ctx.moveTo(x, timeline.y - 2);
    ctx.lineTo(x, timeline.y + timeline.height + 2);
    ctx.stroke();
  }
}

// Burst notes' bars (laid out by burstTimeline.ts), drawn like typing sections with their count
export const drawTimelineBursts = (ctx: CanvasRenderingContext2D, timeline: Rect, bars: readonly BurstBar<{ id?: unknown; count?: number }>[] | null | undefined, selectedIds: ReadonlySet<unknown> | null = null) => {
  if (!bars || bars.length === 0) return;
  ctx.save();
  for (const { burst, rect } of bars) {
    drawSectionSpan(ctx, timeline, rect.x, rect.x + rect.width, String(burst.count), !!selectedIds?.has(burst.id));
  }
  ctx.restore();
};

// Every note and typing section edge in time order, for the spacing labels
const spacingTimes = (notes: readonly SpanNote[] | null | undefined, typingSections: readonly SpanSection[] | null | undefined = []): number[] => {
  const times: number[] = [];
  for (const note of notes || []) {
    times.push(note.startTime);
    if (note.type === 'hold') times.push(note.endTime!);
  }
  for (const section of typingSections || []) times.push(section.startTime, section.endTime);
  return times.sort((a, b) => a - b);
};

export const drawTimelineTimeSpacing = (
  ctx: CanvasRenderingContext2D, timeline: Rect, startTime: number, endTime: number,
  notes: readonly SpanNote[] | null | undefined, typingSections: readonly SpanSection[] | null | undefined = []
) => {
  const visibleDuration = endTime - startTime;

  const times = cachedSpacingTimes(notes, typingSections);
  if (times.length === 0) return;

  const first = bisect(times, time => time < startTime - 1);

  ctx.save();
  ctx.font = getFont(10);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';

  for (let i = first; i < times.length - 1; i++) {
    const current = times[i];
    const next = times[i + 1];
    if (next > endTime + 1) break;

    const timeGap = (next - current) * 1000;

    if (current >= startTime - 1) {
      const startProgress = (current - startTime) / visibleDuration;
      const endProgress = (next - startTime) / visibleDuration;

      if (startProgress >= -0.1 && endProgress <= 1.1) {
        const startX = timeline.x + (timeline.width * Math.max(0, Math.min(1, startProgress)));
        const endX = timeline.x + (timeline.width * Math.max(0, Math.min(1, endProgress)));
        const midX = (startX + endX) / 2;

        if (endX - startX > 15) {
          const text = `${Math.round(timeGap)}ms`;
          const textWidth = ctx.measureText(text).width;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
          ctx.fillRect(midX - textWidth/2 - 2, timeline.y - 15, textWidth + 4, 12);

          ctx.fillStyle = '#FFD700';
          ctx.fillText(text, midX, timeline.y - 3);
        }
      }
    }
  }

  ctx.restore();
};

// Gaps longer than `threshold` seconds between consecutive gameplay segments
const findBreakSections = (
  notes: readonly SpanNote[] | null | undefined, typingSections: readonly SpanSection[] | null | undefined = [], threshold: number
): BreakSection[] => {
  const gameplaySegments: SpanSection[] = [
    ...(notes || []).map(note => ({ startTime: note.startTime, endTime: note.type === 'hold' ? note.endTime! : note.startTime })),
    ...(typingSections || []),
  ].sort((a, b) => a.startTime - b.startTime);

  const breaks: BreakSection[] = [];
  for (let i = 0; i < gameplaySegments.length - 1; i++) {
    const gap = gameplaySegments[i + 1].startTime - gameplaySegments[i].endTime;
    if (gap > threshold) {
      breaks.push({
        startTime: gameplaySegments[i].endTime,
        endTime: gameplaySegments[i + 1].startTime,
        duration: gap
      });
    }
  }
  return breaks;
};

export const drawTimelineBreakSections = (
  ctx: CanvasRenderingContext2D, timeline: Rect, startTime: number, endTime: number,
  notes: readonly SpanNote[] | null | undefined, typingSections: readonly SpanSection[] | null | undefined = []
) => {
  if ((!notes || notes.length === 0) && (!typingSections || typingSections.length === 0)) return;

  const visibleDuration = endTime - startTime;
  const breakThreshold = 5; // Seconds

  if (visibleDuration < breakThreshold) return;

  const breaks = cachedBreakSections(notes, typingSections, breakThreshold);
  if (breaks.length === 0) return;

  ctx.save();

  breaks.forEach((breakSection) => {
    const xs = spanX(timeline, startTime, endTime, breakSection);
    if (!xs) return;
    const [startX, endX] = xs;
    const sectionWidth = endX - startX;

    ctx.fillStyle = 'rgba(156, 163, 175, 0.4)';
    ctx.fillRect(startX, timeline.y + 1, sectionWidth, timeline.height - 2);

    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.strokeRect(startX, timeline.y + 1, sectionWidth, timeline.height - 2);
    ctx.setLineDash([]);

    const label = `${Math.round(breakSection.duration)}s break`;
    ctx.font = getFont(18, 'bold');
    const textWidth = ctx.measureText(label).width;

    if (sectionWidth > textWidth + 10) {
      const centerX = startX + sectionWidth / 2;
      const labelY = timeline.y + timeline.height / 2;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, centerX, labelY);
    }
  });

  ctx.restore();
};
