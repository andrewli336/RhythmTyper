// Gives a click to the open dropdown first, then the shared chrome in editorChrome.ts,
// then the open tab's own *ClickHandler.ts
// Slider drags have already ended here, because the window's mouseup fires before click
import { useCallback } from 'react';
import { getGameCoords } from "../../core/rendering/simpleCanvasSetup";
import { handleSetupClick } from "../../core/systems/editor/setup/setupClickHandler";
import { handleTimingClick } from "../../core/systems/editor/timing/timingClickHandler";
import { handleComposeClick } from "../../core/systems/editor/compose/composeClickHandler";
import { handleExportClick } from "../../core/systems/editor/export/exportClickHandler";
import { handleDropdownClick } from "../../core/systems/editor/chrome/globalClickHandler";
import { handleChromeClick } from "../../core/systems/editor/chrome/chromeClickHandler";
import type { SetMapData } from "../../core/systems/editor/editorDocument";
import type { ExportHandlers } from "../../core/systems/editor/export/exportClickHandler";
import type { EditorEventProps } from './useEditorEventHandlers';
import type { TimingHandlers } from './useTimingHandlers';
import type { MediaHandlers } from './useMediaHandlers';
import type { PlaybackHandlers } from './usePlaybackHandlers';
import type { CompositionHandlers } from './useCompositionHandlers';
import type { HitsoundClickHandler } from './useHitsoundClickHandler';

interface EditorClickHandlers {
  setMapData: SetMapData;
  timingHandlers: TimingHandlers;
  mediaHandlers: MediaHandlers;
  playbackHandlers: PlaybackHandlers;
  compositionHandlers: CompositionHandlers;
  exportHandlers: ExportHandlers;
  hitsoundClickHandler: HitsoundClickHandler;
}

export const useEditorClickHandler = (props: EditorEventProps, handlers: EditorClickHandlers) => {
  const { editorRef, doc, audio, setup, compose, ui, layers, dialogs, difficulty, env } = props;
  const {
    mapData, timingPoints, inputFocus, setInputFocus, setInputValues,
    setUploadProgress, isUploading, uploadedSuccessfully,
  } = doc;
  const { audioState, setAudioState } = audio;
  const { setupMode, isEditMode } = setup;
  const {
    selectedNotes, setSelectedNotes, setSelectedTypingSections, setSnapInterval,
    timelineZoom, setTimelineZoom, setShowTimeSpacing, setShowTimingPointsInTimeline,
    setShowBookmarks,
  } = compose;
  const {
    activeTab, setActiveTab, openDropdown, setOpenDropdown, setDropdownScrollOffset,
    timingPointsScrollOffset, setTimingPointsScrollOffset,
    selectedTimingPointIndex, setSelectedTimingPointIndex,
    selectedTimingPointIndices, setSelectedTimingPointIndices,
  } = ui;
  const { hiddenLayerIds, handleLayersPanelClick: onLayersPanelClick } = layers;
  const { openBookmarkCreate, openNameDialog } = dialogs;
  const { deleteDifficulty, switchDifficulty } = difficulty;
  const {
    canvasRef, onNavigate, starRatings, openHtmlInput, handleImportDifficulty,
  } = env;
  const {
    setMapData, timingHandlers, mediaHandlers, playbackHandlers,
    compositionHandlers, exportHandlers, hitsoundClickHandler,
  } = handlers;

  // Only the global regions live here, and each tab's own is in its *ClickHandler module
  const handleClick = useCallback((event: MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const coords = getGameCoords(event, canvas);

    // The dropdown goes first
    if (handleDropdownClick(coords, {
      editorRef, openDropdown, mapData, starRatings,
      switchDifficulty, setMapData, setOpenDropdown,
    })) return;

    if (handleChromeClick(coords, event, {
      // The chrome only ever navigates to screens that exist
      editorRef, setupMode, mapData, audioState, setAudioState, onNavigate, uploadedSuccessfully,
      setActiveTab, openHtmlInput, timingHandlers, setTimelineZoom, setShowBookmarks,
      hiddenLayerIds, timelineZoom,
    })) return;

    // Each of these returns true when it uses up the click
    if (activeTab === 'setup' && handleSetupClick(coords, {
      setupMode, mapData, audioState,
      setUploadProgress, setMapData, setOpenDropdown, setDropdownScrollOffset,
      setInputFocus, setInputValues, openHtmlInput, starRatings,
      mediaHandlers, compositionHandlers, playbackHandlers,
      openNameDialog,
      deleteDifficulty, handleImportDifficulty,
    })) return;

    if (activeTab === 'timing' && handleTimingClick(coords, event, {
      activeTab, setupMode, mapData, audioState, timingPoints,
      timingPointsScrollOffset, setTimingPointsScrollOffset,
      selectedTimingPointIndex, setSelectedTimingPointIndex,
      selectedTimingPointIndices, setSelectedTimingPointIndices,
      setSnapInterval, setShowTimeSpacing, setShowTimingPointsInTimeline, setInputFocus,
      openHtmlInput, playbackHandlers, timingHandlers, editorRef,
    })) return;

    if (activeTab === 'compose' && handleComposeClick(coords, event, {
      canvasRef, mapData, audioState, hiddenLayerIds, selectedNotes,
      setSelectedNotes, setSelectedTypingSections, setMapData,
      onLayersPanelClick, openBookmarkCreate, compositionHandlers, hitsoundClickHandler,
    })) return;

    if (activeTab === 'export') {
      handleExportClick(coords, { mapData, isUploading, isEditMode, exportHandlers, openHtmlInput });
    }

    if (activeTab === 'setup' && inputFocus) {
      setInputFocus(null);
    }
  }, [canvasRef, activeTab, mapData, onNavigate, setActiveTab, audioState, setupMode,
      setUploadProgress, mediaHandlers, compositionHandlers,
      playbackHandlers, timingHandlers, openHtmlInput, switchDifficulty, deleteDifficulty,
      openNameDialog,
      handleImportDifficulty, inputFocus, setInputFocus, setInputValues, setSnapInterval,
      setMapData, selectedNotes, setSelectedNotes, setSelectedTypingSections, timingPoints,
      setTimelineZoom, setAudioState, exportHandlers, isUploading, isEditMode, hitsoundClickHandler,
      openDropdown, setOpenDropdown, setDropdownScrollOffset, starRatings, uploadedSuccessfully,
      setSelectedTimingPointIndex, timingPointsScrollOffset, setTimingPointsScrollOffset,
      selectedTimingPointIndex, selectedTimingPointIndices, setSelectedTimingPointIndices,
      onLayersPanelClick, hiddenLayerIds, editorRef, timelineZoom,
      setShowTimeSpacing, setShowTimingPointsInTimeline, setShowBookmarks, openBookmarkCreate]);

  return handleClick;
};
