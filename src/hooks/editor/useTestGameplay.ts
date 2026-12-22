import { useState, useCallback } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import { editorAudio } from "../../core/systems/editor/editorFiles";
import { holdLoopManager } from "../../core/managers/holdLoopManager";
import hitsoundManager from "../../core/managers/hitsoundManager";
import type { TimeUpdateCallback } from "../../core/managers/audio/timeTracker";
import type { EditorAudioState, EditorDifficulty, EditorMapData, StateSetter } from "../../core/systems/editor/editorDocument";
import type { TimingPoint } from "../../types/notes";

// What test-play reports when it ends (duration is read in case it's sent)
interface TestPlayEnd {
  currentTime: number;
  duration?: number;
}

// Going in and out of editor test-play: the start time and custom hitsounds
export function useTestGameplay(
  mapData: EditorMapData, setAudioState: StateSetter<EditorAudioState>, getCurrentDifficulty: () => EditorDifficulty | null | undefined,
  createTimeUpdateCallback: () => TimeUpdateCallback
) {
  const songFile = editorAudio(mapData).audioFile;
  const [showTestGameplay, setShowTestGameplay] = useState(false);
  const [testStartTime, setTestStartTime] = useState(0);
  const [customHitsoundsData, setCustomHitsoundsData] = useState<Map<string, ArrayBuffer> | null>(null);

  const handleTestGameplay = useCallback(async () => {
    const currentDifficulty = getCurrentDifficulty();

    if (!songFile) {
      alert('Please upload an audio file before testing gameplay.');
      return;
    }

    if (!currentDifficulty) {
      alert('No difficulty data found. Please create a difficulty first.');
      return;
    }

    try {
      setCustomHitsoundsData(hitsoundManager.exportCustomHitsoundsMap());
    } catch (error) {
      console.error(error);
      setCustomHitsoundsData(null);
    }

    if (audioManager.isPlaying) audioManager.pause();

    // The live position, not audioState.currentTime
    const currentTime = audioManager.getCurrentTime();
    setTestStartTime(currentTime);
    setShowTestGameplay(true);
  }, [songFile, getCurrentDifficulty]);

  const handleExitTestGameplay = useCallback(() => {
    holdLoopManager.stopAllLoops();

    setShowTestGameplay(false);
    setTestStartTime(0);
    setCustomHitsoundsData(null);

    // Nudge the audio state so the timeline recalculates with the current zoom
    setTimeout(() => {
      setAudioState(prev => ({ ...prev }));
    }, 0);
  }, [setAudioState]);

  const handleAudioStateChange = useCallback((newAudioState: TestPlayEnd, timingPoints: TimingPoint[], mapData: EditorMapData) => {
    // A finished song leaves currentTime at the duration, so restart from 0
    const duration = newAudioState.duration || audioManager.duration;
    let targetTime = newAudioState.currentTime || 0;

    if (targetTime >= duration - 0.1) {
      targetTime = 0;
    }

    if (audioManager.isPlaying) {
      audioManager.stop();
    }

    audioManager.pauseTime = targetTime;
    audioManager.isPaused = true;

    setAudioState(prev => ({
      ...prev,
      currentTime: targetTime,
      isPlaying: false,
      isPaused: true,
      progress: prev.duration > 0 ? targetTime / prev.duration : 0,
    }));

    if (audioManager.onTimeUpdate) {
      audioManager.onTimeUpdate(audioManager.getPlaybackState());
    }

    // Set the editor's audio callback up again, or its timeline stops updating
    if (editorAudio(mapData).audioFile) {
      audioManager.setTimeUpdateCallback(null);

      if (timingPoints.length > 0) {
        audioManager.setTimingPoints(timingPoints);
      }

      // The editor's own callback, which re-renders only on big changes
      audioManager.setTimeUpdateCallback(createTimeUpdateCallback());
    }
  }, [setAudioState, createTimeUpdateCallback]);

  return {
    showTestGameplay, testStartTime, customHitsoundsData, handleTestGameplay,
    handleExitTestGameplay, handleAudioStateChange
  };
}
