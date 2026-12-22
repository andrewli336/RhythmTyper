// Bookmark markers above the editor's bottom timeline, drawn and hit-tested from the same constants
import { UI_ELEMENTS } from '../../../constants/uiConstants';
import { getFont } from '../../../constants/fonts';
import { drawText } from '../canvasDrawing';
import { drawIcon } from '../canvasIcons';
import { getTimelineWindow } from './timelineWindow';
import type { Point, Rect } from '../../../constants/ui/editorElements';
import type { Bookmark } from '../../../types/notes';
import type { EditorMapData } from '../../systems/editor/editorDocument';

const BOOKMARK_ICON_SIZE = 22;    // Size of the bookmark icon, in px
const BOOKMARK_STRIP_HEIGHT = 42; // The band above the timeline, covering the icon and label
const BOOKMARK_HIT_PAD = 4;       // Extra px of slack around a marker's clickable area
const BOOKMARK_LINE_WIDTH = 4;    // How thick the guide line is, to match an unselected note tick

const BOOKMARK_COLOR = '#22d3ee';

// Roughly half a label's width, for when there's no ctx (~15px font)
const bookmarkHalfExtent = (name: string | undefined) =>
  Math.max(BOOKMARK_ICON_SIZE / 2, ((name?.length || 0) * 8) / 2) + BOOKMARK_HIT_PAD;

export const drawTimelineBookmarks = (ctx: CanvasRenderingContext2D, timeline: Rect, startTime: number, visibleDuration: number, bookmarks: readonly Bookmark[]) => {
  if (visibleDuration <= 0) return;
  const endTime = startTime + visibleDuration;
  const iconCenterY = timeline.y - BOOKMARK_ICON_SIZE / 2 - 1; // The icon sits just above the timeline
  const labelY = iconCenterY - BOOKMARK_ICON_SIZE / 2 - 6;     // The label is centred a bit above the icon

  ctx.save();
  for (const b of bookmarks) {
    if (b.time < startTime || b.time > endTime) continue;
    const x = timeline.x + ((b.time - startTime) / visibleDuration) * timeline.width;

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.4)';
    ctx.lineWidth = BOOKMARK_LINE_WIDTH;
    ctx.beginPath();
    ctx.moveTo(x, timeline.y);
    ctx.lineTo(x, timeline.y + timeline.height);
    ctx.stroke();

    drawIcon(ctx, 'bookmark', x, iconCenterY, BOOKMARK_ICON_SIZE, BOOKMARK_COLOR);

    if (b.name) {
      drawText(ctx, b.name, x, labelY, getFont(15), BOOKMARK_COLOR, 'center');
    }
  }
  ctx.restore();
};

// The bookmark under `coords` in the strip above the timeline: { bookmark }, or null
export const getBookmarkAtPoint = (
  coords: Point | null | undefined, audioState: { duration?: number } | null | undefined,
  mapData: Pick<EditorMapData, 'difficulties' | 'currentDifficulty'> | null | undefined, timelineZoom = 1, showBookmarks = true
): { bookmark: Bookmark } | null => {
  if (!showBookmarks || !coords || !audioState?.duration) return null;
  const diff = mapData?.difficulties?.[mapData?.currentDifficulty];
  const bookmarks = diff?.bookmarks || [];
  if (!bookmarks.length) return null;

  const timeline = UI_ELEMENTS.timeline;
  if (coords.y < timeline.y - BOOKMARK_STRIP_HEIGHT || coords.y > timeline.y) return null;

  const { startTime, visibleDuration } = getTimelineWindow(audioState, timelineZoom);
  if (visibleDuration <= 0) return null;
  const endTime = startTime + visibleDuration;

  for (const b of bookmarks) {
    if (b.time < startTime || b.time > endTime) continue;
    const x = timeline.x + ((b.time - startTime) / visibleDuration) * timeline.width;
    if (Math.abs(coords.x - x) <= bookmarkHalfExtent(b.name)) return { bookmark: b };
  }
  return null;
};
