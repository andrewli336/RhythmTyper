// The editor's bottom timeline, drawn on every tab from the timeline*.ts layers
import { TIMELINE, UI_ELEMENTS, COLORS } from '../../../constants/uiConstants';
import { formatTime } from '../../../lib/utils/ui/formatTime';
import { getFont } from '../../../constants/fonts';
import { drawRoundedRect, drawText, drawButton } from '../canvasDrawing';
import { audioManager } from '../../managers/audioManager';
import { filterVisibleLayerObjects } from '../../systems/editor/compose/layerHelpers';
import { getTimelineWindow } from './timelineWindow';
import { drawTimelineWaveform } from './timelineWaveform';
import { drawTimelineBeatMarkers, drawTimelineTimingPointMarkers } from './timelineBeatMarkers';
import { drawTimelineBookmarks } from './timelineBookmarks';
import { drawTimelineTypingSections, drawTimelineBreakSections, drawTimelineTimeSpacing, drawTimelineBursts } from './timelineSections';
import { burstTimelineBars } from '../../systems/editor/notes/burstTimeline';
import { drawTimelineChordLabels } from './timelineChordLabels';
import { drawTimelineNoteMarkers } from './timelineNoteMarkers';
import { CHORD_LABEL } from '../../systems/editor/timeline/timelineLayout';
import { cachedChordLabels, chordLabelFills } from '../../systems/editor/timeline/timelineChordLabels';
import { physicalKeyLabel } from '../../systems/keyboard/customKeyboardLayout';
import settingsManager from '../../managers/settingsManager';
import { timelineBadgeColors } from '../noteColorManager';
import { noteSkinColors } from '../noteSkinPalette';
import { createTimelineTiles } from './timelineTiles';
import type { SkinSource } from '../skinParser';
import type { EditorMapData } from '../../systems/editor/editorDocument';
import type { Layered } from '../../systems/editor/compose/layerHelpers';
import type { Rect } from '../../../constants/ui/editorElements';
import type { TimingPoint } from '../../../types/notes';

interface BottomTimelineOptions {
  audioState: { duration?: number };
  mapData: EditorMapData;
  // The open difficulty's timing points, with a default point when it has none
  timingPoints?: readonly TimingPoint[];
  hoveredElement?: string | null;
  timelineZoom?: number;
  selectedTypingSections?: ReadonlySet<unknown> | null;
  snapInterval?: number;
  skinContext?: SkinSource | null;
  showTimeSpacing?: boolean;
  selectedNotes?: ReadonlySet<unknown>;
  isDraggingTimelineRightClick?: boolean;
  timelineRightClickStart?: number | null;
  timelineRightClickCurrent?: number | null;
  showTimingPointsInTimeline?: boolean;
  hiddenLayerIds?: ReadonlySet<string> | null;
  showBookmarks?: boolean;
}

// Cached images of the key badges, repainted when anything they're drawn from changes
// They're also repainted when a font loads, since a badge drawn before Nunito used the fallback
const badgeTiles = createTimelineTiles();
let settingsVersion = 0;
settingsManager.subscribe('*', () => { settingsVersion++; });
if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => badgeTiles.clear());
const NO_TIMING_POINTS: readonly TimingPoint[] = [];
const qwertyLabel = (key: string) => physicalKeyLabel(key, 'qwerty');

export const drawBottomTimeline = (ctx: CanvasRenderingContext2D, {
  audioState,
  mapData,
  timingPoints: openTimingPoints,
  hoveredElement,
  timelineZoom = 1,
  selectedTypingSections = null,
  snapInterval = 4,
  skinContext = null,
  showTimeSpacing = false,
  selectedNotes = new Set(),
  isDraggingTimelineRightClick = false,
  timelineRightClickStart = null,
  timelineRightClickCurrent = null,
  showTimingPointsInTimeline = false,
  hiddenLayerIds = null,
  showBookmarks = true,
}: BottomTimelineOptions) => {
  if (!audioState.duration || audioState.duration === 0) return;

  const timeline = UI_ELEMENTS.timeline;
  const zoomInButton = UI_ELEMENTS.timelineZoomIn;
  const zoomOutButton = UI_ELEMENTS.timelineZoomOut;

  drawRoundedRect(ctx, timeline.x, timeline.y, timeline.width, timeline.height, 0, COLORS.timelineBackground, COLORS.border);

  // Shared with hit-testing through getTimelineWindow
  const { startTime, endTime, visibleDuration } = getTimelineWindow(audioState, timelineZoom);
  const currentTime = audioManager.getCurrentTime() || 0;

  // The waveform goes first, and everything else is drawn over it
  drawTimelineWaveform(ctx, timeline, startTime, visibleDuration);

  const relativeProgress = (currentTime - startTime) / visibleDuration;
  if (relativeProgress >= 0 && relativeProgress <= 1) {
    const progressWidth = timeline.width * relativeProgress;
    drawRoundedRect(ctx, timeline.x, timeline.y, progressWidth, timeline.height, 0, COLORS.timelineProgress);
  }

  // The classic timeline: grey ticks and a line per note (the compose tab's toggle)
  const classic = settingsManager.get('editor', 'classicTimeline');

  const diff = mapData.difficulties?.[mapData.currentDifficulty];
  if (diff) {
    const timingPoints = openTimingPoints ?? diff.timingPoints ?? NO_TIMING_POINTS;
    drawTimelineBeatMarkers(ctx, { timeline, startTime, endTime, baseTiming: timingPoints[0], timingPoints, snapInterval, classic });
    if (showTimingPointsInTimeline && timingPoints.length > 0) {
      drawTimelineTimingPointMarkers(ctx, timeline, startTime, endTime, timingPoints);
    }

    // Hidden layers are hidden in the timeline too (editor only)
    const visible = <T extends Layered>(arr: T[] | null | undefined): T[] => filterVisibleLayerObjects(arr || [], diff.layersEnabled, hiddenLayerIds);
    const notes = visible(diff.composedNotes);
    const typingSections = visible(diff.typingSections);

    // Draw order matters: breaks, then typing sections, then note markers on top
    drawTimelineBreakSections(ctx, timeline, startTime, endTime, notes, typingSections);
    drawTimelineTypingSections(ctx, timeline, startTime, endTime, typingSections, selectedTypingSections);
    drawTimelineBursts(ctx, timeline, burstTimelineBars(visible(diff.bursts), timeline, { startTime, endTime }), selectedNotes);

    if (classic) {
      drawTimelineNoteMarkers(ctx, {
        timeline,
        startTime,
        endTime,
        notes,
        skinColors: noteSkinColors(skinContext).skinColors,
        selectedNotes,
        timingPoints,
      });
    } else {
      // A key badge labelled with the physical QWERTY key whatever the layout, with snap on the ticks
      const skin = noteSkinColors(skinContext);
      const inputs = [notes, timingPoints, skinContext?.activeSkin, skinContext?.customColors, selectedNotes, settingsVersion];
      badgeTiles.draw(ctx, timeline, startTime, endTime, inputs, (tileCtx, tile, tileStart, tileEnd) => {
        const badges = cachedChordLabels(notes, tileStart, tileEnd, tile, CHORD_LABEL);
        const colors = timelineBadgeColors(notes, timingPoints, skin);
        drawTimelineChordLabels(tileCtx, {
          timeline: tile, badges, fills: chordLabelFills(badges, CHORD_LABEL), labelFor: qwertyLabel,
          colors, marker: CHORD_LABEL, selectedNotes,
        });
      });
    }

    if (showTimeSpacing && (notes.length > 0 || typingSections.length > 0)) {
      drawTimelineTimeSpacing(ctx, timeline, startTime, endTime, notes, typingSections);
    }

    if (showBookmarks && diff.bookmarks?.length) {
      drawTimelineBookmarks(ctx, timeline, startTime, visibleDuration, diff.bookmarks);
    }
  }

  if (relativeProgress >= 0 && relativeProgress <= 1) {
    drawTimelinePlayhead(ctx, timeline, relativeProgress);
  }

  // Right-click drag selection
  if (isDraggingTimelineRightClick && timelineRightClickStart !== null && timelineRightClickCurrent !== null) {
    const dragStartRelative = (timelineRightClickStart - startTime) / visibleDuration;
    const dragEndRelative = (timelineRightClickCurrent - startTime) / visibleDuration;

    const clampedStart = Math.max(0, Math.min(1, dragStartRelative));
    const clampedEnd = Math.max(0, Math.min(1, dragEndRelative));

    const visualStart = Math.min(clampedStart, clampedEnd);
    const visualEnd = Math.max(clampedStart, clampedEnd);

    const startX = timeline.x + (timeline.width * visualStart);
    const endX = timeline.x + (timeline.width * visualEnd);
    const width = endX - startX;

    if (width > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(251, 191, 36, 0.3)';
      ctx.fillRect(startX, timeline.y, width, timeline.height);

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(startX, timeline.y, width, timeline.height);
      ctx.restore();
    }
  }

  if (hoveredElement === 'timeline') {
    ctx.save();
    ctx.fillStyle = COLORS.timelineHover;
    ctx.fillRect(timeline.x, timeline.y, timeline.width, timeline.height);
    ctx.restore();
  }

  drawTimelineLabels(ctx, timeline, startTime, endTime);

  const zoomInHovered = hoveredElement === 'timeline-zoom-in';
  drawButton(ctx, '+', zoomInButton.x, zoomInButton.y, zoomInButton.width, zoomInButton.height, false, zoomInHovered);

  const zoomOutHovered = hoveredElement === 'timeline-zoom-out';
  drawButton(ctx, '−', zoomOutButton.x, zoomOutButton.y, zoomOutButton.width, zoomOutButton.height, false, zoomOutHovered);

  const zoomText = timelineZoom === 1 ? '1x' : (timelineZoom > 1 ? `${timelineZoom}x` : `1/${Math.round(1/timelineZoom)}x`);
  drawText(ctx, zoomText, zoomOutButton.x + zoomOutButton.width + 5, zoomOutButton.y + 20, getFont(12), COLORS.textSecondary);
};

const drawTimelinePlayhead = (ctx: CanvasRenderingContext2D, timeline: Rect, progress: number) => {
  const playheadX = timeline.x + (timeline.width * progress) - (TIMELINE.playheadWidth / 2);

  ctx.save();

  ctx.fillStyle = COLORS.timelinePlayheadShadow;
  ctx.fillRect(playheadX - 1, timeline.y - 5, TIMELINE.playheadWidth + 2, timeline.height + 10);

  ctx.fillStyle = COLORS.timelinePlayhead;
  ctx.fillRect(playheadX, timeline.y - 5, TIMELINE.playheadWidth, timeline.height + 10);

  ctx.fillStyle = COLORS.timelinePlayhead;
  ctx.beginPath();
  ctx.moveTo(playheadX - 6, timeline.y - 5);
  ctx.lineTo(playheadX + TIMELINE.playheadWidth + 6, timeline.y - 5);
  ctx.lineTo(playheadX + (TIMELINE.playheadWidth / 2), timeline.y - 12);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
};

const drawTimelineLabels = (ctx: CanvasRenderingContext2D, timeline: Rect, startTime: number, endTime: number) => {
  const startTimeText = formatTime(startTime);
  const endTimeText = formatTime(endTime);

  const currentTimeText = formatTime(audioManager.getCurrentTime() || 0, { ms: true });

  drawText(ctx, startTimeText, timeline.x + 10, timeline.y - 15,
           getFont(20, 'bold', 'mono'), COLORS.text);
  drawText(ctx, endTimeText, timeline.x + timeline.width - 10, timeline.y - 15,
           getFont(20, 'bold', 'mono'), COLORS.text, 'right');
  drawText(ctx, currentTimeText, timeline.x + timeline.width / 2, timeline.y - 15,
           getFont(20, 'bold', 'mono'), COLORS.text, 'center');
};
