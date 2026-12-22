// Draws one frame of the compose tab, back to front, so the order below matters
// Time is always read through composeClock
import { CANVAS_WIDTH } from '../../../constants/uiConstants';
import { getNoteFadeDuration } from "../../../core/rendering/noteApproach";
import { findVisibleTypingSection, calculateTypingTextOpacity } from "../../../core/systems/notes/typingSectionTiming";
import { drawLayersPanel, computeLayerMemberCounts } from "./LayersPanelRenderer";
import { isOnHiddenLayer } from "../../../core/systems/editor/compose/layerHelpers";
import { composeVisualOffsetMs, composeVisualTime, composeWindowNotes } from "../../../core/systems/editor/compose/composeClock";
import { memoByArray } from "../../../core/systems/editor/notes/noteTimeIndex";
import { computeKeyboardLayout } from "../../../core/systems/keyboard/customKeyboardLayout";
import { keyboardLayoutSettings } from "../../../core/systems/keyboard/keyboardLayoutHelpers";
import settingsManager from "../../../core/managers/settingsManager";
import { drawBurstHighlights, drawBurstCounters } from '../gameplay/burstDraw';
import { layoutTypingText, drawTypingTextBox } from "../../../core/rendering/typingTextLayout";
import { audioManager } from '../../../core/managers/audioManager';
import { getSimultaneityIndexCached } from '../../../core/systems/notes/noteSimultaneity';
import { drawComposeHeaderAndButtons, drawComposeSlidersAndHitsound } from './composeTabControls';
import { drawComposeApproachCircles, drawComposeBlocks, drawComposeKeys, drawComposeBlockApproaches, drawSelectedKeyMarkers } from './composeKeyboardDrawing';
import type { ComposeModeId } from '../../../core/systems/editor/compose/composeMode';
import type { EditorAudioState, EditorMapData, ObjectId } from '../../../core/systems/editor/editorDocument';
import type { KeyPressAnimation } from '../../../core/systems/gameplay/inputKeys';
import type { SkinContextValue } from '../../../hooks/useSkin';
import type { MapNote, MapTypingSection, Layer, NoteHitsound } from '../../../types/notes';
import type { ComposeKeyboardFrame } from './composeKeyboardDrawing';
import type { LayerDragFeedback, LayerToolEnabled } from './LayersPanelRenderer';

// The open difficulty's layers, plus how this session is showing them (EditorRenderer)
interface ComposeLayersState {
  enabled: boolean;
  layers?: readonly Layer[];
  activeLayerId?: string;
  hiddenLayerIds?: ReadonlySet<string>;
  collapsed?: boolean;
  toolEnabled?: LayerToolEnabled;
  drag?: LayerDragFeedback | null;
}

interface ComposeTabState {
  hoveredElement: string | null | undefined;
  audioState: EditorAudioState;
  pressedKeys?: ReadonlySet<string>;
  composeMode?: ComposeModeId;
  composedNotes?: MapNote[];
  mapData?: EditorMapData | null;
  selectedNotes?: ReadonlySet<ObjectId>;
  typingSectionStart?: number | null;
  typingSections?: MapTypingSection[];
  editorHitsound?: NoteHitsound | null;
  skinContext?: SkinContextValue | null;
  snapInterval?: number;
  keyPressAnimations?: Record<string, KeyPressAnimation>;
  selectedTypingSections?: ReadonlySet<ObjectId> | null;
  layersState?: ComposeLayersState | null;
}

const drawTypingSectionText = (
  ctx: CanvasRenderingContext2D, section: MapTypingSection, currentTime: number,
  selectedTypingSections: ReadonlySet<ObjectId> | null = null
) => {
  const opacity = calculateTypingTextOpacity(section, currentTime, settingsManager.get('visual.typingFadeDuration'));

  if (opacity <= 0) return;

  ctx.save();
  ctx.globalAlpha = opacity;

  const layout = layoutTypingText(ctx, section.text!);
  const isSelected = selectedTypingSections && selectedTypingSections.has(section.id);
  drawTypingTextBox(ctx, layout, isSelected
    ? { fillStyle: 'rgba(251, 191, 36, 0.9)', strokeStyle: '#f59e0b' } // Yellow/orange when it's selected
    : {});

  ctx.fillStyle = '#ffffff';
  // It's laid out from a string, so the lines are strings too
  (layout.lines as string[]).forEach((line, index) => {
    const lineY = layout.firstLineY + (index * layout.lineHeight);
    ctx.fillText(line, layout.textX, lineY);
  });

  ctx.restore();
};

// Memoized, since these only change when the notes or sections do (each change is a new array)
const cachedLayerMemberCounts = memoByArray(computeLayerMemberCounts);

// The background and video are drawn by the main render function, before the game transform
export const renderComposeTab = (ctx: CanvasRenderingContext2D, {
  hoveredElement,
  audioState,
  pressedKeys = new Set(),
  composeMode = "regular",
  composedNotes = [],
  mapData = null,
  selectedNotes = new Set(),
  typingSectionStart = null,
  typingSections = [],
  editorHitsound = null,
  skinContext = null,
  snapInterval = 4,
  keyPressAnimations = {},
  selectedTypingSections = null,
  layersState = null,
}: ComposeTabState) => {
  drawComposeHeaderAndButtons(ctx, { hoveredElement, audioState, composeMode, composedNotes, mapData, selectedNotes, typingSectionStart, snapInterval });

  const currentTime = audioManager.getCurrentTime() || 0;

  drawComposeSlidersAndHitsound(ctx, { hoveredElement, audioState, editorHitsound, selectedNotes });

  const currentDiffData = mapData?.difficulties?.[mapData?.currentDifficulty];
  const customKeysConfig = {
    customKeysEnabled: currentDiffData?.customKeysEnabled || false,
    numberRowEnabled: currentDiffData?.numberRowEnabled || false,
    spacebarEnabled: currentDiffData?.spacebarEnabled || false,
  };

  const keyboardSettings = keyboardLayoutSettings();
  const currentLayoutId = keyboardSettings.layout;
  const kb = computeKeyboardLayout({
    settings: keyboardSettings,
    customKeysConfig,
    context: 'editor'
  });

  // Uses the same visual clock as the approach circles (see composeClock)
  const approachRate = settingsManager.get('visual.approachRate') || 1.3;
  const fadeDuration = getNoteFadeDuration();
  const visualOffsetMs = composeVisualOffsetMs();
  const visualTime = composeVisualTime(currentTime);
  // Hidden layers are left out completely, which also means you can't click them
  const nearbyNotes = composeWindowNotes(composedNotes, visualTime, approachRate, fadeDuration)
    .filter(n => !isOnHiddenLayer(n, layersState?.enabled, layersState?.hiddenLayerIds));

  const notesByKey = new Map<string, MapNote[]>();
  nearbyNotes.forEach(note => {
    const keyNotes = notesByKey.get(note.key);
    if (keyNotes) keyNotes.push(note);
    else notesByKey.set(note.key, [note]);
  });

  // Simultaneity is checked over ALL notes, or a hold end only
  // turns simultaneous once its partner scrolls into view
  const simultaneityIndex = getSimultaneityIndexCached(composedNotes);

  const timingPoints = mapData?.difficulties?.[mapData.currentDifficulty]?.timingPoints || [];

  // Everything the keyboard drawing code reads this frame
  const kbFrame: ComposeKeyboardFrame = {
    audioState, hoveredElement, pressedKeys, keyPressAnimations, skinContext,
    composedNotes, selectedNotes, nearbyNotes, notesByKey, simultaneityIndex, timingPoints,
    kb, currentLayoutId, currentTime, visualOffsetMs, approachRate,
  };

  drawComposeKeys(ctx, kbFrame);

  // Burst notes: highlight their keys here, then draw their counters on top of everything further down
  const burstDraw = {
    views: (currentDiffData?.bursts || [])
      .filter(b => !isOnHiddenLayer(b, layersState?.enabled, layersState?.hiddenLayerIds))
      .map(burst => ({ burst, selected: selectedNotes.has(burst.id) })),
    kb, layoutId: currentLayoutId, currentTime: visualTime, fade: settingsManager.get('visual.burstFadeDuration') ?? 0.2,
  };
  if (audioState.duration > 0) drawBurstHighlights(ctx, burstDraw);

  drawComposeBlocks(ctx, kbFrame);

  drawComposeApproachCircles(ctx, kbFrame);

  drawComposeBlockApproaches(ctx, kbFrame);

  if (audioState.duration > 0) drawBurstCounters(ctx, burstDraw);

  drawSelectedKeyMarkers(ctx, kbFrame);

  if (audioState.duration > 0 && typingSections.length > 0) {
    // Uses the visual clock, same as the notes and gameplay's typing text
    const visibleTypingSection = findVisibleTypingSection(typingSections, visualTime, settingsManager.get('visual.typingFadeDuration'));
    if (visibleTypingSection && !isOnHiddenLayer(visibleTypingSection, layersState?.enabled, layersState?.hiddenLayerIds)) {
      drawTypingSectionText(ctx, visibleTypingSection, visualTime, selectedTypingSections);
    }
  }

  if (layersState?.enabled) {
    drawLayersPanel(ctx, CANVAS_WIDTH, {
      layers: layersState.layers || [],
      activeLayerId: layersState.activeLayerId,
      hiddenLayerIds: layersState.hiddenLayerIds || new Set(),
      collapsed: layersState.collapsed,
      toolEnabled: layersState.toolEnabled || {},
      drag: layersState.drag,
      memberCounts: cachedLayerMemberCounts(composedNotes, typingSections),
    }, hoveredElement);
  }
};
