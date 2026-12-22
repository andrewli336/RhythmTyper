// The editor chrome that isn't the timeline: the keyboard-shortcuts box, the
// playback speed slider and the checkbox toggles next to it
import { UI_ELEMENTS, COLORS } from '../../constants/uiConstants';
import { getFont } from '../../constants/fonts';
import { drawRoundedRect, drawText } from './canvasDrawing';
import settingsManager from '../managers/settingsManager';
import { PLAYBACK_SPEED } from '../../constants/ui/editorOptions';
import type { Rect } from '../../constants/ui/editorElements';

// The parts of the audio state the speed slider reads
interface PlaybackAudioState {
  playbackRate?: number;
  preservePitch?: boolean;
}

export const drawKeyboardShortcuts = (ctx: CanvasRenderingContext2D) => {
  const { keyboardShortcutsBox, keyboardShortcutsTitle, keyboardShortcutsList } = UI_ELEMENTS;

  drawRoundedRect(ctx, keyboardShortcutsBox.x, keyboardShortcutsBox.y,
                  keyboardShortcutsBox.width, keyboardShortcutsBox.height,
                  8, 'rgba(42, 42, 62, 0.9)', COLORS.border);

  drawText(ctx, 'Keyboard Shortcuts', keyboardShortcutsTitle.x, keyboardShortcutsTitle.y,
           getFont(16), COLORS.primary, 'center');

  const shortcuts = [
    'Space: Play/Pause',
    '←/→: Prev/Next beat',
    '[/]: Prev/Next bar',
    'Shift+←/→: Change snapping',
    'Shift+1-8: Set snap divisor',
    '↑/↓: Move note/section',
    'Shift+↑/↓: Adjust hold end',
    'Cmd+Z: Undo',
    'Cmd+Shift+Z: Redo',
    'Cmd+A: Select all (notes/timing)',
    'Cmd+C: Copy selected',
    'Cmd+X: Cut selected',
    'Cmd+V: Paste',
    '{/}: Mirror notes',
    '-: Reverse note order',
    'Alt+↑/↓: Switch difficulty',
    'Tab/Shift+Tab: Next/Prev tab',
    'Cmd+=/-: Zoom timeline'
  ];

  ctx.save();
  ctx.font = getFont(12, 'normal', 'mono');
  ctx.fillStyle = COLORS.textMuted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  shortcuts.forEach((shortcut, index) => {
    const y = keyboardShortcutsList.y + (index * 18);
    ctx.fillText(shortcut, keyboardShortcutsList.x, y);
  });

  ctx.restore();
};

// Every editor checkbox toggle uses this, so they all look the same
const drawCheckboxToggle = (ctx: CanvasRenderingContext2D, rect: Rect, label: string, isOn: boolean, isHovered: boolean) => {
  drawRoundedRect(ctx, rect.x, rect.y, rect.width, rect.height, 4,
                  isHovered ? COLORS.hover : COLORS.secondary,
                  isOn ? COLORS.primary : COLORS.border);

  const boxSize = 18;
  const boxX = rect.x + 10;
  const boxY = rect.y + (rect.height - boxSize) / 2;
  drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, 3,
                  isOn ? COLORS.primary : COLORS.background,
                  isOn ? COLORS.primary : COLORS.border);

  if (isOn) {
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(boxX + 4, boxY + 9);
    ctx.lineTo(boxX + 7, boxY + 13);
    ctx.lineTo(boxX + 14, boxY + 5);
    ctx.stroke();
    ctx.restore();
  }

  drawText(ctx, label, rect.x + 35, rect.y + rect.height / 2, getFont(13), COLORS.text, 'left');
};

export const drawPlaybackSpeedSlider = (
  ctx: CanvasRenderingContext2D, audioState: PlaybackAudioState, hoveredElement: string | null | undefined,
  showBookmarks = true, hasBookmarks = false
) => {
  const { playbackSpeedSlider, playbackSpeedLabel, playbackSpeedValue, preservePitchToggle, waveformToggle, showBookmarksToggle } = UI_ELEMENTS;
  const playbackRate = audioState.playbackRate || 1.0;
  const isSliderHovered = hoveredElement === 'playback-speed-slider';
  const isToggleHovered = hoveredElement === 'preserve-pitch-toggle';
  const isWaveformToggleHovered = hoveredElement === 'waveform-toggle';
  const isShowBookmarksHovered = hoveredElement === 'toggle-show-bookmarks';

  drawText(ctx, 'Speed:', playbackSpeedLabel.x, playbackSpeedLabel.y,
           getFont(12), COLORS.textSecondary);

  const speedText = `${playbackRate.toFixed(2)}x`;
  drawText(ctx, speedText, playbackSpeedValue.x, playbackSpeedValue.y,
           getFont(12), COLORS.text, 'right');

  const trackColor = isSliderHovered ? COLORS.hover : COLORS.secondary;
  drawRoundedRect(ctx, playbackSpeedSlider.x, playbackSpeedSlider.y,
                  playbackSpeedSlider.width, playbackSpeedSlider.height,
                  playbackSpeedSlider.height/2, trackColor, '#444');

  const { min: minRate, max: maxRate, commonRates } = PLAYBACK_SPEED;
  const normalizedValue = (playbackRate - minRate) / (maxRate - minRate);
  const handlePosition = playbackSpeedSlider.x + (playbackSpeedSlider.width * normalizedValue);

  const handleSize = playbackSpeedSlider.height + 4;
  ctx.save();
  ctx.fillStyle = isSliderHovered ? '#ffffff' : '#e5e7eb';
  ctx.beginPath();
  ctx.arc(handlePosition, playbackSpeedSlider.y + playbackSpeedSlider.height/2, handleSize/2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COLORS.primary;
  ctx.beginPath();
  ctx.arc(handlePosition, playbackSpeedSlider.y + playbackSpeedSlider.height/2, (handleSize/2) - 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = COLORS.textMuted;
  ctx.globalAlpha = 0.5;

  for (const rate of commonRates) {
    const snapNormalized = (rate - minRate) / (maxRate - minRate);
    const snapX = playbackSpeedSlider.x + (playbackSpeedSlider.width * snapNormalized);
    ctx.fillRect(snapX - 1, playbackSpeedSlider.y - 3, 2, playbackSpeedSlider.height + 6);
  }
  ctx.restore();

  const preservePitch = audioState.preservePitch ?? false;
  drawCheckboxToggle(ctx, preservePitchToggle, 'Preserve Pitch', preservePitch, isToggleHovered);

  const waveformOn = settingsManager.get('visual.showTimelineWaveform') !== false;
  drawCheckboxToggle(ctx, waveformToggle, 'Timeline Waveform', waveformOn, isWaveformToggleHovered);

  // Only when the difficulty has bookmarks
  if (hasBookmarks) {
    drawCheckboxToggle(ctx, showBookmarksToggle, 'Show bookmarks', showBookmarks, isShowBookmarksHovered);
  }
};
