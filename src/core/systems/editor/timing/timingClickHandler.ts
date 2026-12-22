// Clicks in the Timing tab, looked up through its scene
// A click that hits nothing clears focus and the selection, then falls through to the global controls
import { audioManager } from '../../../managers/audioManager';
import settingsManager from '../../../managers/settingsManager';
import { UI_ELEMENTS } from '../../../../constants/uiConstants';
import { timingTabScene } from './timingTabLayout';
import { hasTimedContent } from './timingHelpers';
import { getTimingPointsListMetrics, POINTS_PER_COLUMN } from './timingPointLayout';
import { hitTest } from '../scene';
import type { Point, Rect } from '../../../../constants/ui/editorElements';
import type { TimingPoint } from '../../../../types/notes';
import type { EditorTabId } from '../chrome/editorChrome';
import type { EditorAudioState, EditorMapData, EditorMouseEvent, StateSetter } from '../editorDocument';
import type { EditorRef, TimingPointSelectDrag } from '../editorState';
import type { SetupMode } from '../setup/setupTabLayout';
import type { TimingSceneNode } from './timingTabLayout';

export interface TimingSceneContext {
  setupMode: SetupMode;
  mapData: EditorMapData;
  audioState: Pick<EditorAudioState, 'duration' | 'isPlaying' | 'metronomeEnabled'>;
  timingPoints: readonly TimingPoint[] | null | undefined;
  timingPointsScrollOffset: number;
}

// The handlers the Timing tab's controls call (useTimingHandlers, usePlaybackHandlers)
export interface TimingTabHandlers {
  handleSnapPreview: () => void;
  snapAllNotesToBeat: () => void;
  addTimingPoint: () => void;
  adjustBPM: (delta: number, fine: boolean) => void;
  adjustOffset: (delta: number, fine: boolean) => void;
  deleteTimingPoint: (index: number) => void;
}

export interface TimingPlaybackHandlers {
  handleMetronomeToggle: () => void;
  handleDownbeatToggle: () => void;
  handleMetronomeVolumeSlider: (coords: Point, slider: Rect) => void;
}

// Timing points are selected by their index in the open difficulty's list
interface TimingSelectionContext {
  timingPoints: readonly TimingPoint[] | null | undefined;
  selectedTimingPointIndex: number | null;
  selectedTimingPointIndices: ReadonlySet<number> | null | undefined;
  setSelectedTimingPointIndex: (index: number | null) => void;
  setSelectedTimingPointIndices: StateSetter<Set<number>>;
}

export interface TimingDragContext extends TimingSceneContext, TimingSelectionContext {
  activeTab: EditorTabId;
  editorRef: EditorRef;
}

interface TimingClickContext extends TimingDragContext {
  playbackHandlers: TimingPlaybackHandlers;
  timingHandlers: TimingTabHandlers;
  openHtmlInput: (field: string) => void;
  setInputFocus: (field: string | null) => void;
  setSnapInterval: (divisor: number) => void;
  setShowTimeSpacing: StateSetter<boolean>;
  setShowTimingPointsInTimeline: StateSetter<boolean>;
  setTimingPointsScrollOffset: StateSetter<number>;
}

// Returns false to let the click fall through, anything else uses it up
type TimingAction = (ctx: TimingClickContext, node: TimingSceneNode, coords: Point, event: EditorMouseEvent | undefined) => boolean | void;

// The Timing tab's scene right now, read by this handler and hover
export function currentTimingScene({ setupMode, mapData, audioState, timingPoints, timingPointsScrollOffset }: TimingSceneContext): TimingSceneNode[] {
  const diff = mapData.difficulties?.[mapData.currentDifficulty];
  return timingTabScene({
    setupMode,
    hasAudio: audioState.duration > 0,
    isPlaying: !!audioState.isPlaying,
    metronomeEnabled: !!audioState.metronomeEnabled,
    hasContent: hasTimedContent(diff),
    timingPointCount: timingPoints?.length || 0,
    scrollOffset: timingPointsScrollOffset,
  });
}

// Text fields edit one point, so with several selected the click is used up doing nothing
const editsOne = (ctx: TimingSelectionContext): boolean => !((ctx.selectedTimingPointIndices?.size ?? 0) > 1);

// A shift-click is a one-row shift-drag, handled on mouse-down and mouse-up
// (beginTimingPointDrag / endTimingPointDrag), so the click after it just uses itself up
function selectTimingPoint(index: number, event: EditorMouseEvent | undefined, ctx: TimingClickContext): void {
  if (event?.shiftKey) return;
  const { timingPoints, setSelectedTimingPointIndex, setSelectedTimingPointIndices } = ctx;
  audioManager.seekTo(timingPoints![index].time);
  setSelectedTimingPointIndices(new Set([index]));
  setSelectedTimingPointIndex(index);
}

// The selection with one row added, or removed if `remove`, or the same Set if nothing changed
function dragSelectTimingPoint(selected: Set<number>, index: number, remove: boolean): Set<number> {
  if (selected.has(index) !== remove) return selected;
  const next = new Set(selected);
  if (remove) next.delete(index);
  else next.add(index);
  return next;
}

// The list row under the pointer (its delete button counts as part of the row), or null
function timingPointRowAt(coords: Point, ctx: TimingSceneContext): number | null {
  const hit = hitTest(currentTimingScene(ctx), coords);
  if (!hit) return null;
  return hit.id.startsWith('timing-point-') || hit.id.startsWith('delete-timing-') ? hit.index! : null;
}

// The whole area of the rows, empty slots included, as far down as the renderer shows rows
function inTimingPointList(coords: Point, ctx: TimingSceneContext): boolean {
  const count = ctx.timingPoints?.length || 0;
  if (!count) return false;
  const { startX, maxVisibleWidth } = getTimingPointsListMetrics(count, ctx.timingPointsScrollOffset);
  const top = UI_ELEMENTS.timingPointsStartY;
  return coords.x >= startX && coords.x <= startX + maxVisibleWidth &&
         coords.y >= top && coords.y <= top + POINTS_PER_COLUMN * UI_ELEMENTS.timingPointsRowHeight;
}

// Adds a row, the first a drag adds becoming the one being edited
function addRow(index: number, drag: TimingPointSelectDrag, ctx: TimingSelectionContext): void {
  ctx.setSelectedTimingPointIndices(prev => dragSelectTimingPoint(prev ?? new Set(), index, false));
  if (!drag.setPrimary) {
    drag.setPrimary = true;
    ctx.setSelectedTimingPointIndex(index);
  }
}

// Shift + mouse-down in the list (not on a delete button) starts a drag that selects every row
// it passes
export function beginTimingPointDrag(coords: Point, event: EditorMouseEvent | undefined, ctx: TimingDragContext): boolean {
  if (!event?.shiftKey || ctx.activeTab !== 'timing') return false;
  const hit = hitTest(currentTimingScene(ctx), coords);
  const onRow = !!hit?.id.startsWith('timing-point-');
  if (!onRow && (hit || !inTimingPointList(coords, ctx))) return false;
  const start = onRow ? hit!.index! : null;
  const drag: TimingPointSelectDrag = {
    active: true, start, crossed: false, setPrimary: false,
    startWasSelected: start !== null && !!ctx.selectedTimingPointIndices?.has(start),
  };
  ctx.editorRef.current.drag.timingPointSelect = drag;
  if (start !== null) addRow(start, drag, ctx);
  return true;
}

// True while a selection drag is going on (the move gets used up)
export function moveTimingPointDrag(coords: Point, ctx: TimingDragContext): boolean {
  const drag = ctx.editorRef.current.drag.timingPointSelect;
  if (!drag?.active) return false;
  const index = timingPointRowAt(coords, ctx);
  if (index !== null) {
    if (index !== drag.start) drag.crossed = true;
    addRow(index, drag, ctx);
  }
  return true;
}

// On mouse-up a shift-click on an already selected row removes it, so shift-click still toggles
export function endTimingPointDrag(ctx: TimingDragContext): void {
  const drag = ctx.editorRef.current.drag.timingPointSelect;
  if (!drag?.active || drag.crossed || !drag.startWasSelected) return;
  const removed = drag.start!;
  const remaining = [...(ctx.selectedTimingPointIndices ?? [])].filter(i => i !== removed);
  ctx.setSelectedTimingPointIndices(prev => dragSelectTimingPoint(prev ?? new Set(), removed, true));
  if (ctx.selectedTimingPointIndex === removed || ctx.selectedTimingPointIndex == null) {
    ctx.setSelectedTimingPointIndex(remaining.length ? Math.min(...remaining) : null);
  }
}

const scrollBy = (sign: number): TimingAction => ({ setTimingPointsScrollOffset }) =>
  setTimingPointsScrollOffset(prev => Math.max(0, prev + sign * UI_ELEMENTS.timingPointsColumnWidth));

const withSound = (fn: TimingAction): TimingAction => (ctx, node, coords, event) => { audioManager.playButtonsound(); fn(ctx, node, coords, event); };

// Each returns nothing to use up the click, or false to let it fall through
const ACTIONS: Record<string, TimingAction> = {
  'metronome-toggle': ({ playbackHandlers }) => playbackHandlers.handleMetronomeToggle(),
  'metronome-downbeat-toggle': ({ playbackHandlers }) => playbackHandlers.handleDownbeatToggle(),
  'metronome-volume': ({ playbackHandlers }, _node, coords) =>
    playbackHandlers.handleMetronomeVolumeSlider(coords, UI_ELEMENTS.timingMetronomeVolumeSlider),
  'snap-custom': withSound(({ openHtmlInput }) => openHtmlInput('custom-snap')),
  'snap-preview': ({ timingHandlers }) => timingHandlers.handleSnapPreview(),
  'snap-all-to-beat': ({ timingHandlers }) => timingHandlers.snapAllNotesToBeat(),
  'toggle-time-spacing': withSound(({ setShowTimeSpacing }) => setShowTimeSpacing(prev => !prev)),
  'toggle-timing-points-timeline': withSound(({ setShowTimingPointsInTimeline }) => setShowTimingPointsInTimeline(prev => !prev)),
  'toggle-advance-on-place': withSound(() =>
    settingsManager.set('editor', 'advanceOnPlace', !settingsManager.get('editor', 'advanceOnPlace'))),
  'time-sig-numerator': (ctx) => { if (editsOne(ctx)) ctx.openHtmlInput('time-sig-numerator'); },
  'time-sig-denominator': (ctx) => { if (editsOne(ctx)) ctx.openHtmlInput('time-sig-denominator'); },
  'timing-scroll-left': scrollBy(-1),
  'timing-scroll-right': scrollBy(1),
  'add-timing-point': ({ timingHandlers }) => timingHandlers.addTimingPoint(),
  // The +/- buttons adjust the whole selection instead
  'bpm-input': (ctx) => { if (editsOne(ctx)) ctx.openHtmlInput('bpm'); return false; },
  'offset-input': (ctx) => { if (editsOne(ctx)) ctx.openHtmlInput('offset'); return false; },
};

function actionFor(node: TimingSceneNode): TimingAction | null {
  if (ACTIONS[node.id]) return ACTIONS[node.id];
  if (node.divisor) return withSound(({ setSnapInterval }) => setSnapInterval(node.divisor!));
  if (node.field === 'bpm') return ({ timingHandlers }) => timingHandlers.adjustBPM(node.delta!, node.fine!);
  if (node.field === 'offset') return ({ timingHandlers }) => timingHandlers.adjustOffset(node.delta!, node.fine!);
  if (node.id.startsWith('delete-timing-')) return ({ timingHandlers }) => timingHandlers.deleteTimingPoint(node.index!);
  if (node.id.startsWith('timing-point-')) return (ctx, _node, _coords, event) => selectTimingPoint(node.index!, event, ctx);
  return null;
}

// True if the click was used up
export function handleTimingClick(coords: Point, event: EditorMouseEvent | undefined, ctx: TimingClickContext): boolean {
  const hit = hitTest(currentTimingScene(ctx), coords);
  if (hit) return actionFor(hit)!(ctx, hit, coords, event) !== false;

  // A shift-drag might end off every row, and its click keeps the selection
  if (event?.shiftKey) return false;
  const { setInputFocus, selectedTimingPointIndex, setSelectedTimingPointIndex,
          selectedTimingPointIndices, setSelectedTimingPointIndices } = ctx;
  setInputFocus(null);
  if (selectedTimingPointIndex !== null) setSelectedTimingPointIndex(null);
  if ((selectedTimingPointIndices?.size ?? 0) > 0) setSelectedTimingPointIndices(new Set());
  return false;
}
