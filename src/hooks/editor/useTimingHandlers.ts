// The editor's timing hook: adjusting BPM and offset, timing points, beat navigation,
// the snap preview, and timeline clicks

import { useCallback, useState, useRef, useEffect } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import { editorAudio } from "../../core/systems/editor/editorFiles";
import { UI_ELEMENTS } from '../../constants/uiConstants';
import { isInsideElement } from "../../core/rendering/canvasUtility";
import {
  calculateBeatSeekTime, calculateBarSeekTime, getTimelineTimeAtCoords
} from "../../core/systems/editor/timeline/audioHelpers";
import {
  adjustBPMValue,
  adjustOffsetValue,
  createTimingPoint as createTimingPointHelper,
  addTimingPoint as addTimingPointHelper,
  deleteTimingPoint as deleteTimingPointHelper,
  snapAllNotesToBeat as snapAllNotesToBeatHelper,
  findActiveTimingPoint,
  retimeMapset
} from "../../core/systems/editor/timing/timingHelpers";
import * as snapPreviewHelpers from "../../core/systems/editor/timing/snapPreviewHelpers";
import { visibleDifficultyObjects } from "../../core/systems/editor/compose/layerHelpers";
import { patchOpenDifficulty } from './patchOpenDifficulty';
import type { Point } from '../../constants/ui/editorElements';
import type {
  EditorAudioState, EditorMapData, EditorMouseEvent, SetMapData, SetSelection, StateSetter
} from "../../core/systems/editor/editorDocument";
import type { SetupMode } from "../../core/systems/editor/setup/setupTabLayout";
import type { TimingGrid } from "../../core/systems/editor/timing/timingHelpers";
import type { TimingTabHandlers } from "../../core/systems/editor/timing/timingClickHandler";
import type { TimingPoint } from "../../types/notes";

interface TimingHandlersOptions {
  setupMode: SetupMode;
  audioState: Pick<EditorAudioState, 'metronomeEnabled' | 'isPlaying' | 'metronomeVolume' | 'duration'>;
  mapData: EditorMapData;
  timingPoints: TimingPoint[] | null | undefined;
  snapInterval: number;
  timelineZoom: number;
  hiddenLayerIds: ReadonlySet<string> | null | undefined;
  setSelectedNotes: SetSelection;
  setSelectedTypingSections: SetSelection;
  selectedTimingPointIndex: number | null;
  setSelectedTimingPointIndex: (index: number | null) => void;
  selectedTimingPointIndices: ReadonlySet<number> | null | undefined;
  setSelectedTimingPointIndices: StateSetter<Set<number>>;
  setMapData: SetMapData;
}

type PreviewInterval = ReturnType<typeof setInterval>;
type TimingTransform = (points: TimingPoint[]) => TimingPoint[];
// Where a seek lands, based on the playhead, the timing point it's in, and the end of the song
type SeekTarget = (currentTime: number, timing: TimingGrid, maxDuration: number) => number;

export const useTimingHandlers = ({
  setupMode, audioState, mapData, timingPoints, snapInterval, timelineZoom,
  hiddenLayerIds, setSelectedNotes, setSelectedTypingSections, selectedTimingPointIndex,
  setSelectedTimingPointIndex, selectedTimingPointIndices, setSelectedTimingPointIndices,
  setMapData
}: TimingHandlersOptions) => {
  const songFile = editorAudio(mapData).audioFile;

  const [previewInterval, setPreviewInterval] = useState<PreviewInterval | null>(null);

  const updateAudioTiming = useCallback((bpm: number, offset: number) => {
    if (timingPoints && timingPoints.length > 0) {
      audioManager.setTimingPoints(timingPoints);
    } else {
      audioManager.updateTiming(bpm, offset);
    }
  }, [timingPoints]);

  // We write only to the document, and the audio engine copies it
  const applyToTimingPoints = useCallback((transform: TimingTransform) => {
    setMapData(patchOpenDifficulty(diff => ({ timingPoints: transform(diff.timingPoints || []) })));
  }, [setMapData]);

  // Offset or BPM edits move the notes along with their timing points, as one undo step
  // This covers every difficulty with the same song and timing (retimeMapset)
  // Adding or deleting a point doesn't move any notes
  const retimeTimingPoints = useCallback((transform: TimingTransform) => {
    setMapData(prev => retimeMapset(prev, transform));
  }, [setMapData]);

  const restartMetronomeIfPlaying = useCallback(() => {
    if (audioState.metronomeEnabled && audioState.isPlaying) {
      audioManager.setMetronomeEnabled(false);
      setTimeout(() => audioManager.setMetronomeEnabled(true), 50);
    }
  }, [audioState.metronomeEnabled, audioState.isPlaying]);

  const getAdjustTargets = useCallback(() => {
    return selectedTimingPointIndices?.size ? selectedTimingPointIndices : new Set([selectedTimingPointIndex ?? 0]);
  }, [selectedTimingPointIndices, selectedTimingPointIndex]);

  // A relative change, so the differences between points survive when several are selected
  const adjustBPM = useCallback((delta: number, fine = false) => {
    if (setupMode === 'choice') return;
    audioManager.playButtonsound();
    const targets = getAdjustTargets();
    retimeTimingPoints(prev => prev.map((p, i) =>
      targets.has(i) ? { ...p, bpm: adjustBPMValue(p.bpm, delta, fine) } : p
    ));
    restartMetronomeIfPlaying();
  }, [setupMode, getAdjustTargets, retimeTimingPoints, restartMetronomeIfPlaying]);

  const adjustOffset = useCallback((delta: number, fine = false) => {
    if (setupMode === 'choice') return;
    audioManager.playButtonsound();
    const targets = getAdjustTargets();
    retimeTimingPoints(prev => prev.map((p, i) =>
      targets.has(i) ? { ...p, time: adjustOffsetValue(p.time * 1000, delta, fine) / 1000 } : p
    ));
    restartMetronomeIfPlaying();
  }, [setupMode, getAdjustTargets, retimeTimingPoints, restartMetronomeIfPlaying]);

  const addTimingPoint = useCallback(() => {
    if (setupMode === 'choice') return;

    audioManager.playButtonsound();

    const currentTime = audioManager.getCurrentTime();
    if (currentTime <= 0) {
      alert('Please start playing audio to add a timing point');
      return;
    }

    const currentDiff = mapData.difficulties[mapData.currentDifficulty]!;
    const activePoint = findActiveTimingPoint(currentDiff.timingPoints, currentTime);
    const inheritedBPM = activePoint?.bpm ?? currentDiff.timingPoints?.[0]?.bpm ?? 120;
    const newPoint = createTimingPointHelper(currentTime, inheritedBPM);

    applyToTimingPoints(prev => addTimingPointHelper(prev, newPoint));
    // The new point sorts in before the selected one when it's earlier, so keep the same point selected
    const selectedPoint = selectedTimingPointIndex !== null ? currentDiff.timingPoints?.[selectedTimingPointIndex] : undefined;
    if (selectedPoint && newPoint.time < selectedPoint.time) {
      setSelectedTimingPointIndex(selectedTimingPointIndex! + 1);
    }
    // The indices shift when the array changes
    setSelectedTimingPointIndices(new Set());
  }, [mapData.difficulties, mapData.currentDifficulty, applyToTimingPoints, setupMode, selectedTimingPointIndex, setSelectedTimingPointIndex, setSelectedTimingPointIndices]);

  const deleteTimingPoint = useCallback((index: number) => {
    if (setupMode === 'choice') return;

    const currentPoints = mapData.difficulties[mapData.currentDifficulty]?.timingPoints || [];
    if (currentPoints.length <= 1) return;

    if (selectedTimingPointIndex === index) {
      setSelectedTimingPointIndex(null);
    } else if (selectedTimingPointIndex !== null && selectedTimingPointIndex > index) {
      setSelectedTimingPointIndex(selectedTimingPointIndex - 1);
    }
    // The indices shift after a delete
    setSelectedTimingPointIndices(new Set());

    applyToTimingPoints(prev => deleteTimingPointHelper(prev, index));
  }, [mapData.difficulties, mapData.currentDifficulty, applyToTimingPoints, setupMode, selectedTimingPointIndex, setSelectedTimingPointIndex, setSelectedTimingPointIndices]);

  const handleSnapPreview = useCallback(() => {
    if (audioState.isPlaying) return;

    audioManager.playButtonsound();

    if (previewInterval) {
      snapPreviewHelpers.stopSnapPreview(previewInterval, setPreviewInterval);
      return;
    }

    const currentTime = audioManager.getCurrentTime() || 0;
    const timing = findActiveTimingPoint(timingPoints, currentTime);
    if (!timing) return;

    const bpm = timing.bpm;
    const denominator = timing.timeSignature?.[1] || 4;
    const metronomeVolume = audioState.metronomeVolume || 0.9;

    snapPreviewHelpers.startSnapPreview(
      bpm, snapInterval, metronomeVolume, audioManager, setPreviewInterval, denominator
    );
  }, [audioState.isPlaying, audioState.metronomeVolume, snapInterval, previewInterval, timingPoints]);

  const previewIdRef = useRef<PreviewInterval | null>(null);
  previewIdRef.current = previewInterval;
  useEffect(() => () => clearInterval(previewIdRef.current!), []);

  const stopPreview = useCallback(() => {
    if (previewInterval) {
      snapPreviewHelpers.stopSnapPreview(previewInterval, setPreviewInterval);
    }
  }, [previewInterval]);

  const snapAllNotesToBeat = useCallback(() => {
    if (!mapData.difficulties || !mapData.currentDifficulty) return;

    const currentDifficulty = mapData.difficulties[mapData.currentDifficulty]!;

    const result = snapAllNotesToBeatHelper(currentDifficulty, timingPoints, snapInterval);

    const message = snapPreviewHelpers.generateSnapResultsMessage(result.stats, snapInterval);

    if (result.stats.notesChanged === 0 && result.stats.sectionsChanged === 0) {
      alert(message);
      return;
    }

    setMapData(patchOpenDifficulty(() => result.difficulty));

    alert(message);
    audioManager.playButtonsound();
  }, [mapData.difficulties, mapData.currentDifficulty, timingPoints, snapInterval, setMapData]);

  const seekBy = useCallback((compute: SeekTarget) => {
    const currentTime = audioManager.getCurrentTime() || 0;
    const activePoint = findActiveTimingPoint(timingPoints, currentTime);
    if (!activePoint) return;
    audioManager.seekTo(compute(currentTime, activePoint, audioState.duration));
  }, [audioState.duration, timingPoints]);

  const handlePrevBeat = useCallback(
    () => seekBy((t, tm, max) => calculateBeatSeekTime(t, tm, snapInterval, 'prev', max)),
    [seekBy, snapInterval]
  );

  const handleNextBeat = useCallback(
    () => seekBy((t, tm, max) => calculateBeatSeekTime(t, tm, snapInterval, 'next', max)),
    [seekBy, snapInterval]
  );

  const handlePrevBar = useCallback(
    () => seekBy((t, tm, max) => calculateBarSeekTime(t, tm, 'prev', max)),
    [seekBy]
  );

  const handleNextBar = useCallback(
    () => seekBy((t, tm, max) => calculateBarSeekTime(t, tm, 'next', max)),
    [seekBy]
  );

  // `windowAt` is where the playhead was when the press started
  // A zoomed timeline moves once the press seeks, so a scrub maps x through the window
  // that was on screen when it started
  const handleTimelineClick = useCallback((coords: Point, event: EditorMouseEvent | null | undefined, windowAt: number | null = null) => {
    if (!songFile || audioState.duration === 0) return;

    const timeline = UI_ELEMENTS.timeline;

    if (isInsideElement(coords, timeline)) {
      const currentTime = audioManager.getCurrentTime() || 0;
      const seekTime = getTimelineTimeAtCoords(
        coords,
        timeline,
        audioState.duration,
        windowAt ?? currentTime,
        timelineZoom
      );

      const isShift = event?.shiftKey;

      if (isShift) {
        // Shift+Click selects the range between the current and clicked time (hidden layers left out)
        const currentDifficulty = mapData.difficulties?.[mapData.currentDifficulty];
        const composedNotes = visibleDifficultyObjects(currentDifficulty, 'composedNotes', hiddenLayerIds);
        const typingSections = visibleDifficultyObjects(currentDifficulty, 'typingSections', hiddenLayerIds);

        const startTime = Math.min(currentTime, seekTime);
        const endTime = Math.max(currentTime, seekTime);

        const notesInRange = composedNotes.filter(note => note.startTime >= startTime && note.startTime <= endTime);
        const sectionsInRange = typingSections.filter(section => section.startTime <= endTime && section.endTime >= startTime);

        if (notesInRange.length > 0) {
          setSelectedNotes(prev => new Set([...prev, ...notesInRange.map(note => note.id)]));
        }
        if (sectionsInRange.length > 0) {
          setSelectedTypingSections(prev => new Set([...prev, ...sectionsInRange.map(section => section.id)]));
        }
        // Shift only selects, it doesn't seek
      } else {
        audioManager.seekTo(seekTime);
      }
    }
  }, [audioState.duration, songFile, mapData.difficulties, mapData.currentDifficulty,
      timelineZoom, hiddenLayerIds, setSelectedNotes, setSelectedTypingSections]);

  const handlers = {
    adjustBPM, adjustOffset, addTimingPoint, deleteTimingPoint, handleSnapPreview,
    stopPreview, snapAllNotesToBeat, handlePrevBeat, handleNextBeat, handlePrevBar,
    handleNextBar, handleTimelineClick, updateAudioTiming
  };
  return handlers satisfies TimingTabHandlers;
};

export type TimingHandlers = ReturnType<typeof useTimingHandlers>;
