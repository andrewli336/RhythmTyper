// The beat ticks and timing point arrows on the editor's bottom timeline
// Ticks are coloured by where they fall in the beat, or grey in the classic timeline
import { snapColorForDivisor } from '../../systems/editor/timing/snapColorUtils';
import { getBeatDuration } from '../../systems/editor/timing/timingHelpers';
import { COLORS } from '../../../constants/uiConstants';
import type { Rect } from '../../../constants/ui/editorElements';
import type { TimingPoint } from '../../../types/notes';

interface TimingSection {
  startTime: number;
  endTime: number;
  bpm: number;
  gridOriginSec: number;
  timeSignature: [number, number];
}

interface Tick {
  time: number;
  type: 'subdivision' | 'beat';
  divisor: number;
  isDownbeat?: boolean;
}

interface TickConfig {
  height: number;
  opacity: number;
  lineWidth: number;
}

interface TickStyle {
  color: (tick: Tick) => string;
  subdivision: TickConfig;
  beat: TickConfig;
  downbeat: TickConfig;
}

interface BeatMarkersOptions {
  timeline: Rect;
  startTime: number;
  endTime: number;
  // Missing when the difficulty has no timing points, since then there are no beats to draw
  baseTiming: TimingPoint | undefined;
  timingPoints?: readonly TimingPoint[];
  snapInterval?: number;
  classic?: boolean;
}

const MIN_SPACING = 8;
const TICK_STYLES: Record<'snap' | 'classic', TickStyle> = {
  snap: {
    color: (tick) => snapColorForDivisor(tick.divisor),
    subdivision: { height: 0.45, opacity: 0.7, lineWidth: 3 },
    beat: { height: 0.65, opacity: 0.85, lineWidth: 3 },
    downbeat: { height: 0.9, opacity: 1, lineWidth: 4 },
  },
  classic: {
    color: () => COLORS.border,
    subdivision: { height: 0.4, opacity: 0.55, lineWidth: 2 },
    beat: { height: 0.6, opacity: 0.75, lineWidth: 2 },
    downbeat: { height: 0.8, opacity: 0.95, lineWidth: 3 },
  },
};

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

// Which snap a subdivision tick is, e.g. the 3rd of 6 is a 1/2 and the 2nd of 6 a 1/3
const tickDivisor = (sub: number, snapInterval: number): number => snapInterval / gcd(sub, snapInterval);

const buildTimingSections = (
  startTime: number, endTime: number, baseTiming: TimingPoint | undefined, timingPoints: readonly TimingPoint[] | null | undefined
): TimingSection[] => {
  if (!baseTiming) return [];
  const fromBase = (end: number): TimingSection => ({
    startTime, endTime: end, bpm: baseTiming.bpm, gridOriginSec: baseTiming.time, timeSignature: baseTiming.timeSignature || [4, 4],
  });
  if (!timingPoints || timingPoints.length === 0) return [fromBase(endTime)];

  const sortedPoints = [...timingPoints].sort((a, b) => a.time - b.time);
  const sections = sortedPoints.map((point, i): TimingSection => ({
    startTime: point.time,
    endTime: i < sortedPoints.length - 1 ? sortedPoints[i + 1].time : endTime,
    bpm: point.bpm,
    gridOriginSec: point.time,
    timeSignature: point.timeSignature || [4, 4]
  }));

  if (sortedPoints[0].time > startTime) {
    sections.unshift(fromBase(sortedPoints[0].time));
  }

  return sections;
};

const generateTicksForSection = (section: TimingSection, snapInterval: number, visibleStart: number, visibleEnd: number): Tick[] => {
  const ticks: Tick[] = [];
  const { gridOriginSec: offsetSeconds } = section;
  const beatsPerBar = section.timeSignature[0];
  // The beat that snapping and the metronome use, so in 6/8 it's an eighth note
  const beatInterval = getBeatDuration(section);

  const sectionStart = Math.max(visibleStart, section.startTime);
  const sectionEnd = Math.min(visibleEnd, section.endTime);
  if (sectionStart >= sectionEnd) return ticks;

  const firstBeat = Math.floor((sectionStart - offsetSeconds) / beatInterval);
  const lastBeat = Math.ceil((sectionEnd - offsetSeconds) / beatInterval);

  if (snapInterval > 1) {
    const subdivisionInterval = beatInterval / snapInterval;
    for (let beat = firstBeat; beat <= lastBeat; beat++) {
      for (let sub = 1; sub < snapInterval; sub++) {
        const tickTime = offsetSeconds + (beat * beatInterval) + (sub * subdivisionInterval);
        if (tickTime >= sectionStart && tickTime <= sectionEnd) {
          ticks.push({ time: tickTime, type: 'subdivision', divisor: tickDivisor(sub, snapInterval) });
        }
      }
    }
  }

  for (let beat = firstBeat; beat <= lastBeat; beat++) {
    const beatTime = offsetSeconds + (beat * beatInterval);
    if (beatTime >= sectionStart && beatTime <= sectionEnd) {
      ticks.push({ time: beatTime, type: 'beat', divisor: 1, isDownbeat: beat % beatsPerBar === 0 });
    }
  }

  return ticks;
};

const getVisibleTickCategories = (ticks: readonly Tick[], timelineWidth: number) => {
  const subdivisions = ticks.filter(t => t.type === 'subdivision');
  const beats = ticks.filter(t => t.type === 'beat');
  const downbeats = beats.filter(t => t.isDownbeat);

  const calcSpacing = (arr: readonly Tick[]) => arr.length > 1 ? timelineWidth / arr.length : Infinity;

  return {
    showSubdivisions: calcSpacing(subdivisions) >= MIN_SPACING,
    showAllBeats: calcSpacing(beats) >= MIN_SPACING,
    showDownbeats: calcSpacing(downbeats) >= MIN_SPACING,
    subdivisions,
    beats,
    downbeats
  };
};

const drawTicks = (
  ctx: CanvasRenderingContext2D, ticks: readonly Tick[], timeline: Rect, startTime: number, visibleDuration: number,
  config: TickConfig, color: (tick: Tick) => string
) => {
  ctx.lineWidth = config.lineWidth;
  ctx.globalAlpha = config.opacity;

  const markerHeight = timeline.height * config.height;
  const markerY = timeline.y + (timeline.height - markerHeight) / 2;

  for (const tick of ticks) {
    const tickX = timeline.x + ((tick.time - startTime) / visibleDuration) * timeline.width;
    ctx.strokeStyle = color(tick);
    ctx.beginPath();
    ctx.moveTo(tickX, markerY);
    ctx.lineTo(tickX, markerY + markerHeight);
    ctx.stroke();
  }
};

export const drawTimelineBeatMarkers = (ctx: CanvasRenderingContext2D, {
  timeline, startTime, endTime, baseTiming, timingPoints = [], snapInterval = 4,
  classic = false
}: BeatMarkersOptions) => {
  const visibleDuration = endTime - startTime;
  const style = classic ? TICK_STYLES.classic : TICK_STYLES.snap;
  ctx.save();

  const sections = buildTimingSections(startTime, endTime, baseTiming, timingPoints);
  const ticks = sections.flatMap(s => generateTicksForSection(s, snapInterval, startTime, endTime));

  const { showSubdivisions, showAllBeats, showDownbeats, subdivisions, beats, downbeats } = getVisibleTickCategories(ticks, timeline.width);

  if (showSubdivisions) {
    drawTicks(ctx, subdivisions, timeline, startTime, visibleDuration, style.subdivision, style.color);
  }

  const beatsToShow = showAllBeats ? beats : (showDownbeats ? downbeats : []);
  for (const tick of beatsToShow) {
    const config = tick.isDownbeat ? style.downbeat : style.beat;
    drawTicks(ctx, [tick], timeline, startTime, visibleDuration, config, style.color);
  }

  ctx.restore();
};

export const drawTimelineTimingPointMarkers = (ctx: CanvasRenderingContext2D, timeline: Rect, startTime: number, endTime: number, timingPoints: readonly TimingPoint[]) => {
  const visibleDuration = endTime - startTime;
  if (visibleDuration <= 0) return;

  ctx.save();

  for (const point of timingPoints) {
    if (point.time < startTime || point.time > endTime) continue;

    const relativePos = (point.time - startTime) / visibleDuration;
    const x = timeline.x + (timeline.width * relativePos);

    const arrowWidth = 8;
    const arrowHeight = 10;
    const arrowY = timeline.y - 3;

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(x, arrowY);
    ctx.lineTo(x - arrowWidth / 2, arrowY - arrowHeight);
    ctx.lineTo(x + arrowWidth / 2, arrowY - arrowHeight);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
};
