// Every rect of the Compose tab's hitsound panel, for the renderer and every hit-test alike

import { HITSOUND_TYPES } from '../../../../constants/hitsoundConstants';
import { EDITOR_LAYOUT } from '../../../../constants/uiConstants';
import type { HitsoundType } from '../../../../constants/hitsoundConstants';
import type { Rect } from '../../../../constants/ui/editorElements';

export interface HitsoundButton {
  hitsound: HitsoundType;
  label: string;
  rect: Rect;
}

type HitsoundSectionName = 'start' | 'hold' | 'end';

interface HitsoundPanelSection {
  name: HitsoundSectionName;
  title: string;
  x: number;
  titleY: number;
  volumeLabelY: number;
  slider: Rect;
  buttons: HitsoundButton[];
}

// A tap's panel has volume, hitsoundsLabelY and buttons, and a hold's has sections
interface HitsoundPanelLayout {
  panel: Rect;
  textX: number;
  titleY: number;
  sampleSet: { labelY: number; rect: Rect };
  volume?: { labelY: number; rect: Rect };
  hitsoundsLabelY?: number;
  buttons?: HitsoundButton[];
  sections?: HitsoundPanelSection[];
}

const HITSOUND_UI = {
  get y() { return EDITOR_LAYOUT.contentY + 10; },
  width: 1200, // The hold panel's width, which sets the left edge for both
  tapWidth: 400,
  height: 230, // For tap notes
  holdHeight: 250,
  rightMargin: 90,
  padding: 20,
  rowHeight: 40,
  buttonWidth: 80,
  buttonHeight: 42,
  buttonGap: 15,
  sectionGap: 30
};

// One toggle per HITSOUND_TYPES entry, left to right starting at x
function buttonRow(x: number, y: number): HitsoundButton[] {
  const { buttonWidth, buttonHeight, buttonGap } = HITSOUND_UI;
  return Object.entries(HITSOUND_TYPES).map(([key, hitsound], i) => ({
    hitsound,
    label: key.charAt(0) + key.slice(1).toLowerCase(),
    rect: { x: x + i * (buttonWidth + buttonGap), y, width: buttonWidth, height: buttonHeight }
  }));
}

// Text positions are the left/middle anchor the renderer draws at
export function getHitsoundPanelLayout(canvasWidth: number, isHoldNote: boolean): HitsoundPanelLayout {
  const ui = HITSOUND_UI;
  const width = isHoldNote ? ui.width : ui.tapWidth;
  const height = isHoldNote ? ui.holdHeight : ui.height;
  // The left edge is set by the hold width, so the tap panel doesn't jump around
  const x = canvasWidth - ui.width - ui.rightMargin;
  const y = ui.y;
  const textX = x + ui.padding;

  let rowY = y + 70;
  const layout: HitsoundPanelLayout = {
    panel: { x, y, width, height },
    textX,
    titleY: y + 25,
    sampleSet: { labelY: rowY, rect: { x: textX + 100, y: rowY - 15, width: 120, height: 30 } }
  };
  rowY += ui.rowHeight;

  if (!isHoldNote) {
    layout.volume = { labelY: rowY, rect: { x: textX + 100, y: rowY - 15, width: 180, height: 30 } };
    rowY += ui.rowHeight;
    layout.hitsoundsLabelY = rowY;
    layout.buttons = buttonRow(textX, rowY + 20);
    return layout;
  }

  const sectionWidth = (width - ui.padding * 2 - ui.sectionGap * 2) / 3;
  const titleY = rowY + 15;
  const volumeY = titleY + 30;
  const buttonsY = volumeY + 35;

  const sections: [HitsoundSectionName, string][] = [['start', 'Start'], ['hold', 'Hold Loop'], ['end', 'End']];
  layout.sections = sections.map(([name, title], i) => {
    const sx = textX + i * (sectionWidth + ui.sectionGap);
    return {
      name,
      title,
      x: sx,
      titleY,
      volumeLabelY: volumeY,
      slider: { x: sx + 50, y: volumeY - 15, width: sectionWidth - 100, height: 25 },
      buttons: name === 'hold' ? [] : buttonRow(sx, buttonsY)
    };
  });
  return layout;
}
