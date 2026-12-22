// The editor's playback controls: play/pause, metronome, volumes, speed and OD

import { useCallback, useMemo } from 'react';
import { audioManager } from "../../core/managers/audioManager";
import settingsManager from '../../core/managers/settingsManager';
import { updateSetting } from '../useSetting';
import {
  progressToMetronomeVolume, progressToPlaybackSpeed, progressToOD
} from "../../core/systems/editor/timeline/audioHelpers";
import {
  calculateSliderProgress, updateDifficultyOD, setAudioFraction
} from "../../core/systems/editor/chrome/sliderHelpers";
import type { Point, Rect } from '../../constants/ui/editorElements';
import type { EditorAudioState, SetMapData, StateSetter } from '../../core/systems/editor/editorDocument';
import type { TimingPlaybackHandlers } from '../../core/systems/editor/timing/timingClickHandler';

interface PlaybackHandlersOptions {
  audioState: Pick<EditorAudioState, 'metronomeEnabled' | 'downbeatEnabled'>;
  setAudioState: StateSetter<EditorAudioState>;
  setMapData: SetMapData;
}

type SliderHandler = (coords: Point, sliderElement: Rect) => void;

export const usePlaybackHandlers = ({
  audioState, setAudioState, setMapData
}: PlaybackHandlersOptions) => {
  const handleMetronomeToggle = useCallback(() => {
    audioManager.playButtonsound();

    const newEnabled = !audioState.metronomeEnabled;
    audioManager.setMetronomeEnabled(newEnabled);

    setAudioState(prev => ({ ...prev, metronomeEnabled: newEnabled }));
  }, [audioState.metronomeEnabled, setAudioState]);

  const handleDownbeatToggle = useCallback(() => {
    audioManager.playButtonsound();

    const newEnabled = !audioState.downbeatEnabled;
    updateSetting('audio.downbeatEnabled', newEnabled);

    audioManager.setDownbeatEnabled(newEnabled);

    setAudioState(prev => ({ ...prev, downbeatEnabled: newEnabled }));
  }, [audioState.downbeatEnabled, setAudioState]);

  // Each slider's change handler (given its 0..1 progress as a drag moves) and its press handler
  const sliders = useMemo(() => {
    const fromPress = (change: (progress: number) => void): SliderHandler =>
      (coords, sliderElement) => change(calculateSliderProgress(coords, sliderElement));

    const handleMetronomeVolumeChange = (volume: number) => {
      const snappedVolume = progressToMetronomeVolume(volume);
      // Turns 0-1 into 0-100, and audioManager applies the master volume on top
      audioManager.setMetronomeVolume(snappedVolume * 100);
      setAudioState(prev => ({ ...prev, metronomeVolume: snappedVolume }));
    };
    const handlePlaybackSpeedSliderChange = (progress: number) => {
      const playbackRate = progressToPlaybackSpeed(progress);
      audioManager.setPlaybackRate(playbackRate);
      setAudioState(prev => ({ ...prev, playbackRate }));
    };
    const handleOdSliderChange = (progress: number) => {
      const clampedOd = progressToOD(progress);
      setMapData(prev => updateDifficultyOD(prev, clampedOd));
    };
    const handleBackgroundOpacitySliderChange = (progress: number) => {
      setAudioState(prev => setAudioFraction(prev, 'backgroundOpacity', progress));
      settingsManager.set('editor.backgroundOpacity', progress);
    };
    const handleEditorHitsoundVolumeSliderChange = (progress: number) => {
      setAudioState(prev => setAudioFraction(prev, 'editorHitsoundVolume', progress));
      settingsManager.set('editor.hitsoundVolume', progress);
    };
    const handleEditorMusicVolumeSliderChange = (progress: number) => {
      setAudioState(prev => setAudioFraction(prev, 'editorMusicVolume', progress));
      // The absolute editor volume, which overrides the global master/music settings
      audioManager.setMusicVolumeOverride(progress);
      settingsManager.set('editor.musicVolume', progress);
    };

    return {
      handleMetronomeVolumeChange, handleMetronomeVolumeSlider: fromPress(handleMetronomeVolumeChange),
      handlePlaybackSpeedSliderChange, handlePlaybackSpeedSlider: fromPress(handlePlaybackSpeedSliderChange),
      handleOdSliderChange, handleOdSlider: fromPress(handleOdSliderChange),
      handleBackgroundOpacitySliderChange, handleBackgroundOpacitySlider: fromPress(handleBackgroundOpacitySliderChange),
      handleEditorHitsoundVolumeSliderChange, handleEditorHitsoundVolumeSlider: fromPress(handleEditorHitsoundVolumeSliderChange),
      handleEditorMusicVolumeSliderChange, handleEditorMusicVolumeSlider: fromPress(handleEditorMusicVolumeSliderChange),
    };
  }, [setAudioState, setMapData]);

  const handlers = { handleMetronomeToggle, handleDownbeatToggle, ...sliders };
  return handlers satisfies TimingPlaybackHandlers;
};

export type PlaybackHandlers = ReturnType<typeof usePlaybackHandlers>;
