import { useState, useEffect, useRef, useCallback } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import { editorAudio } from "../../core/systems/editor/editorFiles";
import hitsoundManager from "../../core/managers/hitsoundManager";
import settingsManager from "../../core/managers/settingsManager";
import { useVisibilityOwner } from "../audio/useVisibilityOwner";
import type { PlaybackState } from "../../core/managers/audio/timeTracker";
import type { EditorAudioState, EditorMapData, StateSetter } from "../../core/systems/editor/editorDocument";

// The fields that need to change in a time update for it to re-render
type SignificantState = Partial<Pick<PlaybackState, 'isPlaying' | 'isPaused' | 'duration' | 'metronomeEnabled' | 'downbeatEnabled' | 'playbackRate' | 'preservePitch'>>;

// audioStateRef updates every frame for the render loop, but React state only updates
// on big changes (isPlaying, duration, ...) so we don't re-render 60 times a second
export function useEditorAudio(mapData: EditorMapData) {
  // The open difficulty's song (its own song, if it has one)
  const songFile = editorAudio(mapData).audioFile;
  // Read once, so a volume change never re-runs the audio setup below
  const [initialMetronomeVolume] = useState(() => settingsManager.getEffectiveMetronomeVolume() / 100);

  const initialState: EditorAudioState = {
    isPlaying: false,
    isPaused: false,
    currentTime: 0,
    duration: 0,
    progress: 0,
    metronomeEnabled: false,
    metronomeVolume: initialMetronomeVolume,
    downbeatEnabled: true,
    playbackRate: 1.0,
    preservePitch: false,
    beatInfo: null,
    inputHitsoundsEnabled: false,
    playbackHitsoundsEnabled: true,
    // The saved editor sliders (absolute, so they don't depend on the global volumes)
    backgroundOpacity: settingsManager.get('editor.backgroundOpacity'),
    editorHitsoundVolume: settingsManager.get('editor.hitsoundVolume'),
    editorMusicVolume: settingsManager.get('editor.musicVolume')
  };

  const [audioState, setAudioState] = useState(initialState);

  const audioStateRef = useRef(initialState);

  const prevSignificantRef = useRef<SignificantState>({});

  // Stable because it only uses refs and a setter, so test-play can reinstall it on exit
  // Each new callback forgets the last big change, so its first update always syncs React
  const createTimeUpdateCallback = useCallback(() => {
    prevSignificantRef.current = {};
    return (state: PlaybackState) => {
      audioStateRef.current = { ...audioStateRef.current, ...state };

      const prev = prevSignificantRef.current;
      const significantChanged =
        prev.isPlaying !== state.isPlaying ||
        prev.isPaused !== state.isPaused ||
        prev.duration !== state.duration ||
        prev.metronomeEnabled !== state.metronomeEnabled ||
        prev.downbeatEnabled !== state.downbeatEnabled ||
        prev.playbackRate !== state.playbackRate ||
        prev.preservePitch !== state.preservePitch;

      if (significantChanged) {
        prevSignificantRef.current = {
          isPlaying: state.isPlaying, isPaused: state.isPaused, duration: state.duration,
          metronomeEnabled: state.metronomeEnabled, downbeatEnabled: state.downbeatEnabled,
          playbackRate: state.playbackRate, preservePitch: state.preservePitch
        };
        setAudioState(prev => ({ ...prev, ...state }));
      }
    };
  }, []);

  useEffect(() => {
    const initializeAudio = async () => {
      await audioManager.init();

      audioManager.setMetronomeVolume(initialMetronomeVolume * 100);

      const initialDownbeatEnabled = settingsManager.get('audio.downbeatEnabled');
      audioManager.setDownbeatEnabled(initialDownbeatEnabled);

      // The engine keeps the last play's rate and pitch mode, but the editor starts at 1x without pitch
      audioManager.setPreservePitch(false);
      audioManager.setPlaybackRate(1.0);

      audioManager.setTimeUpdateCallback(createTimeUpdateCallback());
    };

    initializeAudio().catch(error => console.error(error));
  }, [initialMetronomeVolume, createTimeUpdateCallback]);

  useEffect(() => () => audioManager.dispose(), []);

  // The "Mute when inactive" setting
  // This never runs during test-play, because test-play takes over tab visibility
  const autoPausedByVisibilityRef = useRef(false);
  useVisibilityOwner('editor', (hidden) => {
    if (hidden) {
      if (settingsManager.get('audio.muteWhenInactive') && audioManager.isPlaying) {
        audioManager.pause();
        autoPausedByVisibilityRef.current = true;
      }
    } else if (autoPausedByVisibilityRef.current) {
      audioManager.play().catch(console.error);
      autoPausedByVisibilityRef.current = false;
    }
  });

  useEffect(() => {
    if (songFile && !audioManager.getTimeUpdateCallback()) {
      audioManager.setTimeUpdateCallback(createTimeUpdateCallback());
    }
  }, [songFile, createTimeUpdateCallback]);

  useEffect(() => {
    const initializeHitsoundManager = async () => {
      // audioContext exists once the audio has loaded
      if (audioManager.audioContext && !hitsoundManager.initialized) {
        try {
          await hitsoundManager.initialize(audioManager.audioContext);
        } catch (error) {
          console.error(error);
        }
      }
    };

    if (songFile) {
      void initializeHitsoundManager();
    }
  }, [songFile]);

  const setAudioStateWrapped: StateSetter<EditorAudioState> = useCallback((updater) => {
    setAudioState(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      audioStateRef.current = { ...audioStateRef.current, ...next };
      return next;
    });
  }, []);

  return {
    audioState, setAudioState: setAudioStateWrapped, audioStateRef, createTimeUpdateCallback
  };
}

export type EditorAudio = ReturnType<typeof useEditorAudio>;
