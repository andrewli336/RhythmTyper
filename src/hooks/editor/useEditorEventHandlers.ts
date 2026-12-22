// Coordinates the editor's input, with hover (editorHover.ts) using the same scenes
// handleClick hit-tests
import { useCallback, useState, useEffect, useMemo } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import { mapLayoutToPhysicalKey } from '../../core/systems/keyboard/keyboardLayouts';
import settingsManager from "../../core/managers/settingsManager";

import { useKeyboardHandlers } from './useKeyboardHandlers';
import { useTimingHandlers } from './useTimingHandlers';
import { useMediaHandlers } from './useMediaHandlers';
import { usePlaybackHandlers } from './usePlaybackHandlers';
import { useCompositionHandlers } from './useCompositionHandlers';
import { useExportHandlers } from './useExportHandlers';
import { useHitsoundClickHandler } from './useHitsoundClickHandler';
import { useTimelineRightClickDrag } from './useTimelineRightClickDrag';
import { useEditorClickHandler } from './useEditorClickHandler';
import { useEditorMouseHandlers } from './useEditorMouseHandlers';
import { useEditorCanvasMiscHandlers } from './useEditorCanvasMiscHandlers';

import { snapToNearestBeat as snapToNearestBeatHelper } from "../../core/systems/editor/timing/timingHelpers";
import { getKeyBounds as getKeyBoundsHelper } from "../../core/systems/keyboard/keyboardLayoutHelpers";
import { visibleDifficultyObjects } from "../../core/systems/editor/compose/layerHelpers";
import { composeVisualTime, selectableComposeNotes } from "../../core/systems/editor/compose/composeClock";
import { editorHoverAt } from "./editorHover";
import type { Point } from '../../constants/ui/editorElements';
import type { SessionUser } from "../../core/services/auth";
import type { NavigateTo } from "../navigation/useNavigation";
import type { EditorRef } from "../../core/systems/editor/editorState";
import type { SnapToBeat } from "../../core/systems/editor/notes/noteCompositionHelpers";
import type { StarRatings } from "../../core/systems/editor/setup/difficultySortHelpers";
import type { EditorDoc } from './useEditorDocument';
import type { EditorAudio } from './useEditorAudio';
import type { EditorSetup } from './useSetupMode';
import type { ComposeState } from './useComposeState';
import type { EditorCanvasUI } from './useEditorCanvasUI';
import type { EditorLayers } from './useEditorLayers';
import type { EditorDialogsState } from './useEditorDialogs';
import type { DifficultyManagement } from './useDifficultyManagement';

// What MapEditor passes to the event handlers alongside the hook bundles
interface EditorEventEnv {
  canvasRef: { current: HTMLCanvasElement | null };
  user: SessionUser | null | undefined;
  onNavigate: NavigateTo | null | undefined;
  starRatings: StarRatings;
  showTestGameplay: boolean;
  handleTestGameplay: () => void;
  openHtmlInput: (field: string) => void;
  // The imported file is untrusted JSON, and the handler checks it
  handleImportDifficulty: (importedData: unknown) => void;
}

export interface EditorEventProps {
  editorRef: EditorRef;
  doc: EditorDoc;
  audio: EditorAudio;
  setup: EditorSetup;
  compose: ComposeState;
  ui: EditorCanvasUI;
  layers: EditorLayers;
  dialogs: EditorDialogsState;
  difficulty: DifficultyManagement;
  env: EditorEventEnv;
}

// The bundles flattened out, the way the per-area hooks read them
type FlatEventState = EditorDoc & EditorAudio & EditorSetup & ComposeState & EditorCanvasUI & EditorLayers & EditorEventEnv & {
  editorRef: EditorRef;
  snapToNearestBeat: SnapToBeat;
};

export const useEditorEventHandlers = (props: EditorEventProps) => {
  // The click, mouse and misc hooks unpack their own bundles from `props`, the rest read `s`
  const { editorRef, doc, audio, setup, compose, ui, layers, env } = props;
  // snapToNearestBeat gets set just below
  const s = { ...doc, ...audio, ...setup, ...compose, ...ui, ...layers, ...env, editorRef } as FlatEventState;
  const {
    mapData, timingPoints, setHoveredElement, audioState, setupMode, snapInterval,
    selectedNotes, editorHitsound, activeTab, timingPointsScrollOffset, hiddenLayerIds,
    layersPanelCollapsed, isUploading, isEditMode, setMapData
  } = s;

  const snapToNearestBeat: SnapToBeat = useCallback((time, timing) => {
    return snapToNearestBeatHelper(time, timing, snapInterval);
  }, [snapInterval]);
  s.snapToNearestBeat = snapToNearestBeat;

  const getKeyBounds = useCallback((key: string) => {
    const diff = mapData.difficulties[mapData.currentDifficulty];
    return getKeyBoundsHelper(
      key, diff?.customKeysEnabled || false, diff?.numberRowEnabled || false, diff?.spacebarEnabled || false);
  }, [mapData.difficulties, mapData.currentDifficulty]);

  const findSelectableNotesAtKey = useCallback((key: string) => {
    if (!mapData.difficulties || !mapData.currentDifficulty) return [];
    const difficulty = mapData.difficulties[mapData.currentDifficulty];
    // You can't click notes on hidden layers
    const composedNotes = visibleDifficultyObjects(difficulty, 'composedNotes', hiddenLayerIds);
    // On the same clock the notes are drawn on
    const currentTime = composeVisualTime(audioManager.getCurrentTime());

    // Display key -> physical key, which is how notes are stored
    const currentLayoutKey = settingsManager.get('keyboard.layout');
    const physicalKey = mapLayoutToPhysicalKey(key.toLowerCase(), currentLayoutKey);

    const approachTime = settingsManager.get('visual.approachRate');
    return selectableComposeNotes(composedNotes.filter(n => n.key === physicalKey.toLowerCase()), currentTime, approachTime);
  }, [mapData.difficulties, mapData.currentDifficulty, hiddenLayerIds]);

  const timingHandlers = useTimingHandlers(s);
  const mediaHandlers = useMediaHandlers({ ...s, updateAudioTiming: timingHandlers.updateAudioTiming });
  const playbackHandlers = usePlaybackHandlers(s);
  const compositionHandlers = useCompositionHandlers({
    ...s, inputHitsoundsEnabled: audioState.inputHitsoundsEnabled
  });
  const keyboardHandlers = useKeyboardHandlers({
    ...s, saveComposedNote: compositionHandlers.saveComposedNote, stopPreview: timingHandlers.stopPreview
  });
  const exportHandlers = useExportHandlers(s);

  // Kept here because handleClick needs it
  const [mouseCoords, setMouseCoords] = useState<Point | null>(null);

  const rightClickDrag = useTimelineRightClickDrag(s);
  const hitsoundClickHandler = useHitsoundClickHandler(s);

  const hoveredElement = useMemo(() => editorHoverAt(mouseCoords, {
    activeTab, setupMode, mapData, audioState, timingPoints, timingPointsScrollOffset,
    editorHitsound, isUploading, isEditMode, getKeyBounds, selectedNotes, layersPanelCollapsed,
  }), [mouseCoords, activeTab, setupMode, mapData, audioState, timingPoints, timingPointsScrollOffset,
      editorHitsound, isUploading, isEditMode, getKeyBounds, selectedNotes, layersPanelCollapsed]);

  useEffect(() => {
    setHoveredElement(hoveredElement);
  }, [hoveredElement, setHoveredElement]);

  const handleClick = useEditorClickHandler(props, {
    setMapData, timingHandlers, mediaHandlers, playbackHandlers,
    compositionHandlers, exportHandlers, hitsoundClickHandler,
  });

  const { handleMouseMove, handleMouseDown, handleMouseUp } = useEditorMouseHandlers(props, {
    setMouseCoords, setMapData, getKeyBounds, findSelectableNotesAtKey,
    timingHandlers, playbackHandlers, rightClickDrag,
  });

  const {
    handleContextMenu, handleDoubleClick, handleDragOver, handleDrop, handleWheel,
  } = useEditorCanvasMiscHandlers(props);

  return {
    handleMouseMove, handleClick, handleContextMenu, handleDoubleClick, handleMouseDown,
    handleKeyDown: keyboardHandlers.handleKeyDown,
    handleKeyUp: keyboardHandlers.handleKeyUp, handleDragOver, handleDrop, handleMouseUp,
    pressedKeys: keyboardHandlers.pressedKeys,
    keyPressAnimations: keyboardHandlers.keyPressAnimations,
    handleCreateTypingSection: compositionHandlers.handleCreateTypingSection,
    handlePrevBeat: timingHandlers.handlePrevBeat,
    handleNextBeat: timingHandlers.handleNextBeat,
    handlePrevBar: timingHandlers.handlePrevBar,
    handleNextBar: timingHandlers.handleNextBar, stopPreview: timingHandlers.stopPreview,
    handleWheel
  };
};
