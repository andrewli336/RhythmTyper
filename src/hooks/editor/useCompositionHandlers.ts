// The editor's composition hook: compose mode, saving notes, and typing sections

import { useCallback } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import * as noteCompositionHelpers from "../../core/systems/editor/notes/noteCompositionHelpers";
import * as typingSectionCreationHelpers from "../../core/systems/editor/notes/typingSectionCreationHelpers";
import { findActiveTimingPoint } from "../../core/systems/editor/timing/timingHelpers";
import { DEFAULT_LAYER_ID } from "../../core/systems/editor/compose/layerHelpers";
import { startRecording, finishRecording } from "../../core/systems/editor/compose/typingDraft";
import type { NoteType } from "../../../shared/types";
import type { ComposeModeId } from "../../core/systems/editor/compose/composeMode";
import type { ComposeCompositionHandlers } from "../../core/systems/editor/compose/composeClickHandler";
import type { TypingDraft } from "../../core/systems/editor/compose/typingDraft";
import type { EditorAudioState, EditorMapData, SetMapData, StateSetter } from "../../core/systems/editor/editorDocument";
import type { SnapToBeat } from "../../core/systems/editor/notes/noteCompositionHelpers";
import type { SetupMode } from "../../core/systems/editor/setup/setupTabLayout";
import type { NoteHitsound, TimingPoint } from "../../types/notes";

interface CompositionHandlersOptions {
  audioState: Pick<EditorAudioState, 'isPlaying'>;
  mapData: EditorMapData;
  timingPoints: readonly TimingPoint[] | null | undefined;
  defaultHitsound: NoteHitsound | null | undefined;
  inputHitsoundsEnabled?: boolean;
  showTestGameplay?: boolean;
  typingDraft: TypingDraft;
  setTypingDraft: StateSetter<TypingDraft>;
  activeLayerId?: string;
  setMapData: SetMapData;
  setComposeMode: (mode: ComposeModeId) => void;
  setAudioState: StateSetter<EditorAudioState>;
  setSetupMode: (mode: SetupMode) => void;
  snapToNearestBeat: SnapToBeat;
}

export const useCompositionHandlers = ({
  audioState, mapData, timingPoints, defaultHitsound, inputHitsoundsEnabled,
  showTestGameplay, typingDraft, setTypingDraft, activeLayerId = DEFAULT_LAYER_ID,
  setMapData, setComposeMode, setAudioState, setSetupMode, snapToNearestBeat
}: CompositionHandlersOptions) => {
  const handleComposeModeChange = useCallback((mode: ComposeModeId) => {
    audioManager.playButtonsound();
    setComposeMode(mode);
  }, [setComposeMode]);

  const saveComposedNote = useCallback((key: string, startTime: number, endTime: number | null | undefined, noteType: NoteType) => {
    noteCompositionHelpers.saveNoteToData({
      key, startTime, endTime, noteType, showTestGameplay, mapData, snapToNearestBeat,
      defaultHitsound, inputHitsoundsEnabled, setMapData, activeLayerId
    });
  }, [showTestGameplay, mapData, snapToNearestBeat, defaultHitsound, inputHitsoundsEnabled, setMapData, activeLayerId]);

  const handleStartTypingSection = useCallback(() => {
    const currentTime = audioManager.getCurrentTime();
    const timing = findActiveTimingPoint(timingPoints, currentTime);
    if (!timing) return;

    setTypingDraft(startRecording(snapToNearestBeat(currentTime, timing)));
  }, [setTypingDraft, timingPoints, snapToNearestBeat]);

  const handleEndTypingSection = useCallback(() => {
    if (typingDraft?.step !== 'recording') return;

    const currentTime = audioManager.getCurrentTime();
    const timing = findActiveTimingPoint(timingPoints, currentTime);
    if (!timing) return;

    const snappedEndTime = snapToNearestBeat(currentTime, timing);

    if (!(snappedEndTime > typingDraft.start)) return;

    if (audioState.isPlaying) {
      audioManager.pause();
      setAudioState(prev => ({
        ...prev, isPlaying: false, isPaused: true
      }));
    }

    setTypingDraft(finishRecording(typingDraft, snappedEndTime));
  }, [typingDraft, audioState.isPlaying, setTypingDraft, setAudioState, timingPoints, snapToNearestBeat]);

  const handleTypingSectionToggle = useCallback(() => {
    if (typingDraft?.step === 'recording') handleEndTypingSection();
    else if (!typingDraft) handleStartTypingSection();
  }, [typingDraft, handleStartTypingSection, handleEndTypingSection]);

  const handleCreateTypingSection = useCallback(() => {
    const done = typingSectionCreationHelpers.processTypingSectionCreation(
      typingDraft, mapData, setMapData, activeLayerId);
    if (done) setTypingDraft(null);
  }, [typingDraft, mapData, setMapData, setTypingDraft, activeLayerId]);

  const handleSetupModeChange = useCallback((mode: SetupMode) => {
    audioManager.playButtonsound();
    setSetupMode(mode);
  }, [setSetupMode]);

  const handlers = {
    saveComposedNote, handleComposeModeChange, handleTypingSectionToggle, handleCreateTypingSection,
    handleSetupModeChange
  };
  return handlers satisfies ComposeCompositionHandlers;
};

export type CompositionHandlers = ReturnType<typeof useCompositionHandlers>;
