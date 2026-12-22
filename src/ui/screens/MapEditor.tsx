// The map editor screen, wiring the editor's state, canvas, handlers and per-tab hooks together
import { useRef, useEffect, useCallback } from "react";
import { createEditorRenderer } from '../features/editor/EditorRenderer';
import { EditorDialogs, EditorTestButton } from '../features/editor/EditorDialogs';
import { testPlayDifficulty } from '../../core/systems/editor/export/testPlayDifficulty';
import { useEditorDialogs } from '../../hooks/editor/useEditorDialogs';
import { useEditorLayers } from '../../hooks/editor/useEditorLayers';
import { useEditorEventHandlers } from "../../hooks/editor/useEditorEventHandlers";
import { useDifficultyManagement } from '../../hooks/editor/useDifficultyManagement';
import { useTestGameplay } from '../../hooks/editor/useTestGameplay';
import { useEditorMediaAssets } from '../../hooks/editor/useEditorMediaAssets';
import { useStarRatings } from '../../hooks/editor/useStarRatings';
import { useEditorAudio } from '../../hooks/editor/useEditorAudio';
import { useEditorAudioSync } from '../../hooks/editor/useEditorAudioSync';
import { useHtmlInputDialog } from '../../hooks/editor/useHtmlInputDialog';
import { useComposeHitsounds } from '../../hooks/editor/useComposeHitsounds';
import { useComposeState } from '../../hooks/editor/useComposeState';
import { useEditorShortcuts } from '../../hooks/editor/useEditorShortcuts';
import { useSetupMode } from '../../hooks/editor/useSetupMode';
import { useEditorDocument } from '../../hooks/editor/useEditorDocument';
import { useEditorCanvasUI } from '../../hooks/editor/useEditorCanvasUI';
import { useEditModeInit } from '../../hooks/editor/useEditModeInit';
import { useEditorCanvas } from '../../hooks/editor/useEditorCanvas';
import { useEditorLeaveGuard } from '../../hooks/editor/useEditorLeaveGuard';
import { useSelectionHitsound } from '../../hooks/editor/useSelectionHitsound';
import { createEditorState } from '../../core/systems/editor/editorState';
import { effectiveComposeMode } from '../../core/systems/editor/compose/composeMode';
import TestPlayContainer from '../features/editor/TestPlayContainer';
import { useSkin } from '../../hooks/useSkin';
import { useSettingsCategories } from '../../hooks/useSetting';
import { editorAudio, editorVideo } from '../../core/systems/editor/editorFiles';
import type { SessionUser } from '../../core/services/auth';
import type { NavigateTo } from '../../hooks/navigation/useNavigation';
import type { NavigationParams } from '../../core/navigation/navigationStack';

// Read-only, for verification scripts
interface EditorDebugHandle {
  readonly tab: unknown;
  readonly setupMode: unknown;
  readonly currentDifficulty: unknown;
  readonly difficultyNames: string[];
  readonly notes: unknown;
  readonly timingPoints: unknown;
  readonly timingScrollOffset: unknown;
  readonly hoveredElement: unknown;
  readonly composeMode: unknown;
  readonly timelineZoom: unknown;
  readonly duration: unknown;
  readonly preservePitch: unknown;
}

declare global {
  interface Window {
    __editor?: EditorDebugHandle;
  }
}

interface MapEditorProps {
  onNavigate: NavigateTo;
  user: SessionUser | null;
  navigationData: NavigationParams | null;
}

function MapEditor({ onNavigate, user, navigationData }: MapEditorProps) {
  // Each hook's result is kept as a named bundle so it can be passed to the event handler hook
  const settings = useSettingsCategories('background', 'keybinds');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Short-lived pointer and drag state the editor hooks write and the renderer reads
  const editorRef = useRef(createEditorState());
  const skinContext = useSkin();

  const ui = useEditorCanvasUI();
  const { activeTab } = ui;

  const setup = useSetupMode();
  const { setSetupMode, setIsEditMode, setEditMapsetId } = setup;

  // The `compose` bundle is built further down, once we know which difficulty is open
  const composeState = useComposeState();
  const {
    selectedNotes, setSelectedNotes, selectedTypingSections, setSelectedTypingSections,
    setEditorHitsound, defaultHitsound, setDefaultHitsound
  } = composeState;

  // `setMapData` here is the wrapper that records undo history
  const doc = useEditorDocument({
    user,
    compose: { selectedNotes, setSelectedNotes, selectedTypingSections, setSelectedTypingSections },
  });
  const {
    mapData, setMapData: setMapDataWithHistory, setMapDataRaw, hoveredElement,
    timingPoints, uploadedSuccessfully
  } = doc;

  // Catch mode turns off when the difficulty has no catch notes left, however they were removed
  const composeMode = effectiveComposeMode(
    composeState.composeMode, mapData.difficulties?.[mapData.currentDifficulty]);
  const compose = { ...composeState, composeMode };

  // Has to come before edit mode is set up
  const audio = useEditorAudio(mapData);
  const { audioState, setAudioState, audioStateRef, createTimeUpdateCallback } = audio;

  // window.__editor for verification scripts, since the editor is one canvas with no DOM to check
  useEffect(() => {
    window.__editor = {
      get tab() { return activeTab; },
      get setupMode() { return setup.setupMode; },
      get currentDifficulty() { return mapData.currentDifficulty; },
      get difficultyNames() { return Object.keys(mapData.difficulties || {}); },
      get notes() {
        return mapData.difficulties?.[mapData.currentDifficulty]?.composedNotes || [];
      },
      get timingPoints() { return timingPoints; },
      get timingScrollOffset() { return ui.timingPointsScrollOffset; },
      get hoveredElement() { return hoveredElement; },
      get composeMode() { return composeMode; },
      get timelineZoom() { return composeState.timelineZoom; },
      get duration() { return audioState.duration; },
      get preservePitch() { return audioState.preservePitch; }
    };
    return () => { delete window.__editor; };
  });

  useEditorAudioSync({ mapData, setAudioState });

  useEditModeInit({
    navigationData, user,
    setMapDataRaw, setAudioState,
    setIsEditMode, setEditMapsetId, setSetupMode,
  });

  // Dialogs go first, because difficulties and the Layers panel open and close the name dialog
  const dialogs = useEditorDialogs({ setMapDataWithHistory });

  const difficulty = useDifficultyManagement(mapData, setMapDataWithHistory, setSelectedNotes, setSelectedTypingSections, dialogs.closeNameDialog);
  const { handleImportDifficulty, switchDifficulty } = difficulty;

  const getCurrentDifficulty = useCallback(() => {
    if (!mapData.difficulties || !mapData.currentDifficulty) {
      return null;
    }
    return mapData.difficulties[mapData.currentDifficulty];
  }, [mapData.difficulties, mapData.currentDifficulty]);

  const {
    showTestGameplay, testStartTime, customHitsoundsData, handleTestGameplay,
    handleExitTestGameplay, handleAudioStateChange
  } = useTestGameplay(mapData, setAudioState, getCurrentDifficulty, createTimeUpdateCallback);

  const {
    videoElement, backgroundImageElement, syncVideo
  } = useEditorMediaAssets(mapData, activeTab);

  const {
    starRatings, maxPPValues, drainTimes
  } = useStarRatings(mapData);

  const layers = useEditorLayers({
    mapData, setMapDataWithHistory, selectedNotes, setSelectedNotes,
    selectedTypingSections, setSelectedTypingSections, dialogs
  });
  const {
    hiddenLayerIds, onLayerDragDown, onLayerDragMove, onLayerDragUp
  } = layers;

  // Has to come after the ui bundle, which owns the timing point selection
  const htmlInput = useHtmlInputDialog({ doc, audio, compose, ui, settings });
  const { openHtmlInput } = htmlInput;

  useComposeHitsounds({ doc, audio, ui, layers, env: { showTestGameplay } });

  const eventHandlers = useEditorEventHandlers({
    editorRef,
    doc,
    audio,
    setup,
    compose,
    ui,
    layers,
    dialogs,
    difficulty,
    env: {
      canvasRef, user, onNavigate, starRatings,
      showTestGameplay, handleTestGameplay,
      openHtmlInput, handleImportDifficulty,
    },
  });

  const {
    handleMouseMove, handleClick, handleContextMenu, handleDoubleClick, handleMouseDown,
    handleKeyDown, handleKeyUp, handleDragOver, handleDrop, handleMouseUp, handleWheel,
    pressedKeys, keyPressAnimations, handleCreateTypingSection
  } = eventHandlers;

  // Takes audioStateRef because the GameLoop reads it every frame, while audioState only
  // re-renders on big changes
  const render = createEditorRenderer({
    canvasRef,
    editorRef,
    audioStateRef,
    doc,
    compose,
    setup,
    ui,
    layers,
    env: {
      pressedKeys, keyPressAnimations,
      videoElement, backgroundImageElement, skinContext,
      starRatings, maxPPValues, drainTimes,
    },
  });

  useSelectionHitsound({
    mapData, composeMode, selectedNotes,
    defaultHitsound, setDefaultHitsound, setEditorHitsound,
  });

  useEditorCanvas({
    canvasRef, render, syncVideo, showTestGameplay,
    handlers: {
      handleMouseMove, handleClick, handleContextMenu, handleDoubleClick,
      handleMouseDown, handleMouseUp, handleDragOver,
      handleDrop, handleWheel
    },
    layerDrag: { down: onLayerDragDown, move: onLayerDragMove, up: onLayerDragUp },
  });

  useEditorShortcuts({
    doc,
    setup,
    audio,
    compose,
    ui,
    dialogs,
    htmlInput,
    handlers: {
      handleKeyDown, handleKeyUp,
      handlePrevBeat: eventHandlers.handlePrevBeat,
      handleNextBeat: eventHandlers.handleNextBeat,
      handlePrevBar: eventHandlers.handlePrevBar,
      handleNextBar: eventHandlers.handleNextBar,
      stopPreview: eventHandlers.stopPreview,
    },
    env: { settings, showTestGameplay, switchDifficulty, starRatings },
  });

  useEditorLeaveGuard(uploadedSuccessfully);

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      background: settings.background.color,
      overflow: 'hidden',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }}>
      <canvas
        ref={canvasRef}
        style={{
          cursor: hoveredElement ? 'pointer' : 'default',
          userSelect: 'none'
        }}
      />

      <EditorTestButton audioState={audioState} onTestGameplay={handleTestGameplay} />

      <EditorDialogs
        composeState={composeState}
        onCreateTypingSection={handleCreateTypingSection}
        difficulty={difficulty}
        dialogs={dialogs}
        layers={layers}
        htmlInput={htmlInput}
        settings={settings}
      />

      {showTestGameplay && (
        <TestPlayContainer
          mapData={mapData}
          difficultyData={testPlayDifficulty(
            getCurrentDifficulty()!, hiddenLayerIds,
            starRatings[mapData.currentDifficulty], timingPoints
          )}
          audioFile={editorAudio(mapData).audioFile}
          backgroundImage={backgroundImageElement}
          videoFile={editorVideo(mapData).file}
          videoStartTime={editorVideo(mapData).startTime}
          startTime={testStartTime}
          onExit={handleExitTestGameplay}
          onAudioStateChange={(newAudioState) => handleAudioStateChange(newAudioState, timingPoints, mapData)}
          editorPlaybackRate={audioState.playbackRate}
          editorPreservePitch={audioState.preservePitch ?? false}
          hitsoundsData={customHitsoundsData}
        />
      )}
    </div>
  );
}

export default MapEditor;