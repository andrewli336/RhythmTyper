// What the compose tab's shortcuts do to the selection: copy, cut, paste, delete,
// select all, mirror, reverse, randomize, and nudging with the arrow keys

import { useCallback, useState } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import * as keyboardInputHelpers from "../../core/systems/editor/compose/keyboardInputHelpers";
import * as pasteHelpers from "../../core/systems/editor/notes/pasteOperationHelpers";
import { withFreshBlocks } from "../../core/systems/editor/notes/blockEditing";
import { findActiveTimingPoint } from "../../core/systems/editor/timing/timingHelpers";
import { mirrorSelectedNotes, getHorizontalMirrorMap, getVerticalMirrorMap, reverseSelectedNotes, randomizeSelectedNotes } from "../../core/systems/keyboard/noteMirrorHelpers";
import { visibleDifficultyObjects } from "../../core/systems/editor/compose/layerHelpers";
import { nudgeBursts } from "../../core/systems/editor/notes/burstEditing";
import { patchOpenDifficulty } from './patchOpenDifficulty';
import type { EditorAudioState, EditorMapData, Selection, SetMapData, SetSelection } from "../../core/systems/editor/editorDocument";
import type { NoteMovement, SectionMovement } from "../../core/systems/editor/compose/keyboardInputHelpers";
import type { SnapToBeat } from "../../core/systems/editor/notes/noteCompositionHelpers";
import type { EditorClipboard } from "../../core/systems/editor/notes/pasteOperationHelpers";
import type { NoteHitsound, TimingPoint } from "../../types/notes";

export interface SelectionEditingOptions {
  audioState: Pick<EditorAudioState, 'duration'>;
  mapData: EditorMapData;
  timingPoints: TimingPoint[];
  snapInterval: number;
  defaultHitsound: NoteHitsound | null | undefined;
  selectedNotes: Selection;
  selectedTypingSections: Selection;
  activeLayerId: string;
  hiddenLayerIds: ReadonlySet<string> | null | undefined;
  setMapData: SetMapData;
  setSelectedNotes: SetSelection;
  setSelectedTypingSections: SetSelection;
  snapToNearestBeat: SnapToBeat;
}

export const useSelectionEditing = ({
  audioState, mapData, timingPoints, snapInterval, defaultHitsound, selectedNotes,
  selectedTypingSections, activeLayerId, hiddenLayerIds, setMapData,
  setSelectedNotes, setSelectedTypingSections, snapToNearestBeat
}: SelectionEditingOptions) => {
  const [clipboard, setClipboard] = useState<EditorClipboard>({ notes: [], bursts: [], typingSections: [] });

  const updateCurrentDifficulty = useCallback(
    (patch: Parameters<typeof patchOpenDifficulty>[0]) => setMapData(patchOpenDifficulty(patch)),
    [setMapData]
  );

  const copySelectionToClipboard = useCallback(() => {
    if (selectedNotes.size === 0 && selectedTypingSections.size === 0) return;

    const currentDifficulty = mapData.difficulties[mapData.currentDifficulty];
    const composedNotes = currentDifficulty?.composedNotes || [];
    const typingSections = currentDifficulty?.typingSections || [];

    const notesToCopy = composedNotes.filter(note => selectedNotes.has(note.id));
    // A selected burst's id is in the note selection
    const burstsToCopy = (currentDifficulty?.bursts || []).filter(burst => selectedNotes.has(burst.id));
    const sectionsToCopy = typingSections.filter(section => selectedTypingSections.has(section.id));

    setClipboard({ notes: notesToCopy, bursts: burstsToCopy, typingSections: sectionsToCopy });

    const text = pasteHelpers.buildClipboardText(notesToCopy, sectionsToCopy);
    if (text.length > 0) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  }, [mapData, selectedNotes, selectedTypingSections]);

  const deleteSelection = useCallback(() => {
    if (selectedNotes.size === 0 && selectedTypingSections.size === 0) return;

    updateCurrentDifficulty(difficulty => pasteHelpers.removeSelectedFromDifficulty(difficulty, selectedNotes, selectedTypingSections));

    setSelectedNotes(new Set());
    setSelectedTypingSections(new Set());
  }, [selectedNotes, selectedTypingSections, updateCurrentDifficulty, setSelectedNotes, setSelectedTypingSections]);

  // Only the earliest item snaps to the grid, and the rest keep their offsets from it
  const pasteClipboard = useCallback(() => {
    const { notes: clipboardNotes, bursts: clipboardBursts, typingSections: clipboardSections } = clipboard;
    if (clipboardNotes.length === 0 && clipboardBursts.length === 0 && clipboardSections.length === 0) return;

    const currentTime = audioManager.getCurrentTime() || 0;
    const currentDifficulty = mapData.difficulties[mapData.currentDifficulty];
    const timing = findActiveTimingPoint(timingPoints, currentTime);
    if (!timing) return;
    const existingNotes = currentDifficulty?.composedNotes || [];
    const existingSections = currentDifficulty?.typingSections || [];

    const timeOffset = pasteHelpers.calculatePasteOffset(
      [...clipboardNotes, ...clipboardBursts], clipboardSections, currentTime, snapToNearestBeat, timing
    );

    const pastedNotes = withFreshBlocks(clipboardNotes.map(n =>
      pasteHelpers.cloneNoteWithOffset(n, timeOffset, activeLayerId, timingPoints, snapInterval)
    ));
    const pastedBursts = clipboardBursts.map(b =>
      pasteHelpers.cloneBurstWithOffset(b, timeOffset, activeLayerId, timingPoints, snapInterval)
    );
    const pastedSections = clipboardSections.map(s =>
      pasteHelpers.cloneTypingSectionWithOffset(s, timeOffset, activeLayerId)
    );

    const allSectionsForValidation = [...existingSections, ...pastedSections];
    const allNotesForValidation = [...existingNotes, ...pastedNotes];

    const notesValid = pasteHelpers.validatePastedNotes(
      pastedNotes, existingNotes, allSectionsForValidation, audioState.duration
    );
    const sectionsValid = pasteHelpers.validatePastedSections(
      pastedSections, existingSections, allNotesForValidation, audioState.duration
    );

    const burstsValid = pasteHelpers.validatePastedBursts(pastedBursts, audioState.duration);

    // It's all or nothing
    if (notesValid && burstsValid && sectionsValid) {
      updateCurrentDifficulty(diff => ({
        composedNotes: [...(diff.composedNotes || []), ...pastedNotes],
        ...(pastedBursts.length > 0 ? { bursts: [...(diff.bursts || []), ...pastedBursts].sort((a, b) => a.startTime - b.startTime) } : {}),
        typingSections: [...(diff.typingSections || []), ...pastedSections]
      }));

      if (pastedNotes.length > 0 || pastedBursts.length > 0) {
        setSelectedNotes(new Set([...pastedNotes.map(n => n.id), ...pastedBursts.map(b => b.id)]));
      }
      if (pastedSections.length > 0) {
        setSelectedTypingSections(new Set(pastedSections.map(s => s.id)));
      }
    }
  }, [clipboard, mapData, timingPoints, snapInterval, snapToNearestBeat, activeLayerId, audioState.duration, updateCurrentDifficulty, setSelectedNotes, setSelectedTypingSections]);

  // Hidden layers don't do anything: their objects are skipped
  const selectAll = useCallback(() => {
    const currentDifficulty = mapData.difficulties[mapData.currentDifficulty];
    const composedNotes = visibleDifficultyObjects(currentDifficulty, 'composedNotes', hiddenLayerIds);
    const typingSections = visibleDifficultyObjects(currentDifficulty, 'typingSections', hiddenLayerIds);
    // Bursts live beside the notes, but they're selected through selectedNotes too
    const bursts = visibleDifficultyObjects(currentDifficulty, 'bursts', hiddenLayerIds);

    if (composedNotes.length > 0 || bursts.length > 0) {
      setSelectedNotes(new Set([...composedNotes, ...bursts].map(note => note.id)));
    }
    if (typingSections.length > 0) {
      setSelectedTypingSections(new Set(typingSections.map(section => section.id)));
    }
  }, [mapData, hiddenLayerIds, setSelectedNotes, setSelectedTypingSections]);

  const mirrorSelection = useCallback((axis: 'horizontal' | 'vertical') => {
    const currentDifficulty = mapData.difficulties[mapData.currentDifficulty];
    const numberRowEnabled = currentDifficulty?.numberRowEnabled || false;
    const mirrorMap = axis === 'horizontal'
      ? getHorizontalMirrorMap()
      : getVerticalMirrorMap(numberRowEnabled);
    const composedNotes = currentDifficulty?.composedNotes || [];

    const mirroredNotes = mirrorSelectedNotes(selectedNotes, composedNotes, mirrorMap);
    if (!mirroredNotes) return;
    updateCurrentDifficulty(() => ({ composedNotes: mirroredNotes }));
  }, [mapData, selectedNotes, updateCurrentDifficulty]);

  const reverseSelection = useCallback(() => {
    const currentDifficulty = mapData.difficulties[mapData.currentDifficulty];
    const composedNotes = currentDifficulty?.composedNotes || [];

    const reversedNotes = reverseSelectedNotes(selectedNotes, composedNotes);
    if (!reversedNotes) return;
    updateCurrentDifficulty(() => ({ composedNotes: reversedNotes }));
  }, [mapData, selectedNotes, updateCurrentDifficulty]);

  const randomizeSelection = useCallback(() => {
    const currentDifficulty = mapData.difficulties[mapData.currentDifficulty];
    const composedNotes = currentDifficulty?.composedNotes || [];
    const numberRowEnabled = currentDifficulty?.numberRowEnabled || false;
    const spacebarEnabled = currentDifficulty?.spacebarEnabled || false;

    const randomizedNotes = randomizeSelectedNotes(selectedNotes, composedNotes, numberRowEnabled, spacebarEnabled);
    if (!randomizedNotes) return;
    updateCurrentDifficulty(() => ({ composedNotes: randomizedNotes }));
  }, [mapData, selectedNotes, updateCurrentDifficulty]);

  // Shift adjusts hold and section ends instead, and if either collection fails
  // validation nothing moves
  const moveSelection = useCallback((direction: number, isShiftHeld: boolean) => {
    const currentDifficulty = mapData.difficulties[mapData.currentDifficulty]!;
    const allNotes = currentDifficulty.composedNotes || [];
    const allSections = currentDifficulty.typingSections || [];
    const allBursts = currentDifficulty.bursts || [];
    // A burst's id is in selectedNotes too, but it moves separately below
    const movingNotes = allNotes.some(n => selectedNotes.has(n.id));
    const movingSections = selectedTypingSections.size > 0;
    const bothMoving = movingNotes && movingSections;

    let noteMovements: NoteMovement[] | null = null;
    if (movingNotes) {
      // When sections move too, only check the notes against the sections that stay put
      const sectionsForValidation = bothMoving
        ? allSections.filter(s => !selectedTypingSections.has(s.id))
        : allSections;

      const noteResult = keyboardInputHelpers.moveMultipleNotes({
        selectedNoteIds: selectedNotes,
        allNotes,
        typingSections: sectionsForValidation,
        audioStateDuration: audioState.duration,
        isShiftHeld,
        direction,
        timingPoints,
        snapInterval,
        defaultTiming: currentDifficulty.timingPoints?.[0]!,
        defaultHitsound,
      });
      if (!noteResult.valid) return;
      noteMovements = noteResult.movements;
    }

    let sectionMovements: SectionMovement[] | null = null;
    if (movingSections) {
      const notesForValidation = bothMoving
        ? allNotes.filter(n => !selectedNotes.has(n.id))
        : allNotes;

      const sectionResult = keyboardInputHelpers.moveMultipleTypingSections({
        selectedSectionIds: selectedTypingSections,
        allTypingSections: allSections,
        allNotes: notesForValidation,
        audioStateDuration: audioState.duration,
        isShiftHeld,
        direction,
        timingPoints,
        snapInterval,
        defaultTiming: currentDifficulty.timingPoints?.[0]!,
      });
      if (!sectionResult.valid) return;
      sectionMovements = sectionResult.movements;
    }

    const step = (time: number, dir: number) => keyboardInputHelpers.snapTimeToNextSubdivision(
      time, dir, timingPoints, snapInterval, currentDifficulty.timingPoints?.[0]!
    );
    const bursts = nudgeBursts(allBursts, selectedNotes, direction, isShiftHeld, step, audioState.duration);
    if (!bursts) return;
    if (!noteMovements && !sectionMovements && bursts === allBursts) return;

    updateCurrentDifficulty(difficulty => ({
      ...(bursts !== allBursts ? { bursts } : {}),
      ...(noteMovements ? { composedNotes: keyboardInputHelpers.applyNoteMovements(difficulty.composedNotes!, noteMovements) } : {}),
      ...(sectionMovements ? { typingSections: keyboardInputHelpers.applyTypingSectionMovements(difficulty.typingSections!, sectionMovements) } : {})
    }));
  }, [mapData, selectedNotes, selectedTypingSections, audioState.duration, timingPoints, snapInterval, defaultHitsound, updateCurrentDifficulty]);

  return {
    copySelectionToClipboard, deleteSelection, pasteClipboard, selectAll, mirrorSelection,
    reverseSelection, randomizeSelection, moveSelection
  };
};
