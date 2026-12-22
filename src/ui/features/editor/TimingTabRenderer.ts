import { drawText, drawInput, drawSimpleMetronome, drawRoundedRect } from "../../../core/rendering/canvasDrawing";
import { editorAudio } from "../../../core/systems/editor/editorFiles";
import { drawIconButton } from "../../../core/rendering/canvasIcons";
import { UI_ELEMENTS, CANVAS_WIDTH, CANVAS_HEIGHT, COLORS, METRONOME } from '../../../constants/uiConstants';
import { audioManager } from "../../../core/managers/audioManager";
import settingsManager from "../../../core/managers/settingsManager";
import { getFont } from '../../../constants/fonts';
import { drawVolumeSlider, drawRectButton } from './sharedEditorUtils';
import { getSnapButtonRects } from "../../../core/systems/editor/timing/timingTabLayout";
import { hasTimedContent } from "../../../core/systems/editor/timing/timingHelpers";
import { getTimingPointRowPosition, getTimingPointRowRect, getTimingPointDeleteRect, getTimingPointsListMetrics } from "../../../core/systems/editor/timing/timingPointLayout";
import type { EditorAudioState, EditorMapData } from '../../../core/systems/editor/editorDocument';
import type { SetupMode } from '../../../core/systems/editor/setup/setupTabLayout';
import type { TimingPoint } from '../../../types/notes';

interface TimingTabState {
  mapData: EditorMapData;
  audioState: EditorAudioState;
  hoveredElement: string | null | undefined;
  timingPoints: readonly TimingPoint[] | null | undefined;
  setupMode: SetupMode;
  snapInterval?: number;
  showTimeSpacing?: boolean;
  timingPointsScrollOffset?: number;
  selectedTimingPointIndex?: number | null;
  showTimingPointsInTimeline?: boolean;
  selectedTimingPointIndices?: ReadonlySet<number> | null;
}

export const renderTimingTab = (ctx: CanvasRenderingContext2D, {
  mapData, audioState, hoveredElement, timingPoints, setupMode, snapInterval = 4,
  showTimeSpacing = false, timingPointsScrollOffset = 0, selectedTimingPointIndex = null,
  showTimingPointsInTimeline = false, selectedTimingPointIndices = null
}: TimingTabState) => {
  // A temporary state while an RTM loads, before the timing points are filled in
  if (!timingPoints || timingPoints.length === 0) {
    drawText(ctx, 'Loading timing data…', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2,
             getFont(18), COLORS.textMuted, 'center');
    return;
  }

  // With several points selected the fields show "-"
  // Otherwise displayIndex is the selected point, or the anchor, which is the first by default
  const selectedCount = selectedTimingPointIndices?.size ?? 0;
  const multiSelected = selectedCount > 1;
  const displayIndex = selectedTimingPointIndices?.size === 1
    ? [...selectedTimingPointIndices][0]
    : (selectedTimingPointIndex ?? 0);

  if (multiSelected) {
    const editingText = `Editing ${selectedCount} timing points`;
    drawText(ctx, editingText, UI_ELEMENTS.bpmLabel.x, UI_ELEMENTS.bpmLabel.y - 38, getFont(14), COLORS.primary);
  } else if (timingPoints[displayIndex]) {
    const editingPoint = timingPoints[displayIndex];
    const editingText = `Editing timing point ${displayIndex + 1} at ${editingPoint.time.toFixed(1)}s`;
    drawText(ctx, editingText, UI_ELEMENTS.bpmLabel.x, UI_ELEMENTS.bpmLabel.y - 38, getFont(14), COLORS.primary);
  }

  drawText(ctx, 'BPM:', UI_ELEMENTS.bpmLabel.x, UI_ELEMENTS.bpmLabel.y, getFont(18), COLORS.textSecondary);

  drawRectButton(ctx, '−', UI_ELEMENTS.bpmDecrease, false, hoveredElement === 'bpm-decrease');

  const bpmValue = multiSelected ? '-' : (timingPoints[displayIndex]?.bpm ?? 0).toString();
  drawInput(ctx, bpmValue, 'BPM',
            UI_ELEMENTS.bpmInput.x, UI_ELEMENTS.bpmInput.y,
            UI_ELEMENTS.bpmInput.width, UI_ELEMENTS.bpmInput.height,
            false);

  drawRectButton(ctx, '+', UI_ELEMENTS.bpmIncrease, false, hoveredElement === 'bpm-increase');

  drawRectButton(ctx, '−0.1', UI_ELEMENTS.bpmFineDec, false, hoveredElement === 'bpm-fine-dec');
  drawRectButton(ctx, '+0.1', UI_ELEMENTS.bpmFineInc, false, hoveredElement === 'bpm-fine-inc');

  drawText(ctx, 'Offset (ms):', UI_ELEMENTS.offsetLabel.x, UI_ELEMENTS.offsetLabel.y, getFont(18), COLORS.textSecondary);

  drawRectButton(ctx, '−', UI_ELEMENTS.offsetDecrease, false, hoveredElement === 'offset-decrease');

  const offsetValue = multiSelected ? '-' : Math.round((timingPoints[displayIndex]?.time ?? 0) * 1000).toString();
  drawInput(ctx, offsetValue, 'Offset',
            UI_ELEMENTS.offsetInput.x, UI_ELEMENTS.offsetInput.y,
            UI_ELEMENTS.offsetInput.width, UI_ELEMENTS.offsetInput.height,
            false);

  drawRectButton(ctx, '+', UI_ELEMENTS.offsetIncrease, false, hoveredElement === 'offset-increase');

  drawRectButton(ctx, '−1ms', UI_ELEMENTS.offsetFineDec, false, hoveredElement === 'offset-fine-dec');
  drawRectButton(ctx, '+1ms', UI_ELEMENTS.offsetFineInc, false, hoveredElement === 'offset-fine-inc');

  const currentTimeSignature = timingPoints[displayIndex]?.timeSignature || [4, 4];
  const numerator = multiSelected ? '-' : currentTimeSignature[0].toString();
  const denominator = multiSelected ? '-' : currentTimeSignature[1].toString();

  const timeSigLabelEl = UI_ELEMENTS.timeSignatureLabel;
  const numeratorInputEl = UI_ELEMENTS.timeSignatureNumeratorInput;
  const denominatorInputEl = UI_ELEMENTS.timeSignatureDenominatorInput;
  const separatorEl = UI_ELEMENTS.timeSignatureSeparator;

  drawText(ctx, 'Time signature:', timeSigLabelEl.x, timeSigLabelEl.y, getFont(16), COLORS.text);

  drawInput(ctx, numerator, 'Numerator',
            numeratorInputEl.x, numeratorInputEl.y,
            numeratorInputEl.width, numeratorInputEl.height,
            false);

  drawText(ctx, '/', separatorEl.x, separatorEl.y, getFont(18), COLORS.textSecondary, 'center');

  drawInput(ctx, denominator, 'Denominator',
            denominatorInputEl.x, denominatorInputEl.y,
            denominatorInputEl.width, denominatorInputEl.height,
            false);

  if (setupMode !== 'choice') {
    const currentTime = audioManager.getCurrentTime() || 0;

    const addTimingHovered = hoveredElement === 'add-timing-point';
    const addButtonText = currentTime > 0 ?
      `+ Add timing point at ${currentTime.toFixed(1)}s` :
      '+ Add timing point (play audio first)';
    drawRectButton(ctx, addButtonText, UI_ELEMENTS.addTimingPointButton, false, addTimingHovered);

    const { columnWidth, startX, maxVisibleWidth, listHeight, canScrollLeft, canScrollRight, leftButton, rightButton } =
      getTimingPointsListMetrics(timingPoints.length, timingPointsScrollOffset);

    if (canScrollLeft) {
      drawIconButton(ctx, 'chevron-left', leftButton.x, leftButton.y, leftButton.width, leftButton.height,
                     false, hoveredElement === 'timing-scroll-left');
    }

    if (canScrollRight) {
      drawIconButton(ctx, 'chevron-right', rightButton.x, rightButton.y, rightButton.width, rightButton.height,
                     false, hoveredElement === 'timing-scroll-right');
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(startX, UI_ELEMENTS.timingPointsStartY - 15, maxVisibleWidth, listHeight + 10);
    ctx.clip();

    timingPoints.forEach((point, index) => {
      const { x, y } = getTimingPointRowPosition(index, timingPointsScrollOffset);

      if (x + columnWidth < startX || x > startX + maxVisibleWidth) {
        return;
      }

      const timeText = `${point.time.toFixed(1)}s`;
      const bpmText = `${point.bpm.toFixed(1)} BPM`;
      const offsetText = `${Math.round(point.time * 1000)}ms`;
      const timeSigText = `${point.timeSignature![0]}/${point.timeSignature![1]}`;

      const isSelected = selectedTimingPointIndices && selectedCount > 0
        ? selectedTimingPointIndices.has(index)
        : index === selectedTimingPointIndex;

      const isActive = currentTime >= point.time &&
                      (index === timingPoints.length - 1 || currentTime < timingPoints[index + 1].time);

      const textColor = isSelected ? COLORS.primary : (isActive ? COLORS.accent : COLORS.textSecondary);

      if (isSelected) {
        const rect = getTimingPointRowRect(x, y);
        ctx.save();

        ctx.fillStyle = 'rgba(251, 191, 36, 0.15)';
        ctx.beginPath();
        ctx.roundRect(rect.x, rect.y, rect.width, rect.height, 6);
        ctx.fill();

        ctx.strokeStyle = COLORS.primary;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      drawText(ctx, `${index + 1}.`, x + 20, y, getFont(14, 'normal', 'mono'), textColor);
      drawText(ctx, timeText, x + 50, y, getFont(13, 'normal', 'mono'), textColor);
      drawText(ctx, bpmText, x + 130, y, '13px monospace', textColor);
      drawText(ctx, offsetText, x + 220, y, '12px monospace', textColor);
      drawText(ctx, timeSigText, x + 285, y, '12px monospace', textColor);

      const deleteHovered = hoveredElement === `delete-timing-${index}`;
      const deleteRect = getTimingPointDeleteRect(x, y);
      drawIconButton(ctx, 'close',
                 deleteRect.x, deleteRect.y, deleteRect.width, deleteRect.height,
                 false, deleteHovered);
    });

    ctx.restore();
  }

  const metronomeHovered = hoveredElement === 'metronome-toggle';
  const metronomeText = audioState.metronomeEnabled ? 'Metronome on' : 'Metronome off';
  drawRectButton(ctx, metronomeText, UI_ELEMENTS.timingMetronomeToggle, audioState.metronomeEnabled, metronomeHovered);

  const downbeatHovered = hoveredElement === 'metronome-downbeat-toggle';
  const downbeatText = audioState.downbeatEnabled ? '1st beat on' : '1st beat off';
  const downbeatTooltip = audioState.downbeatEnabled ? 'Stress on 1st beat: on' : 'Stress on 1st beat: off';
  drawRectButton(ctx, downbeatText, UI_ELEMENTS.timingMetronomeDownbeatToggle, audioState.downbeatEnabled, downbeatHovered);

  if (audioState.metronomeEnabled) {
    drawText(ctx, 'Metronome volume:', UI_ELEMENTS.metronomeVolumeText.x, UI_ELEMENTS.metronomeVolumeText.y, getFont(14), COLORS.textSecondary);

    const volumeHovered = hoveredElement === 'metronome-volume';
    const volume = audioState.metronomeVolume || METRONOME.defaultVolume;
    drawVolumeSlider(ctx, UI_ELEMENTS.timingMetronomeVolumeSlider.x, UI_ELEMENTS.timingMetronomeVolumeSlider.y, UI_ELEMENTS.timingMetronomeVolumeSlider.width, UI_ELEMENTS.timingMetronomeVolumeSlider.height, volume, volumeHovered);

    drawText(ctx, `${Math.round(volume * 100)}%`, UI_ELEMENTS.metronomeVolumePercent.x, UI_ELEMENTS.metronomeVolumePercent.y, getFont(12), COLORS.textMuted);
  }

  if (downbeatHovered) {
    drawText(ctx, downbeatTooltip, UI_ELEMENTS.metronomeDownbeatTooltip.x, UI_ELEMENTS.metronomeDownbeatTooltip.y, getFont(12), COLORS.accent, 'center');
  }

  if (audioState.duration > 0) {
    drawText(ctx, 'Beat snap divisor:', UI_ELEMENTS.snapIntervalLabel.x, UI_ELEMENTS.snapIntervalLabel.y, getFont(16), COLORS.text, 'left');

    const snapButtons = getSnapButtonRects();
    const isCustomActive = !snapButtons.some(b => b.divisor === snapInterval);
    snapButtons.forEach((button) => {
      const { x: buttonX, y: buttonY, width: buttonWidth, height: buttonHeight } = button;
      const isCustom = button.divisor === null;
      const isSelected = isCustom ? isCustomActive : snapInterval === button.divisor;
      const isHovered = hoveredElement === button.id;

      if (isSelected) {
        drawRoundedRect(ctx, buttonX, buttonY, buttonWidth, buttonHeight, 5, COLORS.primary);

        ctx.strokeStyle = COLORS.accent;
        ctx.lineWidth = 2;
        ctx.strokeRect(buttonX, buttonY, buttonWidth, buttonHeight);
      } else {
        drawRoundedRect(ctx, buttonX, buttonY, buttonWidth, buttonHeight, 5, isHovered ? COLORS.hover : COLORS.secondary);
      }

      const label = isCustom && isCustomActive ? `1/${snapInterval}` : button.label;
      drawText(ctx, label, buttonX + buttonWidth/2, buttonY + buttonHeight/2 + 1,
               getFont(13), isSelected ? '#ffffff' : COLORS.text, 'center');
    });

    const previewHovered = hoveredElement === 'snap-preview' && !audioManager.isPlaying;
    const previewDisabled = audioManager.isPlaying;

    if (previewDisabled) {
      const preview = UI_ELEMENTS.snapPreviewButtonTiming;
      drawRoundedRect(ctx, preview.x, preview.y, preview.width, preview.height, 5, COLORS.secondary);
      drawText(ctx, 'Preview', preview.x + preview.width/2, preview.y + preview.height/2, getFont(13), '#666', 'center');
    } else {
      drawRectButton(ctx, 'Preview', UI_ELEMENTS.snapPreviewButtonTiming, false, previewHovered);
    }

    if (hasTimedContent(mapData.difficulties?.[mapData.currentDifficulty])) {
      const snapAllHovered = hoveredElement === 'snap-all-to-beat';
      drawRectButton(ctx, 'Snap all notes', UI_ELEMENTS.snapAllButton, false, snapAllHovered);
    }
  }

  if (audioState.duration > 0) {
    const timeSpacingHovered = hoveredElement === 'toggle-time-spacing';
    const buttonText = showTimeSpacing ? 'Hide time spacing' : 'Show time spacing';

    drawRectButton(ctx, buttonText, UI_ELEMENTS.timeSpacingToggle, showTimeSpacing, timeSpacingHovered);

    drawText(ctx, 'Display milliseconds between notes on timeline',
             UI_ELEMENTS.timeSpacingHelpText.x, UI_ELEMENTS.timeSpacingHelpText.y, getFont(12), COLORS.textMuted, 'left');

    const timingPointsHovered = hoveredElement === 'toggle-timing-points-timeline';
    const timingPointsButtonText = showTimingPointsInTimeline ? 'Hide timing points' : 'Show timing points';

    drawRectButton(ctx, timingPointsButtonText, UI_ELEMENTS.timingPointsInTimelineToggle, showTimingPointsInTimeline, timingPointsHovered);

    drawText(ctx, 'Show timing point markers on timeline',
             UI_ELEMENTS.timingPointsInTimelineHelpText.x, UI_ELEMENTS.timingPointsInTimelineHelpText.y, getFont(12), COLORS.textMuted, 'left');

    const advanceOn = !!settingsManager.get('editor.advanceOnPlace');
    const advance = UI_ELEMENTS.advanceOnPlaceToggle;
    drawRectButton(ctx, 'Advance after placing', advance, advanceOn, hoveredElement === 'toggle-advance-on-place');

    drawText(ctx, 'While paused, move one snap on after each note',
             UI_ELEMENTS.advanceOnPlaceHelpText.x, UI_ELEMENTS.advanceOnPlaceHelpText.y, getFont(12), COLORS.textMuted, 'left');
  }

  if (editorAudio(mapData).audioFile && audioState.duration > 0) {
    // audioManager's time updates set this
    const beatInfo = audioState.beatInfo;
    if (beatInfo && audioManager.isPlaying) {
      drawText(ctx, `Current beat: ${beatInfo.beatInBar + 1}/${beatInfo.timingPoint.timeSignature![0]}`,
               UI_ELEMENTS.beatVizCurrentBeat.x, UI_ELEMENTS.beatVizCurrentBeat.y, getFont(20), COLORS.accent);
    }

    drawSimpleMetronome(ctx, UI_ELEMENTS.beatVizMetronome.x, UI_ELEMENTS.beatVizMetronome.y, UI_ELEMENTS.beatVizMetronome.width, UI_ELEMENTS.beatVizMetronome.height, beatInfo);
  }
};
