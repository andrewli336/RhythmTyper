// Updates every frame while an editor canvas slider is being dragged
import { VOLUME_STEP } from '../../../../constants/hitsoundConstants';
import { calculateSliderProgress } from './sliderHelpers';
import { applyHitsoundToSelectedNotes } from '../notes/noteCreationHelpers';
import type { Point } from '../../../../constants/ui/editorElements';
import type { NoteHitsound } from '../../../../types/notes';
import type { ObjectId, SetMapData } from '../editorDocument';
import type { EditorRef, SliderSlot } from '../editorState';

// usePlaybackHandlers' slider-move methods, each given the slider's 0..1 progress
type SliderChangeMethod =
  | 'handleMetronomeVolumeChange' | 'handleOdSliderChange' | 'handleBackgroundOpacitySliderChange'
  | 'handleEditorHitsoundVolumeSliderChange' | 'handleEditorMusicVolumeSliderChange' | 'handlePlaybackSpeedSliderChange';

// The six sliders that work the same way: progress from the drag's stored
// bounds, passed to a playbackHandlers method
const SLIDERS: readonly [SliderSlot, SliderChangeMethod][] = [
  ['metronomeVolume',      'handleMetronomeVolumeChange'],
  ['od',                   'handleOdSliderChange'],
  ['backgroundOpacity',    'handleBackgroundOpacitySliderChange'],
  ['editorHitsoundVolume', 'handleEditorHitsoundVolumeSliderChange'],
  ['editorMusicVolume',    'handleEditorMusicVolumeSliderChange'],
  ['playbackSpeed',        'handlePlaybackSpeedSliderChange'],
];

// Returns true if a slider drag used up this move
export function handleSliderDragMove(coords: Point, { editorRef, playbackHandlers }: {
  editorRef: EditorRef; playbackHandlers: Record<SliderChangeMethod, (progress: number) => void>;
}): boolean {
  const drag = editorRef.current.drag;
  for (const [key, method] of SLIDERS) {
    if (drag[key].active && drag[key].coords) {
      playbackHandlers[method](calculateSliderProgress(coords, drag[key].coords));
      return true;
    }
  }
  return false;
}

// Separate from the six above because it must be checked AFTER rightClickDrag.handleMouseMove
export function handleSectionHitsoundDragMove(coords: Point, {
  editorRef, editorHitsound, setEditorHitsound, setDefaultHitsound,
  selectedNotes, setMapData,
}: {
  editorRef: EditorRef;
  editorHitsound: NoteHitsound;
  setEditorHitsound?: ((hitsound: NoteHitsound) => void) | null;
  setDefaultHitsound?: ((hitsound: NoteHitsound) => void) | null;
  selectedNotes: ReadonlySet<ObjectId>;
  setMapData: SetMapData;
}): boolean {
  const slot = editorRef.current.drag.sectionHitsoundVolume;
  if (!(slot.active && slot.info)) return false;

  const { bounds, section } = slot.info;
  const volume = Math.round(Math.round(calculateSliderProgress(coords, bounds) * 100) / VOLUME_STEP) * VOLUME_STEP;
  // A hold's section, otherwise the tap's own volume
  const newHitsound: NoteHitsound = section
    ? { ...editorHitsound, [section]: { ...editorHitsound[section], volume } }
    : { ...editorHitsound, volume };
  if (setEditorHitsound) setEditorHitsound(newHitsound);
  if (selectedNotes.size === 0 && setDefaultHitsound) setDefaultHitsound(newHitsound);

  if (selectedNotes.size > 0) {
    setMapData(prev => applyHitsoundToSelectedNotes(prev, selectedNotes, newHitsound));
  }
  return true;
}
