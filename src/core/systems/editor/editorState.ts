// The editor's pointer and drag state, kept in a mutable ref because it changes every frame
// mapData and timingPoints stay immutable React state because useUndoRedo snapshots them
import type { Point, Rect } from '../../../constants/ui/editorElements';
import type { TimelineWindow } from './timeline/timelineLayout';
import type { BurstEdge } from './notes/burstTimeline';
import type { DropdownInfo } from '../../rendering/canvasDropdown';

// A slider being dragged: the slider's rect while the drag lasts
interface SliderDrag {
  active: boolean;
  coords: Rect | null;
}

const SLIDER_DRAGS = ['metronomeVolume', 'od', 'backgroundOpacity', 'editorHitsoundVolume', 'editorMusicVolume', 'playbackSpeed'] as const;
export type SliderSlot = typeof SLIDER_DRAGS[number];

// A hitsound panel volume slider being dragged (compose/hitsoundPanelLayout.ts):
// its rect, and the hold section it sets (null for a tap's)
export interface SectionHitsoundDragInfo {
  bounds: Rect;
  section: 'start' | 'hold' | 'end' | null;
}

export interface TimingPointSelectDrag {
  active: boolean;
  // The row it started on, or null if it started between rows
  start?: number | null;
  crossed?: boolean;
  setPrimary?: boolean;
  startWasSelected?: boolean;
}

export interface EditorRuntimeState {
  dom: { canvas: HTMLCanvasElement | null; ctx: CanvasRenderingContext2D | null };
  pointer: {
    coords: Point | null;
    downCoords: Point | null;
    justFinishedTimelineDrag: boolean;
    draggedOverKeys: Set<string>;
  };
  drag: Record<SliderSlot, SliderDrag> & {
    sectionHitsoundVolume: { active: boolean; info: SectionHitsoundDragInfo | null };
    timeline: { active: boolean; windowAt: number | null };
    noteSelection: { active: boolean };
    noteMove: { active: boolean; startKey: string | null; hoverKey: string | null };
    // Song times (s) where the drag started and where it is now
    timelineRightClick: { active: boolean; start: number | null; current: number | null };
    burstPaint: { active: boolean; id: string | null; remove: boolean; keys: Set<string> | null };
    burstEdge: { active: boolean; id: string | null; edge: BurstEdge | null; window: TimelineWindow | null; moved: boolean };
    timingPointSelect: TimingPointSelectDrag;
  };
  // The open canvas dropdown's geometry (rendering/canvasDropdown.ts), used for hit-testing
  dropdown: { info: DropdownInfo | null };
  flags: { editModeInitialized: boolean };
}

// The ref the editor's hooks share it through
export interface EditorRef {
  current: EditorRuntimeState;
}

export function createEditorState(): EditorRuntimeState {
  return {
    dom: { canvas: null, ctx: null },

    pointer: {
      coords: null,
      // Canvas toggles only fire when both the press and the release land inside
      downCoords: null,
      // Swallows the click at the end of a scrub
      justFinishedTimelineDrag: false,
      // Keys passed over during a note-selection drag
      draggedOverKeys: new Set(),
    },

    // Slider drags keep the coords they started from
    drag: {
      metronomeVolume:       { active: false, coords: null },
      od:                    { active: false, coords: null },
      backgroundOpacity:     { active: false, coords: null },
      editorHitsoundVolume:  { active: false, coords: null },
      editorMusicVolume:     { active: false, coords: null },
      playbackSpeed:         { active: false, coords: null },
      sectionHitsoundVolume: { active: false, info: null },
      // windowAt is the playhead when the scrub started
      // Its timeline window turns x into a time for the whole drag
      timeline:              { active: false, windowAt: null },
      noteSelection:         { active: false },
      // Left-drag moves the whole selection to another key, keeping its pattern
      noteMove:              { active: false, startKey: null, hoverKey: null },
      timelineRightClick:    { active: false, start: null, current: null },
      // Shift-drag painting a selected burst's keys (burstMouse.ts)
      burstPaint:            { active: false, id: null, remove: false, keys: null },
      // Dragging a burst's end on the timeline, in the window it started in
      burstEdge:             { active: false, id: null, edge: null, window: null, moved: false },
      // Shift-drag over the timing-point list: adds every row it passes, or removes
      // them if it started on one that was already selected (timingClickHandler.ts)
      timingPointSelect:     { active: false },
    },

    dropdown: { info: null },

    flags: { editModeInitialized: false },
  };
}

// Clears every drag that a plain mouse-up ends
// noteSelection, noteMove and timelineRightClick are left alone, since they end on their own
export function resetAllDragState(editorRef: EditorRef): void {
  const drag = editorRef.current.drag;
  drag.burstPaint = { active: false, id: null, remove: false, keys: null };
  drag.burstEdge = { active: false, id: null, edge: null, window: null, moved: false };
  drag.timingPointSelect = { active: false };
  for (const slider of SLIDER_DRAGS) {
    drag[slider].active = false;
    drag[slider].coords = null;
  }
  drag.sectionHitsoundVolume.active = false;
  drag.sectionHitsoundVolume.info = null;
  drag.timeline.active = false;
  drag.timeline.windowAt = null;
}
