// Finds what the pointer is over, as the id the renderers highlight
// It checks the same scenes the click handlers use: the chrome, then the open tab
// The compose tab's layers panel is checked before the rest because it's drawn on top
import { CANVAS_WIDTH } from '../../constants/uiConstants';
import { isInsideElement } from '../../core/rendering/canvasUtility';
import { hitTest } from '../../core/systems/editor/scene';
import { currentChromeScene } from '../../core/systems/editor/chrome/chromeClickHandler';
import { currentSetupScene } from '../../core/systems/editor/setup/setupClickHandler';
import { currentTimingScene } from '../../core/systems/editor/timing/timingClickHandler';
import { currentComposeScene } from '../../core/systems/editor/compose/composeClickHandler';
import { currentExportScene } from '../../core/systems/editor/export/exportClickHandler';
import { getHitsoundElementAt } from '../../core/systems/editor/compose/hitsoundPanel';
import { isHoldHitsound } from '../../constants/hitsoundConstants';
import { editorKeys } from '../../core/systems/keyboard/keyboardLayoutHelpers';
import { getLayersPanelElementAt } from '../../ui/features/editor/LayersPanelRenderer';
import type { Point } from '../../constants/ui/editorElements';
import type { EditorTabId } from '../../core/systems/editor/chrome/editorChrome';
import type { SetupSceneContext } from '../../core/systems/editor/setup/setupClickHandler';
import type { TimingSceneContext } from '../../core/systems/editor/timing/timingClickHandler';
import type { ComposeSceneContext } from '../../core/systems/editor/compose/composeClickHandler';
import type { ExportClickContext } from '../../core/systems/editor/export/exportClickHandler';
import type { EditorAudioState } from '../../core/systems/editor/editorDocument';
import type { KeyBoundsOf } from '../../core/systems/editor/notes/noteClickHelpers';
import type { NoteHitsound } from '../../types/notes';
import type { LayersPanelElement } from '../../ui/features/editor/LayersPanelRenderer';

// What hover reads: every tab's scene inputs, plus what compose hit-tests itself
interface EditorHoverState extends SetupSceneContext, TimingSceneContext, ComposeSceneContext,
  Pick<ExportClickContext, 'isEditMode' | 'isUploading'> {
  activeTab: EditorTabId;
  audioState: EditorAudioState;
  editorHitsound: NoteHitsound | null | undefined;
  getKeyBounds: KeyBoundsOf;
  layersPanelCollapsed?: boolean;
}

type TabHover = (coords: Point, state: EditorHoverState) => string | null;

const LAYERS_PANEL_IDS: Partial<{ [T in LayersPanelElement['type']]: (lp: Extract<LayersPanelElement, { type: T }>) => string }> = {
  collapse: () => 'layers-collapse',
  tool: (lp) => `layers-tool:${lp.tool}`,
  eye: (lp) => `layers-eye:${lp.layerId}`,
  row: (lp) => `layers-row:${lp.layerId}`,
};

function hitsoundPanelId(coords: Point, editorHitsound: NoteHitsound): string | null {
  const element = getHitsoundElementAt(coords.x, coords.y, CANVAS_WIDTH, isHoldHitsound(editorHitsound));
  if (!element) return null;
  if (element.type === 'sampleSet') return 'sampleSet';
  if (element.type === 'volumeSlider') return element.section ? `${element.section}-volume` : 'volumeSlider';
  if (element.type === 'hitsound') return element.section ? `${element.section}-${element.hitsound}` : element.hitsound;
  return null;
}

function composeHover(coords: Point, state: EditorHoverState): string | null {
  const { mapData, audioState, editorHitsound, getKeyBounds } = state;
  const hit = hitTest(currentComposeScene(state), coords);
  if (hit) return hit.id;
  if (editorHitsound && audioState.duration > 0) {
    const id = hitsoundPanelId(coords, editorHitsound);
    if (id) return id;
  }
  for (const key of editorKeys(mapData)) {
    const bounds = getKeyBounds(key);
    if (bounds && isInsideElement(coords, bounds)) return `key-${key}`;
  }
  return null;
}

const TAB_HOVER: Partial<Record<EditorTabId, TabHover>> = {
  setup: (coords, state) => hitTest(currentSetupScene(state), coords)?.id ?? null,
  timing: (coords, state) => hitTest(currentTimingScene(state), coords)?.id ?? null,
  compose: composeHover,
  export: (coords, state) => hitTest(currentExportScene(state), coords)?.id ?? null,
};

export function editorHoverAt(coords: Point | null | undefined, state: EditorHoverState): string | null {
  if (!coords) return null;
  const { activeTab, setupMode, mapData, audioState, layersPanelCollapsed = false } = state;
  const difficulty = mapData.difficulties?.[mapData.currentDifficulty];

  if (activeTab === 'compose' && difficulty?.layersEnabled) {
    const lp = getLayersPanelElementAt(coords.x, coords.y, CANVAS_WIDTH, {
      layers: difficulty.layers || [], collapsed: layersPanelCollapsed,
    });
    if (lp) return ((LAYERS_PANEL_IDS[lp.type] as ((lp: LayersPanelElement) => string) | undefined) ?? (() => 'layers-panel'))(lp);
  }

  const chrome = hitTest(currentChromeScene({ setupMode, mapData, audioState }), coords);
  if (chrome) return chrome.id;

  return TAB_HOVER[activeTab]?.(coords, state) ?? null;
}
