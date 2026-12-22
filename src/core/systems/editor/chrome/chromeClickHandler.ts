// Clicks on the controls every tab shares (editorChrome.ts), handled before the open tab's own
import { audioManager } from '../../../managers/audioManager';
import settingsManager from '../../../managers/settingsManager';
import { isInsideElement } from '../../../rendering/canvasUtility';
import { hitTest } from '../scene';
import { editorChromeScene } from './editorChrome';
import { editorAudio } from '../editorFiles';
import { selectsTimelineNote, timelineNotesAt } from '../timeline/timelineNoteMouse';
import type { Point } from '../../../../constants/ui/editorElements';
import type { ChromeSceneNode, EditorTabId } from './editorChrome';
import type { EditorAudioState, EditorMapData, EditorMouseEvent, StateSetter } from '../editorDocument';
import type { EditorRef } from '../editorState';
import type { TimelineNotesContext } from '../timeline/timelineNoteMouse';
import type { Screen } from '../../../navigation/navigationStack';
import type { SetupMode } from '../setup/setupTabLayout';

interface ChromeClickContext extends TimelineNotesContext {
  setupMode: SetupMode;
  mapData: EditorMapData;
  audioState: EditorAudioState;
  editorRef: EditorRef;
  onNavigate?: ((screen: Screen) => void) | null;
  uploadedSuccessfully?: boolean;
  openHtmlInput: (field: string) => void;
  timingHandlers: { handleTimelineClick: (coords: Point, event: EditorMouseEvent | undefined) => void };
  setTimelineZoom: StateSetter<number>;
  setAudioState: StateSetter<EditorAudioState>;
  setShowBookmarks?: StateSetter<boolean> | null;
  setActiveTab: (tab: EditorTabId) => void;
}

// Returning false lets the click fall through
type ChromeActionContext = ChromeClickContext & { coords: Point; event: EditorMouseEvent | undefined };
type ChromeAction = (ctx: ChromeActionContext, node: ChromeSceneNode) => boolean | void;

export function currentChromeScene({ setupMode, mapData, audioState }: {
  setupMode: SetupMode; mapData: EditorMapData | null | undefined; audioState: Pick<EditorAudioState, 'duration'>;
}): ChromeSceneNode[] {
  const difficulty = mapData?.difficulties?.[mapData?.currentDifficulty];
  return editorChromeScene({
    hasAudio: audioState.duration > 0,
    hasBookmarks: (difficulty?.bookmarks?.length || 0) > 0,
    setupMode,
    hasAudioFile: !!editorAudio(mapData).audioFile,
  });
}

// The zoom buttons and Cmd/Ctrl+=/- (useEditorShortcuts) step by the same amounts
export const TIMELINE_ZOOM_STEP = 2;
export function zoomTimeline(setTimelineZoom: StateSetter<number>, factor: number): void {
  setTimelineZoom(prev => Math.min(Math.max(prev * factor, 1), 1024));
  audioManager.playButtonsound();
}

const zoomBy = (factor: number): ChromeAction => ({ setTimelineZoom }) => zoomTimeline(setTimelineZoom, factor);

// The press and release both have to land inside, so dragging off the timeline doesn't toggle it
const pressedInside = (node: ChromeSceneNode, { coords, editorRef }: ChromeActionContext): boolean => {
  const down = editorRef.current.pointer.downCoords;
  return !!down && isInsideElement(down, node.rect) && isInsideElement(coords, node.rect);
};

const ACTIONS: Record<string, ChromeAction> = {
  back: ({ onNavigate, uploadedSuccessfully }) => {
    if (!onNavigate) return;
    if (!uploadedSuccessfully &&
        !confirm('Are you sure you want to return to the menu? Any unsaved changes will be lost.')) return;
    onNavigate('menu');
  },
  'time-text': ({ openHtmlInput }) => openHtmlInput('seek-time'),
  // Skipped after a drag, which already seeked, or a Ctrl/Cmd press on a badge, which already selected
  timeline: (ctx) => {
    const { coords, event, editorRef, timingHandlers } = ctx;
    if (editorRef.current.pointer.justFinishedTimelineDrag) return;
    if (selectsTimelineNote(event) && timelineNotesAt(coords, ctx)) return;
    timingHandlers.handleTimelineClick(coords, event);
  },
  'timeline-zoom-in': zoomBy(TIMELINE_ZOOM_STEP),
  'timeline-zoom-out': zoomBy(1 / TIMELINE_ZOOM_STEP),
  // A mouse-down drags it
  'playback-speed-slider': () => {},
  'preserve-pitch-toggle': (ctx, node) => {
    if (!pressedInside(node, ctx)) return false;
    const { audioState, setAudioState } = ctx;
    const preservePitch = audioState.preservePitch ?? false;
    audioManager.setPreservePitch(!preservePitch);
    setAudioState(prev => ({ ...prev, preservePitch: !preservePitch }));
  },
  'waveform-toggle': (ctx, node) => {
    if (!pressedInside(node, ctx)) return false;
    settingsManager.set('visual.showTimelineWaveform', settingsManager.get('visual.showTimelineWaveform') === false);
  },
  'toggle-show-bookmarks': ({ setShowBookmarks }) => {
    audioManager.playButtonsound();
    setShowBookmarks?.(prev => !prev);
  },
};

// True if the click hit a shared control; a toggle pressed elsewhere and released on it doesn't count
export function handleChromeClick(coords: Point, event: EditorMouseEvent | undefined, ctx: ChromeClickContext): boolean {
  const node = hitTest(currentChromeScene(ctx), coords);
  if (!node) return false;
  if (node.tab) {
    audioManager.playButtonsound();
    ctx.setActiveTab(node.tab);
    return true;
  }
  return ACTIONS[node.id]({ ...ctx, coords, event }, node) !== false;
}
