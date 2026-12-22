import type { Point, Rect } from '../../../../constants/ui/editorElements';
import type { EditorAudioState, EditorMapData } from '../editorDocument';

export function calculateSliderProgress(coords: Point, sliderElement: Rect): number {
  const clickX = coords.x - sliderElement.x;
  return Math.max(0, Math.min(1, clickX / sliderElement.width));
}

export function updateDifficultyOD(mapData: EditorMapData, odValue: number): EditorMapData {
  // Copy, don't mutate: useStarRatings only re-rates when the `difficulties` reference changes
  const updated: EditorMapData = { ...mapData, difficulties: { ...(mapData.difficulties || {}) } };

  if (!updated.currentDifficulty && Object.keys(updated.difficulties).length > 0) {
    updated.currentDifficulty = Object.keys(updated.difficulties)[0];
  }

  const currentDiff = updated.difficulties[updated.currentDifficulty];
  if (currentDiff) {
    updated.difficulties[updated.currentDifficulty] = { ...currentDiff, overallDifficulty: odValue };
  } else if (updated.currentDifficulty) {
    updated.difficulties[updated.currentDifficulty] = {
      id: updated.currentDifficulty,
      name: 'Default',
      overallDifficulty: odValue,
      timingPoints: [{ id: Date.now(), time: 0, bpm: 120, timeSignature: [4, 4] }],
      composedNotes: [],
      typingSections: []
    };
  }

  return updated;
}

// An audio-state fraction set from a slider, clamped to 0-1
type FractionKey = 'backgroundOpacity' | 'editorHitsoundVolume' | 'editorMusicVolume';
export function setAudioFraction<S extends Pick<EditorAudioState, FractionKey>>(audioState: S, key: FractionKey, value: number): S {
  return { ...audioState, [key]: Math.max(0, Math.min(1, value)) };
}
