// Grabbing a canvas slider on mouse-down
import { UI_ELEMENTS } from '../../../../constants/uiConstants';
import { isInsideElement } from '../../../rendering/canvasUtility';
import type { Point, Rect } from '../../../../constants/ui/editorElements';
import type { EditorTabId } from './editorChrome';
import type { EditorAudioState } from '../editorDocument';
import type { EditorRef, SliderSlot } from '../editorState';
import type { SetupMode } from '../setup/setupTabLayout';

// usePlaybackHandlers' slider-press methods
type SliderPressMethod =
  | 'handleMetronomeVolumeSlider' | 'handleOdSlider' | 'handleBackgroundOpacitySlider'
  | 'handleEditorHitsoundVolumeSlider' | 'handleEditorMusicVolumeSlider' | 'handlePlaybackSpeedSlider';

interface SliderEnv {
  activeTab: EditorTabId;
  setupMode: SetupMode;
  audioState: Pick<EditorAudioState, 'duration'>;
}

interface SliderAcquisition {
  slot: SliderSlot;
  method: SliderPressMethod;
  rect: () => Rect;
  when: (env: SliderEnv) => boolean;
}

// Each slider has its OWN availability check; sharing one would enable a slider on a tab
// where you can't reach it
const ACQUISITIONS: readonly SliderAcquisition[] = [
  { slot: 'metronomeVolume',      method: 'handleMetronomeVolumeSlider',
    rect: () => UI_ELEMENTS.timingMetronomeVolumeSlider,
    when: ({ activeTab }) => activeTab === 'timing' },

  { slot: 'od',                   method: 'handleOdSlider',
    rect: () => UI_ELEMENTS.odSlider,
    when: ({ activeTab, setupMode }) => activeTab === 'setup' && setupMode !== 'choice' },

  { slot: 'backgroundOpacity',    method: 'handleBackgroundOpacitySlider',
    rect: () => UI_ELEMENTS.backgroundOpacitySlider,
    when: ({ activeTab, audioState }) => activeTab === 'compose' && audioState.duration > 0 },

  { slot: 'editorHitsoundVolume', method: 'handleEditorHitsoundVolumeSlider',
    rect: () => UI_ELEMENTS.hitsoundVolumeSlider,
    when: ({ activeTab, audioState }) => activeTab === 'compose' && audioState.duration > 0 },

  { slot: 'editorMusicVolume',    method: 'handleEditorMusicVolumeSlider',
    rect: () => UI_ELEMENTS.editorMusicVolumeSlider,
    when: ({ activeTab, audioState }) => activeTab === 'compose' && audioState.duration > 0 },

  { slot: 'playbackSpeed',        method: 'handlePlaybackSpeedSlider',
    rect: () => UI_ELEMENTS.playbackSpeedSlider,
    when: ({ audioState }) => audioState.duration > 0 },
];

// True if a slider was grabbed and the event used up
export function beginSliderDrag(coords: Point, { editorRef, playbackHandlers, activeTab, setupMode, audioState }: SliderEnv & {
  editorRef: EditorRef; playbackHandlers: Record<SliderPressMethod, (coords: Point, slider: Rect) => void>;
}): boolean {
  const env: SliderEnv = { activeTab, setupMode, audioState };
  for (const a of ACQUISITIONS) {
    if (!a.when(env)) continue;
    const rect = a.rect();
    if (!isInsideElement(coords, rect)) continue;
    editorRef.current.drag[a.slot].active = true;
    editorRef.current.drag[a.slot].coords = rect;
    playbackHandlers[a.method](coords, rect);
    return true;
  }
  return false;
}
