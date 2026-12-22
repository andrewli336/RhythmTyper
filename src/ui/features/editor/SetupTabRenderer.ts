import { drawText, drawInput } from "../../../core/rendering/canvasDrawing";
import { formatTime } from '../../../lib/utils/ui/formatTime';
import { drawIconButton } from "../../../core/rendering/canvasIcons";
import { drawKeyboardShortcuts } from "../../../core/rendering/canvasEditorControls";
import { UI_ELEMENTS, CANVAS_WIDTH, CANVAS_HEIGHT, COLORS, LANGUAGE_OPTIONS, MANUAL_SETUP_LAYOUT } from '../../../constants/uiConstants';
import { getExplicitCheckboxRect, getHitsoundsDownloadRect, getCustomOptionRect } from '../../../core/systems/editor/setup/setupTabLayout';
import { CUSTOM_OPTIONS } from '../../../core/systems/editor/setup/customOptions';
import { getFont } from '../../../constants/fonts';
import { drawVolumeSlider, drawDifficultyManagement, drawChoiceCard, drawEditorCheckbox, drawRectButton } from './sharedEditorUtils';
import { editorAudio, editorBackground, editorVideo, canRemoveVideo } from "../../../core/systems/editor/editorFiles";
import type { Rect } from '../../../constants/ui/editorElements';
import type { EditorAudioState, EditorFile, EditorMapData } from '../../../core/systems/editor/editorDocument';
import type { InputValues } from '../../../core/systems/editor/setup/hitsoundDownloadHelpers';
import type { SetupMode } from '../../../core/systems/editor/setup/setupTabLayout';

type Hovered = string | null | undefined;

const L = MANUAL_SETUP_LAYOUT;
const box = (rect: Rect): [number, number, number, number] => [rect.x, rect.y, rect.width, rect.height];

const fileLabel = (file: EditorFile, fallback: string, max: number) => {
  const name = (file as { name?: string }).name || file;
  const str = typeof name === 'string' ? name : fallback;
  return str.length > max ? str.substring(0, max - 3) + '...' : str;
};

// The ✕ to the left of the button that removes a difficulty's own file (or the video)
const drawRemoveButton = (ctx: CanvasRenderingContext2D, rect: Rect, hovered: boolean) => drawIconButton(ctx, 'close', ...box(rect), false, hovered);

const drawLabel = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string = COLORS.textSecondary) => drawText(ctx, text, x, y, getFont(16), color);

// Greys out a control you can't use yet
const drawDisabledOverlay = (ctx: CanvasRenderingContext2D, rect: Rect) => {
  ctx.save();
  ctx.fillStyle = 'rgba(26, 26, 46, 0.7)';
  ctx.fillRect(...box(rect));
  ctx.restore();
};

const SETUP_CHOICES: readonly [string, string, Rect, string][] = [
  ['Upload .osz file', 'Use existing map', UI_ELEMENTS.setupChoiceOsz, 'setup-choice-osz'],
  ['Upload .rtm file', 'Edit existing RTM', UI_ELEMENTS.setupChoiceRtm, 'setup-choice-rtm'],
  ['Manual setup', 'Start from scratch', UI_ELEMENTS.setupChoiceManual, 'setup-choice-manual']
];

const renderSetupChoice = (ctx: CanvasRenderingContext2D, hoveredElement: Hovered) => {
  drawText(ctx, 'Choose setup method', UI_ELEMENTS.setupChoiceTitle.x, UI_ELEMENTS.setupChoiceTitle.y,
           getFont(32), COLORS.primary, 'center');
  for (const [title, subtitle, rect, id] of SETUP_CHOICES) {
    drawChoiceCard(ctx, title, subtitle, null, ...box(rect), hoveredElement === id);
  }
  drawKeyboardShortcuts(ctx);
};

const renderManualMode = (
  ctx: CanvasRenderingContext2D, mapData: EditorMapData, inputFocus: string | null, inputValues: InputValues | null | undefined,
  audioState: Pick<EditorAudioState, 'duration'>, hoveredElement: Hovered
) => {
  if (!ctx || !mapData || !mapData.difficulties || !mapData.metadata) {
    if (ctx) {
      drawText(ctx, 'Error: Invalid map data', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2,
               getFont(18), COLORS.error, 'center');
    }
    return;
  }

  const { metadata } = mapData;
  // The same test the scene uses to enable Description and Tags
  const hasAudio = !!metadata.audioFile;

  // Description and tags stay disabled until there's audio
  // They're edited in an HTML input (useHtmlInputDialog), so they show the saved value
  const drawTextField = (label: string, stored: string | undefined, placeholder: string, rect: Rect, y: number, needsAudio = false) => {
    const disabled = needsAudio && !hasAudio;
    drawLabel(ctx, label, L.leftColumnX, y - L.labelAboveInput, disabled ? COLORS.textMuted : COLORS.textSecondary);
    if (disabled) {
      ctx.save();
      ctx.globalAlpha = 0.5;
    }
    drawInput(ctx, stored, disabled ? 'Upload audio file first' : placeholder, ...box(rect));
    if (disabled) ctx.restore();
  };

  drawRectButton(ctx, '← Back to choice', UI_ELEMENTS.setupBackToChoice, false, hoveredElement === 'setup-back-to-choice');

  drawDifficultyManagement(ctx, mapData, hoveredElement);

  drawText(ctx, 'Map information', L.leftColumnX, L.sectionHeaders.mapInfo, getFont(20), COLORS.textSecondary);

  drawTextField('Song title:', metadata.title, 'Enter song title', UI_ELEMENTS.titleInput, L.inputs.title);
  drawTextField('Artist:', metadata.artist, 'Enter artist name', UI_ELEMENTS.artistInput, L.inputs.artist);

  drawLabel(ctx, 'Language:', L.leftColumnX, L.inputs.language - L.labelAboveInput);
  const currentLanguage = metadata.language || 'instrumental';
  const languageLabel = LANGUAGE_OPTIONS.find(opt => opt.value === currentLanguage)?.label || 'Instrumental';
  drawRectButton(ctx, languageLabel + ' ▼', UI_ELEMENTS.languageDropdown, false, hoveredElement === 'language-dropdown');

  // The same rect the click and hover code tests against
  const { x: checkboxX, y: checkboxY, width: checkboxSize } = getExplicitCheckboxRect();

  // This one's label sits on the LEFT, unlike the other five
  drawEditorCheckbox(ctx, {
    x: checkboxX, y: checkboxY, size: checkboxSize,
    label: 'Explicit', labelX: checkboxX - 70, labelFont: getFont(16),
    checked: metadata.explicit || false, hovered: hoveredElement === 'explicit-checkbox',
  });

  drawTextField('Description:', metadata.description, 'Enter map description (optional)',
                UI_ELEMENTS.descriptionInput, L.inputs.description, true);
  drawTextField('Tags:', metadata.tags, 'Enter tags separated by spaces',
                UI_ELEMENTS.tagsInput, L.inputs.tags, true);

  const currentDiff = mapData.difficulties[mapData.currentDifficulty];
  const drawDifficultyCheckbox = (label: string, y: number, checked: boolean, id: string) => drawEditorCheckbox(ctx, {
    x: L.leftColumnX, y, size: L.checkboxSize,
    label, labelX: L.leftColumnX + L.checkboxSize + 10, labelFont: getFont(16),
    checked, hovered: hoveredElement === id,
  });
  const customKeysEnabled = currentDiff?.customKeysEnabled || false;
  drawDifficultyCheckbox('Layers', L.inputs.layersCheckbox, currentDiff?.layersEnabled || false, 'layers-checkbox');
  drawDifficultyCheckbox('Custom (Unranked)', L.inputs.customKeysCheckbox, customKeysEnabled, 'custom-keys-checkbox');

  if (customKeysEnabled) {
    CUSTOM_OPTIONS.forEach((option, index) => {
      const rect = getCustomOptionRect(index);
      drawEditorCheckbox(ctx, {
        x: rect.x, y: rect.y, size: rect.height,
        label: option.label, labelX: rect.x + rect.height + 10, labelFont: getFont(14),
        checked: currentDiff?.[option.flag], hovered: hoveredElement === option.id,
      });
    });
  }

  drawText(ctx, 'Media files', L.rightColumnX, L.rightColumn.mediaFiles, getFont(20), COLORS.textSecondary);

  // The open difficulty's song, using its own if it has one
  const song = editorAudio(mapData);
  drawLabel(ctx, song.own ? 'Audio file (this difficulty):' : 'Audio file:', L.rightColumnX, L.rightColumn.audio - L.labelAboveInput);
  drawRectButton(ctx, 'Select audio file', UI_ELEMENTS.audioUploadButton, false, hoveredElement === 'upload-audio');
  if (song.audioFile) {
    drawText(ctx, `✓ ${fileLabel(song.audioFile, 'Audio loaded', 30)}`, L.statusTextX, L.rightColumn.audioFileName, getFont(14), COLORS.accent);
    drawText(ctx, formatTime(song.duration), L.statusTextX, L.rightColumn.audioDuration, getFont(12), COLORS.textSecondary);
  }
  if (song.own) drawRemoveButton(ctx, UI_ELEMENTS.audioRemoveButton, hoveredElement === 'remove-audio');

  // The open difficulty's background, using its own if it has one
  const background = editorBackground(mapData);
  drawLabel(ctx, background.own ? 'Background (this difficulty):' : 'Background image:', L.mediaLabelsX, L.rightColumn.backgroundLabel);
  drawRectButton(ctx, 'Select background', UI_ELEMENTS.backgroundImageUploadButton, false, hoveredElement === 'upload-background');
  if (background.file) {
    drawText(ctx, `✓ ${fileLabel(background.file, 'Background loaded', 25)}`, L.statusTextX, L.rightColumn.backgroundStatus, getFont(14), COLORS.accent);
  } else {
    drawText(ctx, 'Required', L.statusTextX, L.rightColumn.backgroundStatus, getFont(12), COLORS.error);
  }
  if (background.own) drawRemoveButton(ctx, UI_ELEMENTS.backgroundRemoveButton, hoveredElement === 'remove-background');

  // Once the difficulty has its own song, it doesn't get the mapset's video
  const video = editorVideo(mapData);
  drawLabel(ctx, video.own ? 'Video (this difficulty):' : 'Video background:', L.mediaLabelsX, L.rightColumn.videoLabel);
  drawRectButton(ctx, 'Select video', UI_ELEMENTS.videoUploadButton, false, hoveredElement === 'upload-video');
  if (video.file) {
    drawText(ctx, `✓ ${fileLabel(video.file, 'Video loaded', 25)}`, L.statusTextX, L.rightColumn.videoStatus, getFont(14), COLORS.accent);
    if (canRemoveVideo(mapData)) drawRemoveButton(ctx, UI_ELEMENTS.videoRemoveButton, hoveredElement === 'remove-video');
    drawText(ctx, 'Offset:', UI_ELEMENTS.videoOffsetInput.x - 55, L.rightColumn.videoLabel, getFont(14), COLORS.textSecondary);
    drawInput(ctx, video.startTime.toString(), 'ms', ...box(UI_ELEMENTS.videoOffsetInput));
  } else {
    drawText(ctx, 'Optional', L.statusTextX, L.rightColumn.videoStatus, getFont(12), COLORS.textMuted);
  }

  const hitsoundButton = UI_ELEMENTS.hitsoundUploadButton;
  drawLabel(ctx, 'Custom hitsounds:', L.mediaLabelsX, hitsoundButton.y + L.hitsoundsLabelYOffset);
  drawRectButton(ctx, 'Upload .zip', hitsoundButton, false, hoveredElement === 'upload-hitsounds');
  drawRectButton(ctx, 'Download defaults', getHitsoundsDownloadRect(), false, hoveredElement === 'download-default-hitsounds');
  drawText(ctx, 'Expects 15 audio files (.wav/.ogg/.mp3/.m4a)',
           L.hitsoundsHelpTextX, hitsoundButton.y + hitsoundButton.height + L.hitsoundsHelpTextYOffset, getFont(12), COLORS.textMuted, 'left');

  drawText(ctx, 'Settings', L.rightColumnX, L.settings.header, getFont(20), COLORS.textSecondary);

  const previewTimeMs = song.previewTime;
  const { previewTimeSetButton: setButton, previewTimePlayButton: playButton } = UI_ELEMENTS;
  drawLabel(ctx, `Preview: ${previewTimeMs === -1 ? 'Not set' : `${previewTimeMs}ms`}`, L.mediaLabelsX, setButton.y + setButton.height / 2 + 5);

  const canSetPreviewTime = audioState.duration > 0;
  const canPlayPreview = audioState.duration > 0 && previewTimeMs > -1;
  drawRectButton(ctx, canSetPreviewTime ? 'Set to current' : 'No audio', setButton, false, hoveredElement === 'set-preview-time' && canSetPreviewTime);
  drawRectButton(ctx, canPlayPreview ? 'Play from preview' : 'No preview set', playButton, false, hoveredElement === 'play-preview-time' && canPlayPreview);
  if (!canSetPreviewTime) drawDisabledOverlay(ctx, setButton);
  if (!canPlayPreview) drawDisabledOverlay(ctx, playButton);

  const od = currentDiff?.overallDifficulty ?? 0;
  drawLabel(ctx, 'Overall difficulty (OD):', L.rightColumnX, L.settings.odText);

  const { x: sliderX, y: sliderY, width: sliderWidth, height: sliderHeight } = UI_ELEMENTS.odSlider;
  drawVolumeSlider(ctx, sliderX, sliderY, sliderWidth, sliderHeight, od / 9, hoveredElement === 'od-slider', true);
  drawText(ctx, od.toFixed(1), sliderX - 40, sliderY + sliderHeight / 2 + 5, getFont(16), COLORS.accent);
  // The OD box is the one field typed into on the canvas, showing what you type while focused
  const odFocused = inputFocus === 'od';
  drawInput(ctx, odFocused ? (inputValues?.od || '') : od.toFixed(1), 'OD', ...box(UI_ELEMENTS.odValueInput), odFocused);

  // A tick and a number under each whole OD value
  for (let i = 0; i <= 9; i += 1) {
    const markerX = sliderX + (i / 9) * sliderWidth;
    const markerY = sliderY + sliderHeight + 5;
    drawText(ctx, i.toString(), markerX, markerY + 10, getFont(12), COLORS.textMuted, 'center');

    ctx.save();
    ctx.strokeStyle = COLORS.textMuted;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(markerX, markerY);
    ctx.lineTo(markerX, markerY + 3);
    ctx.stroke();
    ctx.restore();
  }

  drawKeyboardShortcuts(ctx);
};

export const renderSetupTab = (
  ctx: CanvasRenderingContext2D, mapData: EditorMapData, inputFocus: string | null, inputValues: InputValues | null | undefined,
  audioState: Pick<EditorAudioState, 'duration'>, hoveredElement: Hovered, setupMode: SetupMode
) => {
  if (setupMode === 'choice') renderSetupChoice(ctx, hoveredElement);
  else renderManualMode(ctx, mapData, inputFocus, inputValues, audioState, hoveredElement);
};
