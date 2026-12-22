import { useCallback, useRef } from 'react';
import { audioManager } from '../../core/managers/audioManager';
import { UI_ELEMENTS } from '../../constants/uiConstants';
import { getTimelineTimeAtCoords } from '../../core/systems/editor/timeline/audioHelpers';
import {
  getNotesInTimeRange, getBurstsInTimeRange, getSectionsInTimeRange, buildSelectionSet
} from '../../core/systems/editor/timeline/timelineRangeSelectionHelpers';
import { visibleDifficultyObjects } from '../../core/systems/editor/compose/layerHelpers';
import type { Point } from '../../constants/ui/editorElements';
import type { EditorAudioState, EditorMapData, EditorMouseEvent, Selection, SetSelection } from '../../core/systems/editor/editorDocument';
import type { EditorRef } from '../../core/systems/editor/editorState';

interface TimelineRightClickDragOptions {
  audioState: Pick<EditorAudioState, 'duration'>;
  mapData: EditorMapData;
  timelineZoom: number;
  hiddenLayerIds: ReadonlySet<string> | null | undefined;
  selectedNotes: Selection;
  selectedTypingSections: Selection;
  setSelectedNotes: SetSelection;
  setSelectedTypingSections: SetSelection;
  editorRef: EditorRef;
}

interface RightClickDrag {
  additive: boolean | undefined;
  baseNotes: Selection | null;
  baseSections: Selection | null;
}

// Right-drag selection on the timeline, where holding Shift at the start adds to the selection
// Ctrl or Cmd skips holds that cross the range with only their body, so you can pick notes
// under a long hold
// The handlers return true when they use up the event
export const useTimelineRightClickDrag = ({
  audioState, mapData, timelineZoom, hiddenLayerIds, selectedNotes,
  selectedTypingSections, setSelectedNotes, setSelectedTypingSections, editorRef
}: TimelineRightClickDragOptions) => {
  // Kept in editorRef so a right-drag doesn't re-render
  // baseNotes and baseSections are the selection a Shift drag adds onto
  const dragRef = useRef<RightClickDrag>({ additive: false, baseNotes: null, baseSections: null });

  const handleMouseDown = useCallback((coords: Point, event: EditorMouseEvent) => {
    if (event.button !== 2 || !(audioState.duration > 0)) return false;
    const timeline = UI_ELEMENTS.timeline;
    if (coords.x < timeline.x || coords.x > timeline.x + timeline.width ||
        coords.y < timeline.y || coords.y > timeline.y + timeline.height) {
      return false;
    }

    const clickTime = getTimelineTimeAtCoords(
      coords, timeline, audioState.duration, audioManager.getCurrentTime() || 0, timelineZoom
    );

    const isShift = event.shiftKey;
    dragRef.current = {
      additive: isShift,
      baseNotes: isShift ? new Set(selectedNotes) : null,
      baseSections: isShift ? new Set(selectedTypingSections) : null,
    };
    editorRef.current.drag.timelineRightClick.active = true;
    editorRef.current.drag.timelineRightClick.start = clickTime;
    return true;
  }, [audioState.duration, timelineZoom, selectedNotes, selectedTypingSections, editorRef]);

  const handleMouseMove = useCallback((coords: Point, event: EditorMouseEvent | null | undefined) => {
    if (!editorRef.current.drag.timelineRightClick.active || editorRef.current.drag.timelineRightClick.start === null) return false;
    const timeline = UI_ELEMENTS.timeline;
    const dragStart = editorRef.current.drag.timelineRightClick.start;

    const currentTime = getTimelineTimeAtCoords(
      coords, timeline, audioState.duration, audioManager.getCurrentTime() || 0, timelineZoom
    );
    editorRef.current.drag.timelineRightClick.current = currentTime;

    const startTime = Math.min(dragStart, currentTime);
    const endTime = Math.max(dragStart, currentTime);

    const diff = mapData.difficulties?.[mapData.currentDifficulty];
    if (diff) {
      // Hidden layers are left out of range selection
      const visibleNotes = visibleDifficultyObjects(diff, 'composedNotes', hiddenLayerIds);
      const visibleSections = visibleDifficultyObjects(diff, 'typingSections', hiddenLayerIds);
      const visibleBursts = visibleDifficultyObjects(diff, 'bursts', hiddenLayerIds);
      const skipHoldBodies = !!(event?.ctrlKey || event?.metaKey);
      const notes = getNotesInTimeRange(visibleNotes, startTime, endTime, { skipHoldBodies });
      const bursts = getBurstsInTimeRange(visibleBursts, startTime, endTime);
      const sections = getSectionsInTimeRange(visibleSections, startTime, endTime);
      const { additive, baseNotes, baseSections } = dragRef.current;
      setSelectedNotes(buildSelectionSet(additive ? baseNotes : null, [...notes, ...bursts]));
      setSelectedTypingSections(buildSelectionSet(additive ? baseSections : null, sections));
    }
    return true;
  }, [audioState.duration, timelineZoom, mapData.difficulties,
      mapData.currentDifficulty, hiddenLayerIds, setSelectedNotes,
      setSelectedTypingSections, editorRef]);

  const handleMouseUp = useCallback(() => {
    if (!editorRef.current.drag.timelineRightClick.active) return;
    editorRef.current.drag.timelineRightClick.active = false;
    editorRef.current.drag.timelineRightClick.start = null;
    editorRef.current.drag.timelineRightClick.current = null;
    dragRef.current = { additive: false, baseNotes: null, baseSections: null };
  }, [editorRef]);

  return { handleMouseDown, handleMouseMove, handleMouseUp };
};

export type TimelineRightClickDrag = ReturnType<typeof useTimelineRightClickDrag>;
