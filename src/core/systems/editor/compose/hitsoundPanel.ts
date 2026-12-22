import { drawRoundedRect, drawButton, drawText } from '../../../rendering/canvasDrawing';
import { drawIcon } from '../../../rendering/canvasIcons';
import { getCanvasColors } from '../../../rendering/themeColors';
import { getFont } from '../../../../constants/fonts';
import { getHitsoundPanelLayout } from './hitsoundPanelLayout';
import { isInsideElement } from '../../../rendering/canvasUtility';
import type { HitsoundPart, NoteHitsound } from '../../../../types/notes';
import type { Rect } from '../../../../constants/ui/editorElements';
import type { HitsoundButton } from './hitsoundPanelLayout';

// The element hovered in the panel: 'sampleSet', 'volumeSlider', a hitsound name, or
// for a hold section, '<section>-volume' / '<section>-<hitsound>'
type HitsoundHoverTarget = string | null | undefined;

// What a point on the panel is
type HitsoundElement =
  | { type: 'sampleSet' }
  | { type: 'volumeSlider'; section?: string; x: number; absoluteX: number; absoluteY: number; width: number; height: number }
  | { type: 'hitsound'; section?: string; hitsound: string };

// Draws and hit-tests the geometry from hitsoundPanelLayout.ts

const drawSampleSetDropdown = (
  ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, sampleSet: string, isHovered: boolean
): void => {
  const colors = getCanvasColors();

  ctx.fillStyle = isHovered ? colors.hover : colors.secondary;
  ctx.fillRect(x, y, width, height);

  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);

  const displayText = sampleSet.charAt(0).toUpperCase() + sampleSet.slice(1);
  drawText(ctx, displayText, x + 10, y + height / 2, getFont(15), colors.text);

  drawIcon(ctx, 'chevron-down', x + width - 15, y + height / 2, 16, colors.text);
};

// The hitsound panel's volume slider (the editor tabs use sharedEditorUtils.drawVolumeSlider instead)
const drawHitsoundVolume = (
  ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, volume: number, isHovered: boolean
): void => {
  const colors = getCanvasColors();

  ctx.fillStyle = colors.border;
  ctx.fillRect(x, y + height / 2 - 2, width, 4);

  const fillWidth = (volume / 100) * width;
  ctx.fillStyle = colors.primary;
  ctx.fillRect(x, y + height / 2 - 2, fillWidth, 4);

  const handleX = x + fillWidth;
  ctx.fillStyle = isHovered ? colors.accentPrimaryHover : colors.primary;
  ctx.beginPath();
  ctx.arc(handleX, y + height / 2, 8, 0, Math.PI * 2);
  ctx.fill();

  drawText(ctx, `${volume}%`, x + width + 10, y + height / 2, getFont(15), colors.text);
};

const drawHitsoundButtons = (
  ctx: CanvasRenderingContext2D, buttons: readonly HitsoundButton[],
  hitsounds: Record<string, boolean> | undefined, hoveredButton: HitsoundHoverTarget
): void => {
  if (!hitsounds) return;

  buttons.forEach(({ hitsound, label, rect }) => {
    drawButton(ctx, label, rect.x, rect.y, rect.width, rect.height, hitsounds[hitsound], hoveredButton === hitsound);
  });
};

export const drawHitsoundControls = (
  ctx: CanvasRenderingContext2D, canvasWidth: number, hitsoundData: NoteHitsound | null | undefined, isHoldNote: boolean,
  hoveredElement: HitsoundHoverTarget, selectedNotes: ReadonlySet<unknown> = new Set()
): Rect | undefined => {
  const colors = getCanvasColors();

  if (!hitsoundData) return;

  const layout = getHitsoundPanelLayout(canvasWidth, isHoldNote);
  const { panel, textX } = layout;

  // lineWidth 1 explicitly: drawRoundedRect defaults to 2
  drawRoundedRect(ctx, panel.x, panel.y, panel.width, panel.height, 8, colors.panel, colors.border, 1);

  const titleText = selectedNotes.size > 0
    ? `Hitsound Settings - ${selectedNotes.size} ${selectedNotes.size === 1 ? 'Note' : 'Notes'} Selected`
    : 'Hitsound Settings';
  drawText(ctx, titleText, textX, layout.titleY, getFont(20, 'bold'), colors.text);

  const { sampleSet } = layout;
  drawText(ctx, 'Sample Set', textX, sampleSet.labelY, getFont(15), colors.textSecondary);
  const { rect } = sampleSet;
  drawSampleSetDropdown(ctx, rect.x, rect.y, rect.width, rect.height, hitsoundData.sampleSet!, hoveredElement === 'sampleSet');

  if (!isHoldNote) {
    const volume = layout.volume!;
    drawText(ctx, 'Volume', textX, volume.labelY, getFont(15), colors.textSecondary);
    const { rect } = volume;
    drawHitsoundVolume(ctx, rect.x, rect.y, rect.width, rect.height, hitsoundData.volume!, hoveredElement === 'volumeSlider');

    drawText(ctx, 'Hitsounds', textX, layout.hitsoundsLabelY!, getFont(15), colors.textSecondary);
    drawHitsoundButtons(ctx, layout.buttons!, hitsoundData.sounds, hoveredElement);
  } else {
    if (!hitsoundData.start || !hitsoundData.hold || !hitsoundData.end) return;

    for (const section of layout.sections!) {
      const data: HitsoundPart = hitsoundData[section.name]!;
      drawText(ctx, section.title, section.x, section.titleY, getFont(17, 'bold'), colors.text);
      drawText(ctx, 'Volume', section.x, section.volumeLabelY, getFont(13), colors.textSecondary);
      const { slider } = section;
      drawHitsoundVolume(ctx, slider.x, slider.y, slider.width, slider.height, data.volume!, hoveredElement === `${section.name}-volume`);

      // Start and end have buttons, but the hold loop doesn't
      // Dropping the section prefix turns a hover id like "start-normal" into "normal"
      const prefix = `${section.name}-`;
      const hovered = hoveredElement?.startsWith(prefix) ? hoveredElement.replace(prefix, '') : null;
      drawHitsoundButtons(ctx, section.buttons, data.sounds, hovered);
    }
  }

  return panel;
};

export const getHitsoundElementAt = (x: number, y: number, canvasWidth: number, isHoldNote: boolean): HitsoundElement | null => {
  const layout = getHitsoundPanelLayout(canvasWidth, isHoldNote);
  const point = { x, y };

  if (!isInsideElement(point, layout.panel)) return null;

  if (isInsideElement(point, layout.sampleSet.rect)) {
    return { type: 'sampleSet' };
  }

  // Carries the rect it is DRAWN at, so click/drag handlers take their percent from it
  const sliderHit = (rect: Rect, section?: string): HitsoundElement => ({
    type: 'volumeSlider',
    ...(section && { section }),
    x: x - rect.x,
    absoluteX: rect.x,
    absoluteY: rect.y,
    width: rect.width,
    height: rect.height
  });

  if (!isHoldNote) {
    if (isInsideElement(point, layout.volume!.rect)) return sliderHit(layout.volume!.rect);

    const button = layout.buttons!.find(b => isInsideElement(point, b.rect));
    return button ? { type: 'hitsound', hitsound: button.hitsound } : null;
  }

  for (const section of layout.sections!) {
    if (isInsideElement(point, section.slider)) return sliderHit(section.slider, section.name);
  }
  for (const section of layout.sections!) {
    const button = section.buttons.find(b => isInsideElement(point, b.rect));
    if (button) return { type: 'hitsound', section: section.name, hitsound: button.hitsound };
  }

  return null;
};
