// Compose tab controls, each drawn at the same rect its hit-test uses
// The rects come from composeTabLayout.ts and UI_ELEMENTS
import { drawText } from "../../../core/rendering/canvasDrawing";
import { UI_ELEMENTS, CANVAS_WIDTH, COLORS, SNAP_INTERVALS } from '../../../constants/uiConstants';
import { getComposeModeButtons, getBlockButton, getTypingSectionButton, getCatchToggleButtons, catchTogglesVisible, goToEndVisible } from '../../../core/systems/editor/compose/composeTabLayout';
import { visibleBlockAction, BLOCK_ACTION_LABELS } from '../../../core/systems/editor/notes/blockEditing';
import { getFont } from '../../../constants/fonts';
import { drawHitsoundControls } from "../../../core/systems/editor/compose/hitsoundPanel";
import { isHoldHitsound } from '../../../constants/hitsoundConstants';
import { drawIconButton } from "../../../core/rendering/canvasIcons";
import settingsManager from "../../../core/managers/settingsManager";
import { drawVolumeSlider, drawRectButton } from './sharedEditorUtils';
import type { Rect } from '../../../constants/ui/editorElements';
import type { ComposeModeId } from '../../../core/systems/editor/compose/composeMode';
import type { EditorAudioState, EditorDifficulty, EditorMapData, ObjectId } from '../../../core/systems/editor/editorDocument';
import type { MapNote, NoteHitsound } from '../../../types/notes';

interface ComposeHeaderState {
  hoveredElement: string | null | undefined;
  audioState: Pick<EditorAudioState, 'duration'>;
  composeMode: ComposeModeId;
  composedNotes: MapNote[];
  mapData: EditorMapData | null;
  selectedNotes: ReadonlySet<ObjectId>;
  typingSectionStart: number | null;
  snapInterval: number;
}

interface ComposeSlidersState {
  hoveredElement: string | null | undefined;
  audioState: Pick<EditorAudioState, 'duration' | 'editorMusicVolume' | 'backgroundOpacity' | 'editorHitsoundVolume'>;
  editorHitsound: NoteHitsound | null;
  selectedNotes: ReadonlySet<ObjectId>;
}

export const drawComposeHeaderAndButtons = (ctx: CanvasRenderingContext2D, { hoveredElement, audioState, composeMode, composedNotes, mapData, selectedNotes, typingSectionStart, snapInterval }: ComposeHeaderState) => {
  drawText(ctx, 'Compose', 50, 250, getFont(32), COLORS.primary, 'left');

  if (mapData) {
    const currentDifficulty = mapData.difficulties[mapData.currentDifficulty];

    if (currentDifficulty) {
      const difficultyText = `${currentDifficulty.name} (${currentDifficulty.composedNotes?.length || 0} notes)`;
      drawText(ctx, difficultyText, 50, 280, getFont(16), COLORS.accent, 'left');
    }
  }

  if (audioState.duration > 0) {
    const currentSnap = SNAP_INTERVALS.find(s => s.divisor === snapInterval);
    const snapText = `Snapping: ${currentSnap ? currentSnap.label : `1/${snapInterval}`}`;
    drawText(ctx, snapText, 50, 305, getFont(14), COLORS.textSecondary, 'left');
  }

  const openDifficulty = mapData?.difficulties?.[mapData?.currentDifficulty];
  const catchNotesEnabledForButton = openDifficulty?.catchNotesEnabled || false;

  const drawRect = (text: string, r: Rect, selected: boolean, hoverKey: string) =>
    drawRectButton(ctx, text, r, selected, hoveredElement === hoverKey);

  for (const button of getComposeModeButtons(openDifficulty)) {
    drawRect(button.label, button.rect, composeMode === button.mode, button.id);
  }

  const blockButtonAction = visibleBlockAction(mapData?.difficulties?.[mapData?.currentDifficulty], selectedNotes);
  if (blockButtonAction) {
    drawRect(BLOCK_ACTION_LABELS[blockButtonAction],
             getBlockButton(), false, 'block-toggle');
  }

  if (audioState.duration > 0) {
    const isRecording = typingSectionStart !== null;
    drawRect(isRecording ? 'End typing section' : 'Create typing section',
             getTypingSectionButton(), isRecording, 'typing-section-toggle');
  }

  if (catchTogglesVisible(catchNotesEnabledForButton, composedNotes, selectedNotes)) {
    const selectedHoldNotes = composedNotes.filter(note => selectedNotes.has(note.id) && note.type === 'hold');
    const { start, end } = getCatchToggleButtons();

    drawRect("Catch start", start, selectedHoldNotes.every(n => n.catchStart), 'toggle-catch-start');
    drawRect("Catch end", end, selectedHoldNotes.every(n => n.catchEnd), 'toggle-catch-end');
  }

  // Clear and Go to Start are drawn by renderComposeTabControlButtons, outside the clip area
};

export const drawComposeSlidersAndHitsound = (ctx: CanvasRenderingContext2D, { hoveredElement, audioState, editorHitsound, selectedNotes }: ComposeSlidersState) => {
  const editorMusicVolume = audioState.editorMusicVolume ?? 1.0;
  const backgroundOpacity = audioState.backgroundOpacity ?? 0.5;
  const editorHitsoundVolume = audioState.editorHitsoundVolume ?? 1.0;

  // Each slider is drawn at the same rect it's hit-tested with
  const drawLabelledSlider = (label: string, rect: Rect, value: number, hoverKey: string) => {
    const textY = rect.y + rect.height / 2;
    drawText(ctx, label, rect.x - 140, textY, getFont(14), COLORS.textSecondary);
    drawVolumeSlider(ctx, rect.x, rect.y, rect.width, rect.height, value, hoveredElement === hoverKey);
    drawText(ctx, `${Math.round(value * 100)}%`, rect.x + rect.width + 20, textY,
             getFont(12), COLORS.textMuted);
  };
  drawLabelledSlider('Music volume:', UI_ELEMENTS.editorMusicVolumeSlider,
                     editorMusicVolume, 'editor-music-volume-slider');
  drawLabelledSlider('Hitsound volume:', UI_ELEMENTS.hitsoundVolumeSlider,
                     editorHitsoundVolume, 'hitsound-volume-slider');
  drawLabelledSlider('Background opacity:', UI_ELEMENTS.backgroundOpacitySlider,
                     backgroundOpacity, 'background-opacity-slider');

  if (editorHitsound && audioState.duration > 0) {
    // Go by the hitsound's structure, not the compose mode, since it might have been turned into a tap
    const isHoldNote = isHoldHitsound(editorHitsound);
    drawHitsoundControls(ctx, CANVAS_WIDTH, editorHitsound, isHoldNote, hoveredElement, selectedNotes);
  }
};

// These are drawn OUTSIDE the content clip area
export const renderComposeTabControlButtons = (
  ctx: CanvasRenderingContext2D, hoveredElement: string | null | undefined,
  difficulty: Pick<EditorDifficulty, 'composedNotes' | 'typingSections' | 'bursts'> | null | undefined, audioState: Pick<EditorAudioState, 'duration'>
) => {
  const clear = UI_ELEMENTS.clearAllNotesButton;
  drawRectButton(ctx, 'Clear all', clear, false, hoveredElement === 'clear-all-notes');

  if (audioState.duration > 0) {
    const start = UI_ELEMENTS.goToStartButton;
    drawIconButton(ctx, 'skip-back', start.x, start.y, start.width, start.height,
                   false, hoveredElement === 'go-to-start');
  }

  if (goToEndVisible(audioState, difficulty)) {
    const end = UI_ELEMENTS.goToEndButton;
    drawIconButton(ctx, 'skip-forward', end.x, end.y, end.width, end.height,
                   false, hoveredElement === 'go-to-end');
  }

  if (audioState.duration > 0) {
    const style = UI_ELEMENTS.timelineStyleToggle;
    drawRectButton(ctx, 'Classic timeline', style, !!settingsManager.get('editor.classicTimeline'), hoveredElement === 'timeline-style-toggle');
  }

  if (audioState.duration > 0) {
    const addBm = UI_ELEMENTS.addBookmarkButton;
    drawRectButton(ctx, 'Add bookmark', addBm, false, hoveredElement === 'add-bookmark');
  }
};
