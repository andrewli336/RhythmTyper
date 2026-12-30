import { useState, useCallback, useRef } from 'react';
import { formatTime } from '../../lib/utils/ui/formatTime';
import { audioManager } from "../../core/managers/audioManager";
import { SNAP_INTERVALS } from "../../constants/uiConstants";
import { findActiveTimingPoint, retimeMapset } from "../../core/systems/editor/timing/timingHelpers";
import { editorVideo, withEditorVideo } from "../../core/systems/editor/editorFiles";
import { patchOpenDifficulty } from './patchOpenDifficulty';
import type { KeyboardEvent } from 'react';
import type { SettingsCategories } from '../useSetting';
import type { TimingPoint } from '../../types/notes';
import type { EditorDoc } from './useEditorDocument';
import type { EditorAudio } from './useEditorAudio';
import type { ComposeState } from './useComposeState';
import type { EditorCanvasUI } from './useEditorCanvasUI';

interface HtmlInputDialogOptions {
  doc: Pick<EditorDoc, 'mapData' | 'setMapData' | 'timingPoints'>;
  audio: Pick<EditorAudio, 'audioState'>;
  compose: Pick<ComposeState, 'snapInterval' | 'setSnapInterval'>;
  ui: Pick<EditorCanvasUI, 'selectedTimingPointIndex'>;
  settings: SettingsCategories<'keybinds'>;
}

// HTML input overlays for the editor's text and number fields
export function useHtmlInputDialog({ doc, audio, compose, ui, settings }: HtmlInputDialogOptions) {
  const { mapData, setMapData: setMapDataWithHistory, timingPoints } = doc;
  const { audioState } = audio;
  const { snapInterval, setSnapInterval } = compose;
  const { selectedTimingPointIndex } = ui;
  // The field being edited: a metadata key, or one of the named number inputs below
  const [htmlInputField, setHtmlInputField] = useState<string | null>(null);
  const [htmlInputValue, setHtmlInputValue] = useState('');

  // Enter can fire before the typed state has synced, so read the latest value from a ref
  const htmlInputValueRef = useRef('');

  htmlInputValueRef.current = htmlInputValue;

  // Typing a BPM or offset moves the notes along with the point, the same as the +/- buttons
  const retimeTimingPoint = useCallback((index: number, patch: Partial<TimingPoint>) => {
    setMapDataWithHistory(prev => retimeMapset(prev, points =>
      points.map((p, i) => (i === index ? { ...p, ...patch } : p))));
  }, [setMapDataWithHistory]);

  const patchTimingPoint = useCallback((index: number, patch: Partial<TimingPoint>) => {
    setMapDataWithHistory(patchOpenDifficulty(diff => ({
      timingPoints: diff.timingPoints?.map((p, i) => (i === index ? { ...p, ...patch } : p))
    })));
  }, [setMapDataWithHistory]);

  const openHtmlInput = useCallback((inputType: string) => {
    let currentValue: string | undefined = '';
    if (inputType === 'title') {
      currentValue = mapData.metadata.title;
    } else if (inputType === 'artist') {
      currentValue = mapData.metadata.artist;
    } else if (inputType === 'description') {
      currentValue = mapData.metadata.description;
    } else if (inputType === 'tags') {
      currentValue = mapData.metadata.tags;
    } else if (inputType === 'patchNotes') {
      currentValue = mapData.metadata.patchNotes || '';
    } else if (inputType === 'video-offset') {
      currentValue = editorVideo(mapData).startTime.toString();
    } else if (inputType === 'bpm') {
      // The selected timing point, otherwise the first one
      const index = selectedTimingPointIndex ?? 0;
      currentValue = timingPoints?.[index]?.bpm?.toString() || '120';
    } else if (inputType === 'offset') {
      // The selected timing point, otherwise the first one
      const index = selectedTimingPointIndex ?? 0;
      const time = timingPoints?.[index]?.time;
      currentValue = time != null ? Math.round(time * 1000).toString() : '0';
    } else if (inputType === 'time-sig-numerator' || inputType === 'time-sig-denominator') {
      const currentTime = audioManager.getCurrentTime() || 0;
      const activePoint = findActiveTimingPoint(timingPoints || [], currentTime);
      const timeSignature = activePoint?.timeSignature || [4, 4];
      const tsIndex = inputType === 'time-sig-numerator' ? 0 : 1;
      currentValue = timeSignature[tsIndex].toString();
    } else if (inputType === 'seek-time') {
      currentValue = formatTime(audioManager.getCurrentTime() || 0, { ms: true });
    } else if (inputType === 'custom-snap') {
      const isCustom = !SNAP_INTERVALS.some(s => s.divisor === snapInterval);
      currentValue = isCustom ? snapInterval.toString() : '';
    }
    const valueToSet = currentValue || '';
    setHtmlInputValue(valueToSet);
    htmlInputValueRef.current = valueToSet;
    setHtmlInputField(inputType);
    // All of mapData, since editorVideo reads the difficulty's or the mapset's video
  }, [mapData, timingPoints, selectedTimingPointIndex, snapInterval]);

  const closeHtmlInput = useCallback((save = false) => {
    const currentInputValue = htmlInputValueRef.current;

    if (save && htmlInputField) {
      if (htmlInputField === 'video-offset') {
        const offset = parseInt(currentInputValue.trim());
        if (!isNaN(offset)) {
          setMapDataWithHistory(prev => withEditorVideo(prev, { videoStartTime: offset }));
        }
      } else if (htmlInputField === 'bpm') {
        const bpm = parseFloat(currentInputValue.trim());
        if (!isNaN(bpm) && bpm > 0) {
          retimeTimingPoint(selectedTimingPointIndex ?? 0, { bpm });
        }
      } else if (htmlInputField === 'offset') {
        const offsetMs = parseInt(currentInputValue.trim());
        if (!isNaN(offsetMs)) {
          retimeTimingPoint(selectedTimingPointIndex ?? 0, { time: offsetMs / 1000 });
        }
      } else if (htmlInputField === 'time-sig-numerator' || htmlInputField === 'time-sig-denominator') {
        const value = parseInt(currentInputValue.trim());
        if (!isNaN(value) && value >= 1 && timingPoints?.length) {
          const tsIndex = htmlInputField === 'time-sig-numerator' ? 0 : 1;
          const currentTime = audioManager.getCurrentTime() || 0;
          const activePoint = findActiveTimingPoint(timingPoints, currentTime);
          const activeIndex = activePoint ? timingPoints.indexOf(activePoint) : 0;
          const current = timingPoints[activeIndex]!.timeSignature || [4, 4];
          const next = [...current] as [number, number];
          next[tsIndex] = value;
          patchTimingPoint(activeIndex, { timeSignature: next });
        }
      } else if (htmlInputField === 'seek-time') {
        // M:SS:mmm, M:SS, or just seconds
        const trimmed = currentInputValue.trim();
        const parts = trimmed.split(':');
        let seekTime = 0;
        if (parts.length === 3) {
          const minutes = parseInt(parts[0]!) || 0;
          const seconds = parseInt(parts[1]!) || 0;
          const milliseconds = parseInt(parts[2]!) || 0;
          seekTime = minutes * 60 + seconds + milliseconds / 1000;
        } else if (parts.length === 2) {
          const minutes = parseInt(parts[0]!) || 0;
          const seconds = parseInt(parts[1]!) || 0;
          seekTime = minutes * 60 + seconds;
        } else if (parts.length === 1) {
          seekTime = parseFloat(parts[0]!) || 0;
        }
        const duration = audioState.duration || audioManager.duration || 0;
        const clampedTime = Math.max(0, Math.min(seekTime, duration));
        audioManager.seekTo(clampedTime);
      } else if (htmlInputField === 'custom-snap') {
        const value = parseInt(currentInputValue.trim());
        if (!isNaN(value) && value >= 1) {
          setSnapInterval(value);
        }
      } else {
        setMapDataWithHistory(prev => ({
          ...prev,
          metadata: {
            ...prev.metadata,
            [htmlInputField]: currentInputValue.trim()
          }
        }));
      }
    }
    setHtmlInputField(null);
    setHtmlInputValue('');
  }, [htmlInputField, setMapDataWithHistory, timingPoints, audioState, selectedTimingPointIndex, setSnapInterval, patchTimingPoint, retimeTimingPoint]);

  const handleHtmlInputKeyDown = useCallback((e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    // Keep the global keyboard shortcuts out of the input
    e.stopPropagation();

    if (e.key === 'Enter') {
      closeHtmlInput(true);
    } else if (e.key === settings.keybinds.escape) {
      e.preventDefault();
      closeHtmlInput(false);
    }
  }, [closeHtmlInput, settings.keybinds.escape]);

  return {
    htmlInputField, htmlInputValue, setHtmlInputValue, openHtmlInput, closeHtmlInput,
    handleHtmlInputKeyDown
  };
}

export type HtmlInputDialog = ReturnType<typeof useHtmlInputDialog>;
