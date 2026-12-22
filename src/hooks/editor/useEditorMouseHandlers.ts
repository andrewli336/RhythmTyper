// Pointer press, move and release on the editor canvas, where every drag starts,
// follows and ends
import { useCallback, useMemo } from 'react';
import { getGameCoords } from "../../core/rendering/simpleCanvasSetup";
import { isInsideElement } from "../../core/rendering/canvasUtility";
import { audioManager } from "../../core/managers/audioManager";
import { UI_ELEMENTS, CANVAS_WIDTH } from '../../constants/uiConstants';
import { getHitsoundElementAt } from "../../core/systems/editor/compose/hitsoundPanel";
import { getBookmarkAtPoint } from "../../core/rendering/timeline/timelineBookmarks";
import { isHoldHitsound } from "../../constants/hitsoundConstants";
import { getDropdownItemAt } from '../../core/rendering/canvasDropdown';
import { getLayersPanelElementAt } from "../../ui/features/editor/LayersPanelRenderer";
import { resetAllDragState } from "../../core/systems/editor/editorState";
import { commitNoteMove } from "../../core/systems/editor/notes/noteMoveCommit";
import { handleSliderDragMove, handleSectionHitsoundDragMove } from "../../core/systems/editor/chrome/sliderDragMoveHandlers";
import { beginSliderDrag } from "../../core/systems/editor/chrome/sliderDragStart";
import { handleNoteSelectionDragMove, handleNoteMoveDragMove } from "../../core/systems/editor/notes/noteDragMoveHandlers";
import { handleComposeMouseDown } from "../../core/systems/editor/compose/composeMouseDownHandler";
import { handleBurstPaintMove, handleBurstEdgeMove, handleBurstTimelineDown } from "../../core/systems/editor/notes/burstMouse";
import { handleTimelineNoteDown } from "../../core/systems/editor/timeline/timelineNoteMouse";
import { beginTimingPointDrag, moveTimingPointDrag, endTimingPointDrag } from "../../core/systems/editor/timing/timingClickHandler";
import { editorDropdownItems } from "../../core/systems/editor/chrome/globalClickHandler";
import { currentChromeScene } from "../../core/systems/editor/chrome/chromeClickHandler";
import { hitTest } from "../../core/systems/editor/scene";
import type { Point } from '../../constants/ui/editorElements';
import type { SetMapData } from "../../core/systems/editor/editorDocument";
import type { SectionHitsoundDragInfo } from "../../core/systems/editor/editorState";
import type { KeyBoundsOf } from "../../core/systems/editor/notes/noteClickHelpers";
import type { SelectableNotesAtKey } from "../../core/systems/editor/notes/noteDragMoveHandlers";
import type { EditorEventProps } from './useEditorEventHandlers';
import type { TimingHandlers } from './useTimingHandlers';
import type { PlaybackHandlers } from './usePlaybackHandlers';
import type { TimelineRightClickDrag } from './useTimelineRightClickDrag';
import type { TimingDragContext } from "../../core/systems/editor/timing/timingClickHandler";

interface EditorMouseHandlerDeps {
  setMouseCoords: (coords: Point | null) => void;
  setMapData: SetMapData;
  getKeyBounds: KeyBoundsOf;
  findSelectableNotesAtKey: SelectableNotesAtKey;
  timingHandlers: TimingHandlers;
  playbackHandlers: PlaybackHandlers;
  rightClickDrag: TimelineRightClickDrag;
}

const ZOOM_BUTTON_IDS: (string | undefined)[] = ['timeline-zoom-in', 'timeline-zoom-out'];

export const useEditorMouseHandlers = (props: EditorEventProps, handlers: EditorMouseHandlerDeps) => {
  const { editorRef, doc, audio, setup, compose, ui, layers, env } = props;
  const { mapData, timingPoints } = doc;
  const { audioState } = audio;
  const { setupMode } = setup;
  const {
    selectedNotes, setSelectedNotes, setSelectedTypingSections, snapInterval,
    editorHitsound, setEditorHitsound, setDefaultHitsound,
    timelineZoom, showBookmarks,
  } = compose;
  const {
    activeTab, openDropdown, setHoveredDropdownItem, timingPointsScrollOffset,
    selectedTimingPointIndex, setSelectedTimingPointIndex,
    selectedTimingPointIndices, setSelectedTimingPointIndices,
  } = ui;
  const { hiddenLayerIds, layersPanelCollapsed } = layers;
  const { canvasRef, starRatings } = env;
  const {
    setMouseCoords, setMapData, getKeyBounds, findSelectableNotesAtKey,
    timingHandlers, playbackHandlers, rightClickDrag,
  } = handlers;

  // Everything the timing list's shift-drag reads, across its three phases
  const timingDrag = useMemo<TimingDragContext>(() => ({
    editorRef, activeTab, setupMode, mapData, audioState, timingPoints, timingPointsScrollOffset,
    selectedTimingPointIndex, setSelectedTimingPointIndex,
    selectedTimingPointIndices, setSelectedTimingPointIndices,
  }), [editorRef, activeTab, setupMode, mapData, audioState, timingPoints, timingPointsScrollOffset,
    selectedTimingPointIndex, setSelectedTimingPointIndex,
    selectedTimingPointIndices, setSelectedTimingPointIndices]);

  const handleMouseMove = useCallback((event: MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const coords = getGameCoords(event, canvas);

    setMouseCoords(coords);

    if (openDropdown && editorRef.current.dropdown.info) {
      const items = editorDropdownItems(openDropdown, mapData.difficulties, starRatings);
      const hoveredItem = getDropdownItemAt(coords, editorRef.current.dropdown.info, items);
      setHoveredDropdownItem(hoveredItem ? hoveredItem.value : null);
    }

    if (handleSliderDragMove(coords, { editorRef, playbackHandlers })) return;

    if (moveTimingPointDrag(coords, timingDrag)) return;

    if (handleBurstEdgeMove(coords, { editorRef, mapData, snapInterval, setMapData })) return;

    if (editorRef.current.drag.timeline.active) {
      // Seek through the window the drag started in (a zoomed timeline re-centres when it seeks)
      timingHandlers.handleTimelineClick(coords, { shiftKey: false }, editorRef.current.drag.timeline.windowAt);
      return;
    }

    if (rightClickDrag.handleMouseMove(coords, event)) return;

    if (handleSectionHitsoundDragMove(coords, {
      // The drag only starts while the panel is showing a hitsound
      editorRef, editorHitsound: editorHitsound!, setEditorHitsound, setDefaultHitsound,
      selectedNotes, setMapData,
    })) return;

    if (handleBurstPaintMove(coords, { editorRef, mapData, getKeyBounds, setMapData })) return;

    if (handleNoteSelectionDragMove(coords, {
      editorRef, activeTab, mapData, hiddenLayerIds,
      getKeyBounds, findSelectableNotesAtKey, setSelectedNotes, setSelectedTypingSections,
    })) return;

    if (handleNoteMoveDragMove(coords, { editorRef, activeTab, mapData, getKeyBounds })) return;
  }, [timingDrag, canvasRef, setMouseCoords, editorHitsound, selectedNotes, playbackHandlers, setEditorHitsound,
      setDefaultHitsound, setMapData, openDropdown, mapData,
      setHoveredDropdownItem, starRatings, timingHandlers, activeTab, getKeyBounds,
      findSelectableNotesAtKey, setSelectedNotes, setSelectedTypingSections, rightClickDrag, snapInterval,
      hiddenLayerIds, editorRef]);

  const handleMouseDown = useCallback((event: MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const coords = getGameCoords(event, canvas);
    // handleClick needs the press and the release to both be inside the same toggle
    editorRef.current.pointer.downCoords = coords;

    // Bookmark markers: a left-click seeks to the bookmark's exact time
    if (event.button !== 2 && audioState.duration > 0) {
      const bm = getBookmarkAtPoint(coords, audioState, mapData, timelineZoom, showBookmarks);
      if (bm) {
        audioManager.seekTo(bm.bookmark.time);
        return;
      }
    }

    if (beginSliderDrag(coords, {
      editorRef, playbackHandlers, activeTab, setupMode, audioState,
    })) return;

    if (rightClickDrag.handleMouseDown(coords, event)) return;

    if (beginTimingPointDrag(coords, event, timingDrag)) return;

    // The zoom buttons sit outside the timeline rect, so don't fall through and clear the selection
    if (ZOOM_BUTTON_IDS.includes(hitTest(currentChromeScene({ setupMode, mapData, audioState }), coords)?.id)) return;

    if (audioState.duration > 0) {
      const timeline = UI_ELEMENTS.timeline;
      if (isInsideElement(coords, timeline)) {
        // Ctrl/Cmd on a badge selects its note, checked first since badges sit over burst bars
        if (handleTimelineNoteDown(coords, event, {
          mapData, hiddenLayerIds, audioState, timelineZoom, setSelectedNotes, setSelectedTypingSections,
        })) return;
        if (handleBurstTimelineDown(coords, event, {
          editorRef, mapData, hiddenLayerIds, audioState, timelineZoom, setSelectedNotes, setSelectedTypingSections,
        })) return;
        // Shift is for range selection
        if (!event.shiftKey) {
          editorRef.current.drag.timeline.active = true;
          editorRef.current.drag.timeline.windowAt = audioManager.getCurrentTime() || 0;
          timingHandlers.handleTimelineClick(coords, event, editorRef.current.drag.timeline.windowAt);
          return;
        }
      }
    }

    // This has to come before the early return
    if (activeTab === 'compose' && editorHitsound && audioState.duration > 0) {
      const isHoldNote = isHoldHitsound(editorHitsound);
      const hitsoundElement = getHitsoundElementAt(coords.x, coords.y, CANVAS_WIDTH, isHoldNote);

      if (hitsoundElement && hitsoundElement.type === 'volumeSlider') {
        // The bounds come from hitsoundPanel, which draws the slider
        editorRef.current.drag.sectionHitsoundVolume.active = true;
        editorRef.current.drag.sectionHitsoundVolume.info = {
          bounds: {
            x: hitsoundElement.absoluteX, y: hitsoundElement.absoluteY,
            width: hitsoundElement.width, height: hitsoundElement.height
          },
          section: hitsoundElement.section as SectionHitsoundDragInfo['section']
        };
        return;
      }
    }

    if (activeTab !== 'compose') return;

    // Inside the Layers panel the action happens on click, so don't deselect or drag here
    const openDifficulty = mapData.difficulties[mapData.currentDifficulty];
    if (openDifficulty?.layersEnabled && getLayersPanelElementAt(coords.x, coords.y, CANVAS_WIDTH, {
      layers: openDifficulty.layers || [], collapsed: layersPanelCollapsed,
    })) return;

    handleComposeMouseDown(coords, event, {
      editorRef, activeTab, mapData, hiddenLayerIds, audioState, editorHitsound,
      selectedNotes, setSelectedNotes, setSelectedTypingSections, setMapData,
      getKeyBounds, findSelectableNotesAtKey,
    });
  }, [timingDrag, canvasRef, activeTab, setupMode, audioState, mapData, getKeyBounds,
      findSelectableNotesAtKey, setSelectedNotes, setSelectedTypingSections,
      editorHitsound, playbackHandlers, selectedNotes, timingHandlers,
      timelineZoom, setMapData, layersPanelCollapsed, showBookmarks, rightClickDrag,
      hiddenLayerIds, editorRef]);

  const handleMouseUp = useCallback(() => {
    // Stops handleClick from seeking a second time
    if (editorRef.current.drag.timeline.active) {
      editorRef.current.pointer.justFinishedTimelineDrag = true;
      setTimeout(() => {
        editorRef.current.pointer.justFinishedTimelineDrag = false;
      }, 0);
    }

    endTimingPointDrag(timingDrag);
    resetAllDragState(editorRef);

    if (editorRef.current.drag.noteSelection.active) {
      editorRef.current.drag.noteSelection.active = false;
      editorRef.current.pointer.draggedOverKeys.clear();
    }

    rightClickDrag.handleMouseUp();

    // Moving relatively keeps the pattern's shape
    commitNoteMove({
      noteMove: editorRef.current.drag.noteMove, selectedNotes, setMapData
    });
  }, [timingDrag, rightClickDrag, selectedNotes, setMapData, editorRef]);

  return { handleMouseMove, handleMouseDown, handleMouseUp };
};
