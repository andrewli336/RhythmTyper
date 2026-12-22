// Clicks in the compose tab; selecting notes happens on mouse-down (composeMouseDownHandler.ts)
import { audioManager } from '../../../managers/audioManager';
import { isInsideElement } from '../../../rendering/canvasUtility';
import { layoutTypingText } from '../../../rendering/typingTextLayout';
import { composeTabScene, lastObjectTime } from './composeTabLayout';
import { hitTest } from '../scene';
import { applyBlockAction, visibleBlockAction } from '../notes/blockEditing';
import { drawnBridgesFor } from '../notes/editorBlockBridges';
import { isOnHiddenLayer } from './layerHelpers';
import { composeVisualTime } from './composeClock';
import { findVisibleTypingSection } from '../../notes/typingSectionTiming';
import settingsManager from '../../../managers/settingsManager';
import type { Point } from '../../../../constants/ui/editorElements';
import type { MapTypingSection } from '../../../../types/notes';
import type { ComposeModeId } from './composeMode';
import type { ComposeSceneNode } from './composeTabLayout';
import { toggleId, updateOpenDifficulty } from '../editorDocument';
import type {
  EditorAudioState, EditorDifficulty, EditorMapData, EditorMouseEvent, ObjectId, SetMapData, SetSelection,
} from '../editorDocument';

export interface ComposeSceneContext {
  mapData: EditorMapData;
  audioState: Pick<EditorAudioState, 'duration'>;
  selectedNotes: ReadonlySet<ObjectId>;
}

// What the compose tab's buttons call in useCompositionHandlers
export interface ComposeCompositionHandlers {
  handleTypingSectionToggle: () => void;
  handleComposeModeChange: (mode: ComposeModeId) => void;
}

interface ComposeClickContext {
  canvasRef: { current: HTMLCanvasElement | null };
  mapData: EditorMapData;
  audioState: Pick<EditorAudioState, 'duration' | 'currentTime'>;
  hiddenLayerIds: ReadonlySet<string> | null | undefined;
  selectedNotes: ReadonlySet<ObjectId>;
  setSelectedNotes: SetSelection;
  setSelectedTypingSections: SetSelection;
  setMapData: SetMapData;
  // True if the Layers panel used the click
  onLayersPanelClick?: ((coords: Point, event: EditorMouseEvent | undefined) => boolean) | null;
  openBookmarkCreate?: (() => void) | null;
  compositionHandlers: ComposeCompositionHandlers;
  hitsoundClickHandler: { handleHitsoundClick: (coords: Point, audioState: Pick<EditorAudioState, 'duration'>) => boolean };
}

// What a button's action gets passed
type ComposeActionContext = Pick<ComposeClickContext,
  'mapData' | 'selectedNotes' | 'setSelectedNotes' | 'setSelectedTypingSections' | 'setMapData' | 'openBookmarkCreate' | 'compositionHandlers'>;
type ComposeAction = (ctx: ComposeActionContext) => void;

// Uses the same layoutTypingText the renderers draw with, so the hit-testing can't drift out of line
export const isOverTypingSectionText = (ctx: CanvasRenderingContext2D, coords: Point, section: MapTypingSection): boolean => {
  const { bg } = layoutTypingText(ctx, section.text!);
  return isInsideElement(coords, bg);
};

// The Compose tab's buttons right now, read by this handler and hover
export function currentComposeScene({ mapData, audioState, selectedNotes }: ComposeSceneContext): ComposeSceneNode[] {
  const difficulty = mapData.difficulties?.[mapData.currentDifficulty];
  return composeTabScene({
    difficulty,
    hasAudio: audioState.duration > 0,
    selectedNotes,
    blockAction: visibleBlockAction(difficulty, selectedNotes),
  });
}

const changeOpenDifficulty = (setMapData: SetMapData, change: (diff: EditorDifficulty) => EditorDifficulty): void =>
  setMapData(prev => updateOpenDifficulty(prev, change));

// Catch start/end on the selected holds: if they all have it, it turns off, otherwise it turns on
function toggleCatch(toggle: 'catchStart' | 'catchEnd', { selectedNotes, setMapData }: ComposeActionContext): void {
  changeOpenDifficulty(setMapData, (diff) => {
    const composedNotes = diff.composedNotes || [];
    const selectedHolds = composedNotes.filter(n => selectedNotes.has(n.id) && n.type === 'hold');
    if (selectedHolds.length === 0) return diff;
    const newValue = !selectedHolds.every(n => n[toggle]);
    const updatedNotes = composedNotes.map(note => {
      if (!selectedNotes.has(note.id) || note.type !== 'hold') return note;
      return { ...note, [toggle]: newValue ? true : undefined };
    });
    return { ...diff, composedNotes: updatedNotes };
  });
}

function clearAll({ mapData, setMapData, setSelectedNotes, setSelectedTypingSections }: ComposeActionContext): void {
  const difficulty = mapData.difficulties[mapData.currentDifficulty];
  // Bursts are notes too, kept apart from composedNotes, and get cleared with them
  const noteCount = (difficulty?.composedNotes?.length || 0) + (difficulty?.bursts?.length || 0);
  const typingSectionCount = difficulty?.typingSections?.length || 0;
  if (noteCount + typingSectionCount === 0) return;

  let confirmMessage = 'Are you sure you want to delete ';
  if (noteCount > 0 && typingSectionCount > 0) {
    confirmMessage += `all ${noteCount} notes and ${typingSectionCount} typing sections?`;
  } else if (noteCount > 0) {
    confirmMessage += `all ${noteCount} notes?`;
  } else {
    confirmMessage += `all ${typingSectionCount} typing sections?`;
  }
  if (!confirm(confirmMessage)) return;

  changeOpenDifficulty(setMapData, (diff) => ({ ...diff, composedNotes: [], typingSections: [], bursts: [] }));
  setSelectedNotes(new Set());
  setSelectedTypingSections(new Set());
}

const NOTHING: ComposeAction = () => {};

const ACTIONS: Record<string, ComposeAction> = {
  'block-toggle': ({ setMapData, selectedNotes }) => changeOpenDifficulty(setMapData, (diff) =>
    ({ ...diff, composedNotes: applyBlockAction(diff.composedNotes || [], selectedNotes, drawnBridgesFor(diff)) })),
  'clear-all-notes': clearAll,
  // Mouse-down drags these
  'editor-music-volume-slider': NOTHING,
  'hitsound-volume-slider': NOTHING,
  'background-opacity-slider': NOTHING,
  'go-to-start': () => audioManager.seekTo(0),
  'timeline-style-toggle': () => settingsManager.set('editor', 'classicTimeline', !settingsManager.get('editor', 'classicTimeline')),
  'go-to-end': ({ mapData }) => audioManager.seekTo(lastObjectTime(mapData.difficulties[mapData.currentDifficulty])),
  'typing-section-toggle': ({ compositionHandlers }) => compositionHandlers.handleTypingSectionToggle(),
  'add-bookmark': ({ openBookmarkCreate }) => openBookmarkCreate?.(),
};

function actionFor(node: ComposeSceneNode): ComposeAction {
  if (ACTIONS[node.id]) return ACTIONS[node.id];
  if (node.mode) return ({ compositionHandlers }) => compositionHandlers.handleComposeModeChange(node.mode!);
  if (node.toggle) return (ctx) => toggleCatch(node.toggle!, ctx);
  return NOTHING;
}

// Returns true when the click is consumed
export function handleComposeClick(coords: Point, event: EditorMouseEvent | undefined, {
  canvasRef, mapData, audioState, hiddenLayerIds, selectedNotes,
  setSelectedNotes, setSelectedTypingSections, setMapData,
  onLayersPanelClick, openBookmarkCreate, compositionHandlers, hitsoundClickHandler,
}: ComposeClickContext): boolean {
  // The Layers panel is drawn on top, so it goes first
  if (onLayersPanelClick && onLayersPanelClick(coords, event)) {
    return true;
  }

  const hit = hitTest(currentComposeScene({ mapData, audioState, selectedNotes }), coords);
  if (hit) {
    actionFor(hit)({ mapData, selectedNotes, setSelectedNotes, setSelectedTypingSections,
      setMapData, openBookmarkCreate, compositionHandlers });
    return true;
  }

  if (hitsoundClickHandler.handleHitsoundClick(coords, audioState)) {
    return true;
  }

  if (audioState.duration > 0) {
    const currentDiff = mapData.difficulties?.[mapData.currentDifficulty];
    const typingSections = currentDiff?.typingSections || [];

    if (typingSections.length > 0) {
      // The section the renderer draws: visible window, on the compose clock
      const currentTime = audioManager.getCurrentTime() || audioState.currentTime;
      const activeSection = findVisibleTypingSection(typingSections, composeVisualTime(currentTime), settingsManager.get('visual.typingFadeDuration'));

      // Sections on hidden layers are un-clickable
      const sectionHidden = activeSection && isOnHiddenLayer(activeSection, currentDiff?.layersEnabled, hiddenLayerIds);

      if (activeSection && !sectionHidden) {
        const ctx = canvasRef.current!.getContext('2d')!;

        if (isOverTypingSectionText(ctx, coords, activeSection)) {
          if (event?.shiftKey) {
            setSelectedTypingSections(prev => toggleId(prev, activeSection.id));
          } else {
            // Clicking the only selected section deselects it, and any other click selects just it
            setSelectedTypingSections(prev => (prev.has(activeSection.id) && prev.size === 1 ? new Set() : new Set([activeSection.id])));
            setSelectedNotes(new Set());
          }
          return true;
        }
      }
    }
  }
  return false;
}
