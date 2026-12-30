// The editor's keyboard hook: key presses and releases on the compose tab, input
// fields, creating notes, and shortcuts

import { useCallback, useRef, useState } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import { useSettingsCategories } from '../useSetting';
import settingsManager from "../../core/managers/settingsManager";
import { mapLayoutToPhysicalKey } from '../../core/systems/keyboard/keyboardLayouts';
import { handleInputFieldKey, applyInputFieldValue, applyInputFieldUpdates } from "../../core/systems/editor/chrome/inputFieldHelpers";
import * as keyStateHelpers from "../../core/systems/editor/compose/keyStateHelpers";
import { findActiveTimingPoint } from "../../core/systems/editor/timing/timingHelpers";
import { useSelectionEditing } from './useSelectionEditing';
import { composeNoteType } from "../../core/systems/editor/compose/composeMode";
import { createPlacementAdvance, nextSnapAfter } from "../../core/systems/editor/compose/placementAdvance";
import { isPointNote } from "../../../shared/noteKinds";
import { addBurst, adjustBurstCount, createBurst, defaultBurstCount, updateBursts } from "../../core/systems/editor/notes/burstEditing";
import { patchOpenDifficulty } from './patchOpenDifficulty';
import type { NoteType } from "../../../shared/types";
import type { EditorTabId } from "../../core/systems/editor/chrome/editorChrome";
import type { ComposeModeId } from "../../core/systems/editor/compose/composeMode";
import type { EditorKeyState } from "../../core/systems/editor/compose/keyStateHelpers";
import type { KeyPressAnimation } from "../../core/systems/gameplay/inputKeys";
import type { InputValues } from "../../core/systems/editor/setup/hitsoundDownloadHelpers";
import type { StateSetter } from "../../core/systems/editor/editorDocument";
import type { SelectionEditingOptions } from "./useSelectionEditing";

interface KeyboardHandlersOptions extends SelectionEditingOptions {
  activeTab: EditorTabId;
  inputFocus: string | null;
  inputValues: InputValues;
  composeMode: ComposeModeId;
  showTestGameplay: boolean;
  showTypingInput: boolean;
  setInputFocus: (field: string | null) => void;
  setInputValues: StateSetter<InputValues>;
  saveComposedNote: (key: string, startTime: number, endTime: number | null | undefined, noteType: NoteType) => void;
  handleTestGameplay: () => void;
  stopPreview: () => void;
}

// = / - change a selected burst's count by one, and + / _ (with Shift) change it by ten
const BURST_COUNT_KEYS: Record<string, number | undefined> = { '=': 1, '-': -1, '+': 10, '_': -10 };

export const useKeyboardHandlers = ({
  activeTab, inputFocus, inputValues, audioState, mapData, timingPoints, snapInterval,
  composeMode, defaultHitsound, selectedNotes, selectedTypingSections, showTestGameplay,
  showTypingInput, activeLayerId, hiddenLayerIds, setInputFocus, setInputValues,
  setMapData, setSelectedNotes, setSelectedTypingSections, saveComposedNote,
  snapToNearestBeat, handleTestGameplay, stopPreview
}: KeyboardHandlersOptions) => {
  const settings = useSettingsCategories('visual');
  // A ref, not state, because a key release saves a note from it
  // Saving inside a state updater would be unsafe, since React might run the updater twice
  const keyStatesRef = useRef<Record<string, EditorKeyState>>({});
  // Keys that placed a note while paused, for "Advance after placing"
  const [placementAdvance] = useState(createPlacementAdvance);
  const [pressedKeys, setPressedKeys] = useState<Set<string>>(new Set());
  const [keyPressAnimations, setKeyPressAnimations] = useState<Record<string, KeyPressAnimation>>({});

  const {
    copySelectionToClipboard, deleteSelection, pasteClipboard, selectAll,
    mirrorSelection, reverseSelection, randomizeSelection, moveSelection,
  } = useSelectionEditing({
    audioState, mapData, timingPoints, snapInterval, defaultHitsound,
    selectedNotes, selectedTypingSections, activeLayerId, hiddenLayerIds,
    setMapData, setSelectedNotes, setSelectedTypingSections,
    snapToNearestBeat,
  });

  const deactivateKey = useCallback((key: string) => {
    if (keyStateHelpers.shouldBlockKeyDeactivation(showTestGameplay)) return;

    const normalizedKey = key.toLowerCase();
    const currentTime = audioManager.getCurrentTime() || 0;

    const currentState = keyStatesRef.current[normalizedKey];
    if (keyStateHelpers.canDeactivateKey(currentState)) {
      // Hold mode saves on release (tap and catch save on keydown)
      const difficulty = mapData.difficulties?.[mapData.currentDifficulty];
      let release = !!difficulty;

      if (difficulty && (composeMode === "hold" || composeMode === "burst")) {
        // The timing starts from the key press and ends at the release
        const startTiming = findActiveTimingPoint(timingPoints, currentState!.startTime);
        const endTiming = findActiveTimingPoint(timingPoints, currentTime);
        if (startTiming && endTiming) {
          const note = keyStateHelpers.calculateHoldModeNote(currentState!, currentTime, startTiming, endTiming, snapInterval);
          if (composeMode === "hold") {
            saveComposedNote(normalizedKey, note.startTime, note.endTime, note.type);
          } else if (note.type === 'hold' && !showTestGameplay) {
            // Placed like a hold, and keys held together over the same span make one burst
            const burst = createBurst({
              key: normalizedKey, startTime: note.startTime, endTime: note.endTime,
              count: defaultBurstCount(note.startTime, note.endTime, startTiming.bpm), layer: activeLayerId,
            });
            setMapData(patchOpenDifficulty(diff => ({ bursts: addBurst(diff.bursts || [], burst) })));
          }
        } else {
          release = false;
        }
      }

      if (release) {
        keyStatesRef.current = keyStateHelpers.deactivateKeyState(keyStatesRef.current, normalizedKey);
      }
    }

    setPressedKeys(prev => keyStateHelpers.removeFromPressedKeys(prev, normalizedKey));

    // The last key of a note (or chord) placed while paused moves one snap on
    const placedAt = placementAdvance.released(normalizedKey);
    if (placedAt !== null && !audioManager.isPlaying) {
      const next = nextSnapAfter(placedAt, timingPoints, snapInterval, audioState.duration);
      if (next !== null) audioManager.seekTo(next);
    }

    if (settings.visual.keyPressAnimation && keyPressAnimations[normalizedKey]) {
      setKeyPressAnimations(prev => keyStateHelpers.updateKeyPressAnimations(
        prev, normalizedKey, keyStateHelpers.createKeyReleaseAnimation(prev[normalizedKey])
      ));
    }
  }, [snapInterval, saveComposedNote, composeMode, mapData.currentDifficulty, mapData.difficulties, showTestGameplay, keyPressAnimations, settings.visual.keyPressAnimation, timingPoints, activeLayerId, setMapData, audioState.duration, placementAdvance]);

  const openDifficulty = mapData.difficulties?.[mapData.currentDifficulty];
  const customKeysEnabled = openDifficulty?.customKeysEnabled;
  const numberRowEnabled = openDifficulty?.numberRowEnabled;
  const spacebarEnabled = openDifficulty?.spacebarEnabled;

  const activateKey = useCallback((key: string) => {
    if (keyStateHelpers.shouldBlockKeyActivation(activeTab, showTestGameplay, showTypingInput)) return;

    const normalizedKey = key.toLowerCase();
    if (!keyStateHelpers.isKeySupported(normalizedKey, customKeysEnabled, numberRowEnabled, spacebarEnabled)) return;

    const currentTime = audioManager.getCurrentTime() || 0;

    const currentState = keyStatesRef.current[normalizedKey];
    // An active key ignores another activation from either input method (key repeat)
    if (!currentState?.isActive) {
      const newState = keyStateHelpers.createActivatedKeyState(currentTime);
      keyStatesRef.current = keyStateHelpers.activateKeyState(keyStatesRef.current, normalizedKey, newState);
    }

    setPressedKeys(prev => keyStateHelpers.addToPressedKeys(prev, normalizedKey));

    if (settings.visual.keyPressAnimation) {
      setKeyPressAnimations(prev => keyStateHelpers.updateKeyPressAnimations(
        prev, normalizedKey, keyStateHelpers.createKeyPressAnimation()
      ));
    }

    // Point notes are placed on the press, but a hold waits for the release
    const noteType = composeNoteType(composeMode);
    if (noteType && isPointNote({ type: noteType })) {
      const difficulty = mapData.difficulties?.[mapData.currentDifficulty];
      if (difficulty) {
        const timing = findActiveTimingPoint(timingPoints, currentTime);
        if (!timing) return;
        const snappedTime = snapToNearestBeat(currentTime, timing);
        saveComposedNote(normalizedKey, snappedTime, snappedTime, noteType);
        // Advance after placing moves on when the key comes back up (deactivateKey)
        if (!audioManager.isPlaying && settingsManager.get('editor.advanceOnPlace')) {
          placementAdvance.placed(normalizedKey, snappedTime);
        }
      }
    }
  }, [activeTab, composeMode, showTypingInput, showTestGameplay, settings.visual.keyPressAnimation, customKeysEnabled, numberRowEnabled, spacebarEnabled, mapData.difficulties, mapData.currentDifficulty, timingPoints, snapToNearestBeat, saveComposedNote, placementAdvance]);

  // Maps the typed character to its physical QWERTY key using the selected layout, so
  // notes land in the same physical positions on any layout
  const getPhysicalKey = useCallback((event: KeyboardEvent) => {
    if (event.code === 'Space') return ' ';

    return mapLayoutToPhysicalKey(event.key.toLowerCase(), settingsManager.get('keyboard.layout'));
  }, []);

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (inputFocus) {
      const key = event.key === settingsManager.get('keybinds.escape') ? 'Escape' : event.key;
      const result = handleInputFieldKey(key, inputFocus, inputValues);

      if (result.handled) {
        if (result.action === 'submit') {
          const updates = applyInputFieldValue(inputFocus, result.value!);
          setMapData(prev => applyInputFieldUpdates(prev, updates));

          setInputFocus(null);
          setInputValues(prev => ({ ...prev, [inputFocus]: '' }));
        } else if (result.action === 'cancel') {
          event.preventDefault();
          setInputFocus(null);
          setInputValues(prev => ({ ...prev, [inputFocus]: '' }));
        } else if (result.action === 'backspace' || result.action === 'append') {
          setInputValues(prev => ({ ...prev, [inputFocus]: result.value! }));
        }
      }
      return;
    }

    // OS key repeat breaks live mapping in tap mode
    if (event.repeat) return;

    if (activeTab === 'compose') {
      if (event.key === 'Enter' && !showTypingInput) {
        event.preventDefault();
        stopPreview();
        handleTestGameplay();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        selectAll();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        copySelectionToClipboard();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'x') {
        event.preventDefault();
        copySelectionToClipboard();
        deleteSelection();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'v') {
        event.preventDefault();
        pasteClipboard();
        return;
      }

      const burstStep = BURST_COUNT_KEYS[event.key];
      const openBursts = mapData.difficulties?.[mapData.currentDifficulty]?.bursts;
      if (burstStep && openBursts?.some(b => selectedNotes.has(b.id))) {
        event.preventDefault();
        setMapData(patchOpenDifficulty(diff => {
          if (!diff.bursts) return null;
          const bursts = updateBursts(diff.bursts, selectedNotes, b => adjustBurstCount(b, burstStep));
          return bursts !== diff.bursts && { bursts };
        }));
        return;
      }

      if ((event.key === '{' || event.key === '}') && selectedNotes.size > 0) {
        event.preventDefault();
        mirrorSelection(event.key === '{' ? 'horizontal' : 'vertical');
        return;
      }

      if (event.key === '-' && selectedNotes.size > 1) {
        event.preventDefault();
        reverseSelection();
        return;
      }

      if (event.key === '`' && selectedNotes.size > 0) {
        event.preventDefault();
        randomizeSelection();
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedNotes.size > 0 || selectedTypingSections.size > 0) {
          deleteSelection();
          return;
        }
      }

      if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
          (selectedNotes.size > 0 || selectedTypingSections.size > 0)) {
        event.preventDefault();
        moveSelection(event.key === 'ArrowUp' ? 1 : -1, event.shiftKey);
        return;
      }

      activateKey(getPhysicalKey(event));
    }
  }, [
    inputFocus, inputValues, activeTab, showTypingInput, handleTestGameplay, stopPreview,
    selectedNotes, selectedTypingSections, mapData.difficulties, mapData.currentDifficulty,
    setInputFocus, setInputValues, setMapData,
    selectAll, copySelectionToClipboard, deleteSelection, pasteClipboard,
    mirrorSelection, reverseSelection, randomizeSelection,
    moveSelection, activateKey, getPhysicalKey
  ]);

  const handleKeyUp = useCallback((event: KeyboardEvent) => {
    if (activeTab === 'compose' && !showTypingInput && !showTestGameplay) {
      deactivateKey(getPhysicalKey(event));
    }
  }, [activeTab, showTypingInput, showTestGameplay, deactivateKey, getPhysicalKey]);

  return {
    handleKeyDown, handleKeyUp, pressedKeys, keyPressAnimations
  };
};

export type KeyboardHandlers = ReturnType<typeof useKeyboardHandlers>;
