import { useEffect, useRef } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import { editorAudio } from "../../core/systems/editor/editorFiles";
import { SNAP_INTERVALS } from "../../constants/uiConstants";
import { TIMELINE_ZOOM_STEP, zoomTimeline } from "../../core/systems/editor/chrome/chromeClickHandler";
import { getSortedDifficultyIds } from "../../core/systems/editor/setup/difficultySortHelpers";
import type { StarRatings } from "../../core/systems/editor/setup/difficultySortHelpers";
import { nextAvailableTab } from "../../core/systems/editor/chrome/editorChrome";
import type { SettingsCategories } from '../useSetting';
import type { EditorDoc } from './useEditorDocument';
import type { EditorAudio } from './useEditorAudio';
import type { ComposeState } from './useComposeState';
import type { EditorCanvasUI } from './useEditorCanvasUI';
import type { EditorDialogsState } from './useEditorDialogs';
import type { HtmlInputDialog } from './useHtmlInputDialog';
import type { KeyboardHandlers } from './useKeyboardHandlers';
import type { TimingHandlers } from './useTimingHandlers';
import type { EditorSetup } from './useSetupMode';

interface EditorShortcutsOptions {
  doc: Pick<EditorDoc, 'mapData' | 'inputFocus' | 'handleUndo' | 'handleRedo' | 'timingPoints'>;
  setup: Pick<EditorSetup, 'setupMode'>;
  audio: Pick<EditorAudio, 'audioState' | 'setAudioState'>;
  compose: Pick<ComposeState, 'snapInterval' | 'setSnapInterval' | 'showTypingInput' | 'setTimelineZoom'>;
  ui: Pick<EditorCanvasUI, 'activeTab' | 'setActiveTab' | 'selectedTimingPointIndex' |
    'setSelectedTimingPointIndex' | 'setSelectedTimingPointIndices'>;
  dialogs: Pick<EditorDialogsState, 'nameDialog'>;
  htmlInput: Pick<HtmlInputDialog, 'htmlInputField'>;
  handlers: Pick<KeyboardHandlers, 'handleKeyDown' | 'handleKeyUp'> &
    Pick<TimingHandlers, 'handlePrevBeat' | 'handleNextBeat' | 'handlePrevBar' | 'handleNextBar' | 'stopPreview'>;
  env: {
    settings: SettingsCategories<'keybinds'>;
    showTestGameplay: boolean;
    switchDifficulty: (difficultyId: string) => void;
    starRatings: StarRatings;
  };
}

// The editor's keyboard shortcuts, passing note input keys on to handleKeyDown/handleKeyUp
export function useEditorShortcuts({ doc, setup, audio, compose, ui, dialogs, htmlInput, handlers, env }: EditorShortcutsOptions) {
  const { mapData, inputFocus, handleUndo, handleRedo, timingPoints } = doc;
  const songFile = editorAudio(mapData).audioFile;
  const { setupMode } = setup;
  const { audioState, setAudioState } = audio;
  const { snapInterval, setSnapInterval, showTypingInput, setTimelineZoom } = compose;
  const {
    activeTab, setActiveTab,
    selectedTimingPointIndex, setSelectedTimingPointIndex, setSelectedTimingPointIndices,
  } = ui;
  const { nameDialog } = dialogs;
  const { htmlInputField } = htmlInput;
  const {
    handleKeyDown, handleKeyUp,
    handlePrevBeat, handleNextBeat, handlePrevBar, handleNextBar, stopPreview,
  } = handlers;
  const { settings, showTestGameplay, switchDifficulty, starRatings } = env;
  // Refs, so the listeners always call the latest undo/redo
  const handleUndoRef = useRef(handleUndo);
  const handleRedoRef = useRef(handleRedo);

  useEffect(() => {
    handleUndoRef.current = handleUndo;
    handleRedoRef.current = handleRedo;
  }, [handleUndo, handleRedo]);

  useEffect(() => {
    // The same order as the difficulty dropdown
    const cycleDifficulty = (direction: number) => {
      const ids = getSortedDifficultyIds(mapData.difficulties, starRatings);
      if (ids.length <= 1) return;
      const currentIndex = ids.indexOf(mapData.currentDifficulty);
      const nextId = ids[(currentIndex + direction + ids.length) % ids.length];
      switchDifficulty(nextId!);
    };

    // Shift+1 to Shift+8 sets the snap divisor
    // Returns whether it handled the key, because Shift+9 and Shift+0 must pass through
    const trySnapDigit = (event: KeyboardEvent) => {
      if (!event.shiftKey || !event.code.startsWith('Digit')) return false;
      const num = parseInt(event.code.charAt(5));
      if (num < 1 || num > 8) return false;
      event.preventDefault();
      setSnapInterval(num);
      audioManager.playButtonsound();
      return true;
    };

    // It doesn't wrap around at the ends
    const stepSnapDivisor = (direction: number) => {
      const currentIndex = SNAP_INTERVALS.findIndex(interval => interval.divisor === snapInterval);
      if (currentIndex === -1) return;
      const newIndex = currentIndex + direction;
      if (newIndex < 0 || newIndex >= SNAP_INTERVALS.length) return;
      setSnapInterval(SNAP_INTERVALS[newIndex]!.divisor);
      audioManager.playButtonsound();
    };

    const seekBeat = (event: KeyboardEvent) => {
      event.preventDefault();
      if (!songFile) return;
      if (event.code === 'ArrowLeft') {
        handlePrevBeat();
      } else {
        handleNextBeat();
      }
    };

    const seekBar = (event: KeyboardEvent) => {
      event.preventDefault();
      if (!songFile) return;
      if (event.code === 'BracketLeft') {
        handlePrevBar();
      } else {
        handleNextBar();
      }
    };

    const togglePlayPause = () => {
      if (!songFile) return;
      // The live state from audioManager, not React state that might be out of date
      const currentState = audioManager.getPlaybackState();
      if (currentState.isPlaying) {
        audioManager.pause();
        setAudioState(prev => ({ ...prev, isPlaying: false, isPaused: true }));
      } else {
        stopPreview();
        void audioManager.play();
        setAudioState(prev => ({ ...prev, isPlaying: true, isPaused: false }));
      }
    };

    // Tab / Shift+Tab go to the next / previous tab, in the order they're drawn, wrapping around
    const cycleTab = (direction: number) => {
      const next = nextAvailableTab(activeTab, direction, { setupMode, hasAudioFile: !!songFile });
      if (next === activeTab) return;
      setActiveTab(next);
      audioManager.playButtonsound();
    };

    const isEscapeKey = (event: KeyboardEvent) => event.key === settings.keybinds.escape;

    const stopAudioIfPlaying = () => {
      if (audioState.isPlaying) {
        audioManager.stop();
      }
    };

    const handleComposeTabKeys = (event: KeyboardEvent) => {
      if (trySnapDigit(event)) return;

      if ((event.code === 'ArrowLeft' || event.code === 'ArrowRight') && event.shiftKey) {
        event.preventDefault();
        stepSnapDivisor(event.code === 'ArrowLeft' ? -1 : 1);
        return;
      }

      if ((event.code === 'ArrowLeft' || event.code === 'ArrowRight') && !event.shiftKey) {
        seekBeat(event);
        return;
      }

      // Only without Shift, since Shift+Bracket ({/}) is note mirroring and handleKeyDown handles that
      if ((event.code === 'BracketLeft' || event.code === 'BracketRight') && !event.shiftKey) {
        seekBar(event);
        return;
      }

      if (event.code === 'Space') {
        const currentDiff = mapData.difficulties[mapData.currentDifficulty];
        if (event.shiftKey && currentDiff?.customKeysEnabled && currentDiff?.spacebarEnabled) {
          event.preventDefault();
          handleKeyDown(event);
          return;
        }
        event.preventDefault();
        togglePlayPause();
        return;
      }

      if (isEscapeKey(event)) {
        event.preventDefault();
        stopAudioIfPlaying();
        return;
      }

      handleKeyDown(event);
    };

    const handleOtherTabKeys = (event: KeyboardEvent) => {
      if (trySnapDigit(event)) return;

      // Cmd/Ctrl+A on the Timing tab selects every timing point, and the one being edited stays
      if (activeTab === 'timing' && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        const count = timingPoints?.length || 0;
        if (!count) return;
        setSelectedTimingPointIndices(new Set(Array.from({ length: count }, (_, i) => i)));
        if (selectedTimingPointIndex == null) setSelectedTimingPointIndex(0);
        return;
      }

      switch (event.code) {
        case 'Space':
          event.preventDefault();
          togglePlayPause();
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
          if (event.shiftKey && activeTab === 'timing') {
            event.preventDefault();
            stepSnapDivisor(event.code === 'ArrowLeft' ? -1 : 1);
            return;
          }
          seekBeat(event);
          break;
        case 'BracketLeft':
        case 'BracketRight':
          if (event.shiftKey) break;
          seekBar(event);
          break;
        default:
          if (isEscapeKey(event)) {
            event.preventDefault();
            stopAudioIfPlaying();
            if (activeTab === 'timing') setSelectedTimingPointIndex(null);
          }
          break;
      }
    };

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (inputFocus) {
        handleKeyDown(event);
        return;
      }

      if (showTypingInput || nameDialog || htmlInputField) return;

      if (showTestGameplay) {
        event.stopPropagation();
        event.preventDefault();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          handleRedoRef.current();
        } else {
          handleUndoRef.current();
        }
        return;
      }

      // Plain Tab only (Ctrl+Tab is the browser's), and holding it doesn't spin through tabs
      if (event.code === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        if (!event.repeat) cycleTab(event.shiftKey ? -1 : 1);
        return;
      }

      // Cmd/Ctrl+= / - zooms the timeline (instead of the browser's page zoom), the same as
      // its zoom buttons, which you can only use when there's a song
      const zoomIn = event.code === 'Equal' || event.code === 'NumpadAdd';
      const zoomOut = event.code === 'Minus' || event.code === 'NumpadSubtract';
      if ((event.metaKey || event.ctrlKey) && !event.altKey && (zoomIn || zoomOut)) {
        event.preventDefault();
        if (songFile) zoomTimeline(setTimelineZoom, zoomIn ? TIMELINE_ZOOM_STEP : 1 / TIMELINE_ZOOM_STEP);
        return;
      }

      // Alt+Up/Down cycles difficulties, silently because the click paths play their own sound
      if (event.altKey && !event.metaKey && !event.ctrlKey &&
          (event.code === 'ArrowUp' || event.code === 'ArrowDown')) {
        event.preventDefault();
        cycleDifficulty(event.code === 'ArrowDown' ? 1 : -1);
        return;
      }

      if (activeTab === 'compose') {
        handleComposeTabKeys(event);
      } else {
        handleOtherTabKeys(event);
      }
    };

    const handleGlobalKeyUp = (event: KeyboardEvent) => {
      if (inputFocus || htmlInputField) return;
      if (activeTab === 'compose') handleKeyUp(event);
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    window.addEventListener('keyup', handleGlobalKeyUp);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      window.removeEventListener('keyup', handleGlobalKeyUp);
    };
  }, [
    inputFocus,
    activeTab,
    setActiveTab,
    setTimelineZoom,
    songFile,
    setupMode,
    mapData.difficulties,
    mapData.currentDifficulty,
    audioState.isPlaying,
    setAudioState,
    snapInterval,
    setSnapInterval,
    handleKeyDown,
    handleKeyUp,
    handlePrevBeat,
    handleNextBeat,
    handlePrevBar,
    handleNextBar,
    stopPreview,
    showTypingInput,
    nameDialog,
    showTestGameplay,
    htmlInputField,
    settings.keybinds.escape,
    setSelectedTimingPointIndex,
    selectedTimingPointIndex,
    setSelectedTimingPointIndices,
    timingPoints,
    switchDifficulty,
    starRatings
    // handleUndo/handleRedo are read through refs
  ]);
}
